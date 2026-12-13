-- T-119 · ADR-018 · Lecciones por bloques, pieza 1: la base.
--
-- QUE CAMBIA. Una leccion deja de ser "un video de YouTube" y pasa a ser una pila ordenada de bloques
-- (texto, imagen, pdf, video). El video sigue en `lessons.video_id`/`duration_seconds` con todo lo
-- que ya tenia (capitulos, notas, guards); el bloque `video` solo marca su posicion.
-- Diseño: docs/superpowers/specs/2026-12-12-lecciones-por-bloques-design.md §5 y §7.
--
-- Este archivo crea:
--   · `lesson_blocks` (Regla B de ADR-003: la fila entera es contenido pago; `file_path` ademas es
--     Regla A, solo service_role).
--   · `lessons.has_reading` (DERIVADA, sin bypass), `courses.pdf_download_enabled`,
--     `lesson_progress.read_confirmed_at` (la fija el guard, nunca el cliente).
--   · La regla de publicacion `lessons_published_needs_content`, que reemplaza a
--     `lessons_published_needs_video` (0001).
--   · `lesson_progress_completes(uuid, integer, boolean)`, que reemplaza a la de dos argumentos
--     (0006), y los dos guards de progreso (0009) con la confirmacion de lectura.
--
-- ATOMICIDAD. Todo va en este archivo, que se aplica como una transaccion: funcion de progreso,
-- guards y CHECK cambian juntos. Una base con el CHECK nuevo y la funcion vieja dejaria publicar
-- lecciones de lectura que nadie puede completar.
--
-- ORDEN. (1) columnas, (2) tabla, (3) funciones y triggers, (4) backfill, (5) CHECK de publicacion,
-- (6) progreso, (7) grants y RLS, (8) revoke de EXECUTE. El backfill va despues de los triggers
-- para pasar por ellos (un video no cambia `has_reading`), y el CHECK nuevo despues del backfill:
-- lo cumple toda fila existente porque toda leccion publicada ya tenia video y duracion (lo exigia
-- el CHECK viejo), asi que se valida sin `not valid`.
--
-- Checklist ADR-011 por trigger nuevo: ver ADR-018 y tests/guard-reachability.test.mjs.

-- ================================================================ 1 · columnas

-- DERIVADA: la escribe `lessons_derive_has_reading` en todo INSERT/UPDATE de `lessons`, para
-- cualquier rol. Es catalogo (etiqueta «Para leer»): la lee anon.
alter table public.lessons
  add column has_reading boolean not null default false;

-- Permiso de la docente duena (no es un invariante): sin guard, lo acota `courses_update_own`.
-- Distinta de `includes_pdf`/`includes_downloads`, que son texto de vidriera.
alter table public.courses
  add column pdf_download_enabled boolean not null default false;

-- El cliente la manda (no nula = "lei"), pero el guard ignora el valor: escribe now() una sola vez.
alter table public.lesson_progress
  add column read_confirmed_at timestamptz;

-- ================================================================ 2 · lesson_blocks

create table public.lesson_blocks (
  id         uuid        primary key default gen_random_uuid(),
  course_id  uuid        not null,
  lesson_id  uuid        not null,
  position   integer     not null check (position > 0),
  type       text        not null,
  body       text,
  alt        text,
  caption    text,
  -- Regla A: localizador del archivo en el bucket privado (pieza 2). Solo service_role.
  file_path  text,
  file_name  text,
  size_bytes integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint lesson_blocks_lesson_fk foreign key (lesson_id, course_id)
    references public.lessons (id, course_id) on delete cascade,
  -- DEFERRABLE como lesson_chapters: reordenar intercambia posiciones dentro de una transaccion.
  constraint lesson_blocks_position_key unique (lesson_id, position) deferrable initially immediate,
  constraint lesson_blocks_type_check check (type in ('text', 'image', 'pdf', 'video')),

  -- Forma por tipo: cada tipo rechaza las columnas que no le corresponden.
  constraint lesson_blocks_text_shape check (
    type <> 'text'
    or (alt is null and caption is null and file_path is null and file_name is null and size_bytes is null)
  ),
  -- Una imagen con archivo exige alt (accesibilidad). Archivo y tamaño van juntos.
  constraint lesson_blocks_image_shape check (
    type <> 'image'
    or (body is null and file_name is null
        and (file_path is null) = (size_bytes is null)
        and (file_path is null or coalesce(alt ~ '\S', false)))
  ),
  -- Un pdf con archivo exige nombre para mostrar y tamaño: los escribe el servidor juntos.
  constraint lesson_blocks_pdf_shape check (
    type <> 'pdf'
    or (body is null and alt is null and caption is null
        and (file_path is null) = (size_bytes is null)
        and (file_path is null) = (file_name is null))
  ),
  -- El bloque video no guarda nada: marca la posicion del video de `lessons`.
  constraint lesson_blocks_video_shape check (
    type <> 'video'
    or (body is null and alt is null and caption is null and file_path is null and file_name is null
        and size_bytes is null)
  ),

  constraint lesson_blocks_body_max      check (char_length(body) <= 20000),
  constraint lesson_blocks_alt_max       check (char_length(alt) <= 300),
  constraint lesson_blocks_caption_max   check (char_length(caption) <= 500),
  constraint lesson_blocks_file_name_max check (char_length(file_name) <= 200),
  constraint lesson_blocks_file_path_max check (char_length(file_path) <= 500),
  constraint lesson_blocks_size_bytes_positive check (size_bytes > 0),

  -- ADR-009, mitad de forma. La mitad exacta es `lesson_blocks_locator_guard` (mas abajo).
  constraint lesson_blocks_body_no_locator      check (not public.text_has_locator(body)),
  constraint lesson_blocks_alt_no_locator       check (not public.text_has_locator(alt)),
  constraint lesson_blocks_caption_no_locator   check (not public.text_has_locator(caption)),
  constraint lesson_blocks_file_name_no_locator check (not public.text_has_locator(file_name))
);

-- Un video por leccion. Indice y no trigger: es declarativo y no tiene carrera entre dos
-- transacciones (un trigger que cuenta si la tiene).
create unique index lesson_blocks_one_video on public.lesson_blocks (lesson_id) where type = 'video';

-- ================================================================ 3 · funciones y triggers

-- "Un texto tiene contenido" (QA T-119 O-2). Un texto hecho solo de espacios, de caracteres
-- invisibles o de marcas de formato sin nada adentro se ve vacio, y no puede sostener una leccion
-- publicada. La regla NO usa clases de regex (`\s`, `[[:space:]]`, `[[:alpha:]]`), que dependen
-- del locale de la base: PGlite y la nube podrian contestar distinto (mismo criterio que 0012).
-- Usa `translate` (caracter por caracter, por punto de codigo) y una sola regex con rango ASCII
-- explicito, que Postgres compara por punto de codigo. Pasos:
--   1. Se borran los invisibles, salvo el salto de linea: espacios ASCII (espacio, tab, CR, VT, FF),
--      U+00A0, U+00AD, U+034F, U+061C, U+115F, U+1160, U+1680, U+180E, U+2000-U+200F,
--      U+2028-U+202F, U+205F-U+2064, U+2066-U+2069, U+3000, U+3164, U+FE00-U+FE0F, U+FEFF, U+FFA0.
--   2. Se borran las marcas del subconjunto de §9: `#`, `*`, `>`, `-`.
--   3. Se borra el numero de lista al comienzo de cada linea (`1.`, `12.`). Por eso el salto de
--      linea se conserva hasta aca: sin el, `## \n1. ` quedaria `1.` en una sola linea.
--   4. Se borran los saltos de linea. Tiene contenido si queda al menos un caracter.
-- Una letra, un digito suelto o cualquier signo que no sea marca (`¿`, `?`, `—`) cuenta.
-- Sin EXECUTE para clientes: la llama `lesson_has_reading` (DEFINER).
create or replace function public.lesson_block_text_has_content(p_body text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    translate(
      regexp_replace(
        translate(translate(p_body,
          E' \t\r\u000B\f\u00A0\u00AD\u034F\u061C\u115F\u1160\u1680\u180E'
          || E'\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u200B\u200C\u200D\u200E\u200F'
          || E'\u2028\u2029\u202A\u202B\u202C\u202D\u202E\u202F'
          || E'\u205F\u2060\u2061\u2062\u2063\u2064\u2066\u2067\u2068\u2069'
          || E'\u3000\u3164\uFE00\uFE01\uFE02\uFE03\uFE04\uFE05\uFE06\uFE07\uFE08\uFE09\uFE0A\uFE0B\uFE0C\uFE0D\uFE0E\uFE0F'
          || E'\uFEFF\uFFA0',
          ''), '#*>-', ''),
        '^[0-9]+[.]', '', 'gn'),
      E'\n', '') <> '',
    false);
$$;

-- La definicion de "tiene lectura", en un solo lugar. DEFINER para que la respuesta no dependa de
-- la RLS de quien escribe (la llaman triggers que corren para la docente y para service_role).
-- Sin EXECUTE para clientes: la llaman solo los triggers definer de abajo y los guards de progreso.
create or replace function public.lesson_has_reading(p_lesson_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.lesson_blocks b
    where b.lesson_id = p_lesson_id
      and ((b.type = 'text' and public.lesson_block_text_has_content(b.body))
           or (b.type in ('image', 'pdf') and b.file_path is not null))
  );
$$;

-- INVARIANTE (ADR-011 ⇒ sin bypass): `has_reading` es funcion de los bloques, lo escriba quien lo
-- escriba. No mira current_user, por eso puede ser DEFINER sin auto-eximirse (trampa de 0005).
create or replace function public.derive_lesson_has_reading()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.has_reading := public.lesson_has_reading(new.id);
  return new;
end;
$$;

create trigger lessons_derive_has_reading
  before insert or update on public.lessons
  for each row execute function public.derive_lesson_has_reading();

-- Recalcula la leccion cuando cambian sus bloques. AFTER: ve el efecto de la sentencia. Solo hace
-- el UPDATE si el valor cambia (no toca `updated_at` de mas). El UPDATE pasa por
-- `lessons_derive_has_reading`, que recalcula lo mismo, y por `lessons_published_needs_content`:
-- quitar el ultimo contenido de una leccion publicada sin video falla ACA, con 23514.
-- En una cascada (se borra la leccion, el modulo o el curso) la fila de `lessons` ya no existe para
-- esta sentencia y el UPDATE no alcanza ninguna fila: borrar la leccion entera sigue funcionando.
-- Corre como owner: `lessons_guard` (INVOKER) lo ve como contexto de servicio, y no hay nada que
-- arbitrar porque solo cambia `has_reading`.
create or replace function public.sync_lesson_has_reading()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_lesson uuid := case when tg_op = 'DELETE' then old.lesson_id else new.lesson_id end;
  v_valor  boolean;
begin
  -- Carrera: dos transacciones que borran cada una un bloque distinto de la misma leccion vieron,
  -- cada una, el bloque de la otra, y las dos dejarian has_reading en true con la leccion vacia.
  -- Se bloquea la fila de la leccion ANTES de contar: la segunda espera, y en READ COMMITTED su
  -- consulta siguiente ya ve lo que la primera confirmo. Mismo candado que `lesson_blocks_max`.
  perform 1 from public.lessons l where l.id = v_lesson for no key update;
  v_valor := public.lesson_has_reading(v_lesson);

  update public.lessons l
     set has_reading = v_valor
   where l.id = v_lesson
     and l.has_reading is distinct from v_valor;
  return null;
end;
$$;

create trigger lesson_blocks_sync_has_reading
  after insert or update or delete on public.lesson_blocks
  for each row execute function public.sync_lesson_has_reading();

-- Dos reglas en un guard, con distinto bypass (ADR-011):
--   · INVARIANTE, sin bypass: la identidad del bloque (id, leccion, curso, tipo, alta) no cambia.
--     Cambiar `type` saltearia la forma (un texto vacio pasado a video) y cambiar `lesson_id`
--     dejaria `has_reading` viejo en la leccion de origen.
--   · PERMISO, con bypass de servicio: `file_path`, `file_name` y `size_bytes` los escribe el
--     servidor despues de verificar el archivo (pieza 2). Segunda capa del grant.
-- INVOKER porque consulta current_user via is_service_context().
create or replace function public.guard_lesson_blocks()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if new.id is distinct from old.id
       or new.lesson_id is distinct from old.lesson_id
       or new.course_id is distinct from old.course_id
       or new.type is distinct from old.type
       or new.created_at is distinct from old.created_at then
      raise exception 'lesson_blocks: la identidad y el tipo de un bloque no cambian (ADR-018)'
        using errcode = '42501';
    end if;
  end if;

  if public.is_service_context() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.file_path is not null then
      raise exception 'lesson_blocks.file_path lo escribe el servidor (ADR-003, ADR-018)' using errcode = '42501';
    end if;
    if new.file_name is not null then
      raise exception 'lesson_blocks.file_name lo escribe el servidor (ADR-018)' using errcode = '42501';
    end if;
    if new.size_bytes is not null then
      raise exception 'lesson_blocks.size_bytes lo escribe el servidor (ADR-018)' using errcode = '42501';
    end if;
  else
    if new.file_path is distinct from old.file_path then
      raise exception 'lesson_blocks.file_path lo escribe el servidor (ADR-003, ADR-018)' using errcode = '42501';
    end if;
    if new.file_name is distinct from old.file_name then
      raise exception 'lesson_blocks.file_name lo escribe el servidor (ADR-018)' using errcode = '42501';
    end if;
    if new.size_bytes is distinct from old.size_bytes then
      raise exception 'lesson_blocks.size_bytes lo escribe el servidor (ADR-018)' using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

create trigger lesson_blocks_guard
  before insert or update on public.lesson_blocks
  for each row execute function public.guard_lesson_blocks();

-- Tope de 40 bloques por leccion. INVARIANTE, sin bypass. Trigger y no CHECK: un CHECK no ve otras
-- filas. Para que dos transacciones no pasen las dos con 39, se bloquea antes la fila de la leccion
-- (FOR NO KEY UPDATE: no choca con el FOR KEY SHARE de las FK que apuntan a `lessons`). Dentro de
-- una misma sentencia, un BEFORE ROW ve las filas que la sentencia ya inserto, asi que un INSERT de
-- 41 filas tambien se corta. DEFINER: cuenta y bloquea sin la RLS de quien escribe.
create or replace function public.guard_lesson_blocks_max()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1 from public.lessons l where l.id = new.lesson_id for no key update;
  if (select count(*) from public.lesson_blocks b where b.lesson_id = new.lesson_id) >= 40 then
    raise exception 'una leccion admite como maximo 40 bloques' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger lesson_blocks_max
  before insert on public.lesson_blocks
  for each row execute function public.guard_lesson_blocks_max();

-- ADR-009, mitad exacta, sin bypass (0025). `file_name` lo escribe service_role y lo lee la cohorte.
create trigger lesson_blocks_locator_guard
  before insert or update on public.lesson_blocks
  for each row execute function public.guard_locator_exacto('body', 'alt', 'caption', 'file_name');

create trigger lesson_blocks_set_updated_at
  before update on public.lesson_blocks
  for each row execute function public.set_updated_at();

-- ================================================================ 4 · backfill
-- Un bloque video en posicion 1 para cada leccion con video. Correcto para cualquier cantidad de
-- lecciones, incluida ninguna (INSERT ... SELECT de cero filas). Corre como owner: los guards lo ven
-- como servicio y el tope no aplica (cada leccion recibe uno solo).
insert into public.lesson_blocks (course_id, lesson_id, position, type)
select l.course_id, l.id, 1, 'video'
  from public.lessons l
 where l.video_id is not null;

-- ================================================================ 5 · regla de publicacion
-- Reemplaza a `lessons_published_needs_video` (0001). Publicada ⇒ completable:
--   · con video: video y duracion > 0 (lo de siempre; sin duracion el umbral no se cruza nunca);
--   · sin video: tiene lectura.
-- Mas estricta que la formula literal del diseño (§5.4), que admitia un video con duracion 0 si
-- habia lectura: esa leccion mostraria un video que no cuenta para completar (ADR-018).
-- Un solo ALTER: drop y add en la misma sentencia.
alter table public.lessons
  drop constraint lessons_published_needs_video,
  add constraint lessons_published_needs_content check (
    not is_published
    or (video_id is not null and duration_seconds > 0)
    or (video_id is null and has_reading)
  );

-- ================================================================ 6 · progreso
-- ADR-018 enmienda ADR-007: `completed` sigue DERIVADA y sin bypass; cambia de que deriva.
--   tiene_video = video_id y duracion > 0
--   video_ok    = no tiene_video, o el 90 % visto (aritmetica entera, igual que 0006)
--   lectura_ok  = no has_reading, o lectura confirmada
--   completa    = (tiene_video o has_reading) y video_ok y lectura_ok
-- Una leccion de solo video se completa exactamente como antes. DEFINER y sin EXECUTE para el
-- cliente por la misma razon que 0006 (T-012 H-1: seria un oraculo de duration_seconds).
create or replace function public.lesson_progress_completes(
  p_lesson_id       uuid,
  p_seconds_watched integer,
  p_read_confirmed  boolean
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.lessons l
    cross join lateral (select l.video_id is not null and l.duration_seconds > 0 as tiene_video) v
    where l.id = p_lesson_id
      and (v.tiene_video or l.has_reading)
      and (not v.tiene_video or p_seconds_watched::bigint * 100 >= l.duration_seconds::bigint * 90)
      and (not l.has_reading or coalesce(p_read_confirmed, false))
  );
$$;

-- Reemplaza la version de 0009. Lo nuevo es `read_confirmed_at`: si llega no nula se escribe now(),
-- y solo si la leccion tiene lectura en ese momento (confirmar una lectura que no existe no deja
-- marca que despues cuente cuando la docente agregue texto). El tope de reloj no cambia.
create or replace function public.guard_lesson_progress_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.seconds_watched := least(new.seconds_watched, public.lesson_progress_tope_incremento(now()));
  new.last_seen_at    := now();

  new.read_confirmed_at := case
    when new.read_confirmed_at is not null
         and coalesce((select l.has_reading from public.lessons l where l.id = new.lesson_id), false)
      then now()
    else null
  end;

  new.completed    := public.lesson_progress_completes(new.lesson_id, new.seconds_watched,
                                                       new.read_confirmed_at is not null);
  new.completed_at := case when new.completed then now() else null end;
  return new;
end;
$$;

-- Reemplaza la version de 0009. `read_confirmed_at` una vez escrita no cambia (ni para
-- service_role: es invariante, no permiso).
create or replace function public.guard_lesson_progress()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  tope bigint;
begin
  tope := public.lesson_progress_tope_incremento(old.last_seen_at);

  new.seconds_watched := greatest(old.seconds_watched, least(new.seconds_watched, old.seconds_watched + tope));
  new.last_seen_at    := now();

  if old.read_confirmed_at is not null then
    new.read_confirmed_at := old.read_confirmed_at;
  elsif new.read_confirmed_at is not null
        and coalesce((select l.has_reading from public.lessons l where l.id = new.lesson_id), false) then
    new.read_confirmed_at := now();
  else
    new.read_confirmed_at := null;
  end if;

  if old.completed then
    -- Completar es irreversible: el sello original no se reescribe.
    new.completed    := true;
    new.completed_at := old.completed_at;
  elsif public.lesson_progress_completes(new.lesson_id, new.seconds_watched, new.read_confirmed_at is not null) then
    new.completed    := true;
    new.completed_at := now();
  else
    new.completed    := false;
    new.completed_at := null;
  end if;

  return new;
end;
$$;

-- Ya nadie llama a la de dos argumentos (los dos guards de arriba la reemplazaron).
drop function public.lesson_progress_completes(uuid, integer);

-- ================================================================ 7 · grants y RLS
-- ADR-003: `lesson_blocks` es Regla B (fila paga). `file_path` es ademas Regla A: fuera de todo
-- grant de cliente. anon: nada.
revoke all on public.lesson_blocks from anon, authenticated;
grant select (id, course_id, lesson_id, position, type, body, alt, caption, file_name, size_bytes,
              created_at, updated_at)
  on public.lesson_blocks to authenticated;
grant insert (course_id, lesson_id, position, type, body, alt, caption) on public.lesson_blocks to authenticated;
grant update (position, body, alt, caption)                              on public.lesson_blocks to authenticated;
grant delete                                                              on public.lesson_blocks to authenticated;
grant all on public.lesson_blocks to service_role;

-- Columnas nuevas en tablas existentes: whitelist a mano.
grant select (has_reading) on public.lessons to anon, authenticated;
grant select (pdf_download_enabled) on public.courses to anon, authenticated;
grant update (pdf_download_enabled) on public.courses to authenticated;
-- INSERT y UPDATE para que el Server Action la mande; el guard ignora el valor (no es la fecha).
grant select (read_confirmed_at), insert (read_confirmed_at), update (read_confirmed_at)
  on public.lesson_progress to authenticated;

alter table public.lesson_blocks enable row level security;

-- Lectura: duena (con rol teacher, 0039) o admin; si no, leccion publicada y (inscripcion activa o
-- preview de un curso legible). DEFINER para no depender de la RLS de `lessons` (que corta un curso
-- archivado a la inscripta). QA T-119 D1: `lesson_is_preview` no mira el curso, y sin
-- `can_read_course` la preview publicada de un curso en BORRADOR se leia con cualquier sesion. Con
-- la condicion, una preview de curso archivado tampoco se lee sin inscripcion; la inscripta si, por
-- la rama de `has_course_access`.
-- Sin policy para anon: la preview para visitantes sin sesion la resuelve el servidor (pieza 4).
create or replace function public.can_read_lesson_blocks(p_course_id uuid, p_lesson_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.owns_course(p_course_id)
      or public.is_admin()
      or (exists (select 1 from public.lessons l
                   where l.id = p_lesson_id and l.course_id = p_course_id and l.is_published)
          and (public.has_course_access(p_course_id)
               or (public.lesson_is_preview(p_lesson_id) and public.can_read_course(p_course_id))));
$$;

create policy lesson_blocks_read on public.lesson_blocks
  for select to authenticated
  using (public.can_read_lesson_blocks(course_id, lesson_id));
create policy lesson_blocks_insert on public.lesson_blocks
  for insert to authenticated
  with check (public.owns_course(course_id) and public.can_author());
create policy lesson_blocks_update on public.lesson_blocks
  for update to authenticated
  using (public.owns_course(course_id) and public.can_author())
  with check (public.owns_course(course_id) and public.can_author());
create policy lesson_blocks_delete on public.lesson_blocks
  for delete to authenticated
  using (public.owns_course(course_id) and public.can_author());

-- ================================================================ 8 · EXECUTE
-- Regla de 0005:153 / 0006:233.
revoke execute on all functions in schema public from public;
grant execute on function public.can_read_lesson_blocks(uuid, uuid) to authenticated, service_role;
