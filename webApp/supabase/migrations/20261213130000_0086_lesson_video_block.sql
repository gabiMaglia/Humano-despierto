-- T-121 ronda 2 · La leccion tiene video ⇔ tiene su bloque video, garantizado por la base (ADR-018).
--
-- POR QUE. La pieza 3 lo sostenia en la app: quitar el bloque video era desvincular el video
-- (service_role) y despues borrar la fila (sesion). Si el DELETE fallaba quedaban la leccion sin video y
-- el bloque vivo; adjuntar un video con 40 bloques dejaba el video sin bloque. Con estos dos triggers
-- todo pasa en la sentencia que escribe, y si algo no entra (tope de 40, leccion publicada que queda
-- vacia) falla entera sin efectos a medias.
--
-- LA REGLA.
--   · Se borra el bloque video          ⇒ la leccion queda sin video (video_id null, duracion 0).
--   · La leccion pasa a tener video      ⇒ si no hay bloque video, se agrega uno al final.
--   · La leccion pasa a no tener video   ⇒ se borra su bloque video.
--   Un bloque video sin video SI puede existir: es el lugar que la docente reserva antes de pegar el link.
--
-- SIN RECURSION. Cada trigger es idempotente frente al otro: el del bloque solo actualiza si la leccion
-- todavia tiene video o duracion; el de la leccion no hace nada si `video_id` no cambio y, al borrar,
-- ya no encuentra el bloque que se esta borrando. En cascada (se borra la leccion, el modulo o el curso)
-- la leccion ya no existe para la sentencia y el UPDATE no alcanza ninguna fila.
--
-- QUIEN. DEFINER y `search_path = ''`, sin EXECUTE de clientes: los llaman solo los triggers. Corren como
-- owner, que los guards de 0006 y 0083 ven como contexto de servicio (escriben `video_id` y el bloque sin
-- pasar por la RLS); no hay bypass nuevo para clientes: la docente sigue sin poder escribir `video_id`, y
-- borrar un bloque sigue pidiendo la RLS de `lesson_blocks`. Los INVARIANTES de 0083 siguen corriendo:
-- tope de 40 (`lesson_blocks_max`), un solo video (`lesson_blocks_one_video`), `has_reading` y
-- `lessons_published_needs_content`.
--
-- CANDADOS. Borrar un bloque toma la fila del bloque y despues la de la leccion, en el mismo orden que
-- `lesson_blocks_sync_has_reading` (0083). Adjuntar toma la leccion (el UPDATE) y despues inserta, y el
-- tope de 40 vuelve a pedir la misma fila: dos adjuntos a la vez se serializan en la leccion.

-- ================================================================ 1 · borrar el bloque video
create or replace function public.lesson_video_follows_block()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.lessons l
     set video_id = null,
         duration_seconds = 0
   where l.id = old.lesson_id
     and (l.video_id is not null or l.duration_seconds <> 0);
  return null;
end;
$$;

create trigger lesson_blocks_video_detach
  after delete on public.lesson_blocks
  for each row
  when (old.type = 'video')
  execute function public.lesson_video_follows_block();

-- ================================================================ 2 · cambia el video de la leccion
create or replace function public.lesson_block_follows_video()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_next integer;
begin
  if tg_op = 'UPDATE' and new.video_id is not distinct from old.video_id then
    return null;
  end if;

  if new.video_id is null then
    delete from public.lesson_blocks b where b.lesson_id = new.id and b.type = 'video';
    return null;
  end if;

  if not exists (select 1 from public.lesson_blocks b where b.lesson_id = new.id and b.type = 'video') then
    select coalesce(max(b.position), 0) + 1 into v_next from public.lesson_blocks b where b.lesson_id = new.id;
    -- Sin lugar (40 bloques) falla con el 23514 de `lesson_blocks_max` y se cae el adjunto entero.
    insert into public.lesson_blocks (course_id, lesson_id, position, type)
    values (new.course_id, new.id, v_next, 'video');
  end if;
  return null;
end;
$$;

create trigger lessons_video_block
  after insert or update of video_id on public.lessons
  for each row
  execute function public.lesson_block_follows_video();

-- ================================================================ 3 · cota de position (B3)
-- La docente escribe `position` (grant de 0083). Con 2147483647, «agregar al final» (max + 1) daba 22003
-- para siempre. 100000 es holgado: 40 bloques como maximo, mover solo intercambia valores que ya existen
-- (0085) y agregar al final suma uno; llegar ahi pide cien mil altas en una leccion.
alter table public.lesson_blocks
  add constraint lesson_blocks_position_range check (position between 1 and 100000);

-- ================================================================ 4 · relleno
-- Toda leccion con video y sin bloque video recibe el suyo al final. Idempotente (NOT EXISTS). Cubre lo que
-- entro despues del relleno de 0083 (por ejemplo, un seed que corre despues de las migraciones). Corre
-- como owner; el tope de 40 aplica igual: una leccion con 40 bloques y video sin bloque hace fallar la
-- migracion con su mensaje, en vez de quedar rota en silencio.
insert into public.lesson_blocks (course_id, lesson_id, position, type)
select l.course_id,
       l.id,
       coalesce((select max(b.position) from public.lesson_blocks b where b.lesson_id = l.id), 0) + 1,
       'video'
  from public.lessons l
 where l.video_id is not null
   and not exists (select 1 from public.lesson_blocks b where b.lesson_id = l.id and b.type = 'video');

-- ================================================================ 5 · EXECUTE
revoke execute on function public.lesson_video_follows_block() from public, anon, authenticated;
revoke execute on function public.lesson_block_follows_video() from public, anon, authenticated;
