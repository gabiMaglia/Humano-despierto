-- T-120 · ADR-019 · Lecciones por bloques, pieza 2: archivos de los bloques image y pdf.
--
-- Este archivo crea:
--   · `lesson_blocks_file_path_shape`: `file_path` solo admite
--     `lessons/<course_id>/<lesson_id>/<uuid>.<ext>` con los ids de SU fila, y la extension de su
--     tipo (`pdf` para pdf; `jpg`, `png` o `webp` para image).
--   · `lesson_blocks_file_path_key`: un objeto lo apunta un solo bloque.
--   · `lesson_file_retired` + dos triggers (ronda 3): una ruta que deja de valer no vuelve a adjuntarse.
--   · El bucket privado `lesson-files` (25 MiB, PDF y tres formatos de imagen) SIN ninguna policy.
--
-- POR QUE UN CHECK Y NO UN GUARD (mismo criterio que `courses_cover_path_no_locator`, 0030). El CHECK
-- lee `course_id`, `lesson_id` y `type` de la misma fila: "el archivo de este bloque vive en la
-- carpeta de su leccion" queda dicho sin trigger nuevo ni caso de alcanzabilidad (ADR-011). Es
-- invariante, no permiso: vale tambien para service_role, que es el unico que escribe la columna
-- (`lesson_blocks_guard`, 0083). Sin el, un error del servidor podria atar un bloque al objeto de
-- otro curso, y la ruta de entrega del PDF lo firmaria para quien tenga acceso a ESTE curso.
-- Los ids son uuid (solo hex y guiones): concatenarlos en la regex no mete metacaracteres.
--
-- POR QUE EL UNICO. Si dos bloques apuntaran al mismo objeto, borrar o reemplazar el archivo de uno
-- dejaria al otro apuntando a nada. Tambien cierra la carrera de dos confirmaciones que eligen el
-- mismo objeto: la segunda falla con 23505 y el servidor no borra un objeto que ya es de otro bloque.
--
-- Las filas existentes cumplen: hasta esta pieza ningun camino escribia `file_path` (0083 no se
-- aplico en la nube antes que esta), asi que el CHECK se valida directo, sin `not valid`.

alter table public.lesson_blocks
  add constraint lesson_blocks_file_path_shape check (
    file_path is null
    or file_path ~ (
      '^lessons/' || course_id::text || '/' || lesson_id::text ||
      '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.' ||
      case when type = 'pdf' then 'pdf' else '(jpg|png|webp)' end || '$')
  );

create unique index lesson_blocks_file_path_key
  on public.lesson_blocks (file_path) where file_path is not null;

-- ---------------------------------------------------------------- rutas retiradas (ADR-019, ronda 3)
-- UNA RUTA QUE DEJO DE VALER NO VUELVE A ADJUNTARSE NUNCA. El reemplazo escribe la ruta nueva
-- condicionado a la anterior y despues borra el objeto anterior. Ese compare-and-set mira el VALOR de
-- `file_path`, no su historia (ABA, D4): un reintento de la confirmacion vieja (T1 -> T0) entraba
-- entre el UPDATE y el borrado de la otra, y el bloque quedaba en T0 sin T0 ni T1 en Storage.
-- Con esta tabla, borrar el objeto de una ruta retirada es siempre seguro: ninguna fila la apunta ni
-- la puede volver a apuntar. Las filas no se borran nunca: son la garantia. `object_removed_at` lo
-- marca el servidor cuando Storage confirmo el borrado (sin marca = falta barrer).
-- Solo service_role, y solo lo minimo: lee, y marca `object_removed_at`. Las filas las escribe el
-- trigger (DEFINER). Ninguna sesion la ve: son localizadores de contenido pago.
create table public.lesson_file_retired (
  path              text        primary key,
  retired_at        timestamptz not null default now(),
  object_removed_at timestamptz null
);

alter table public.lesson_file_retired enable row level security;
revoke all on public.lesson_file_retired from public, anon, authenticated, service_role;
grant select (path, retired_at, object_removed_at) on public.lesson_file_retired to service_role;
grant update (object_removed_at) on public.lesson_file_retired to service_role;

-- SERIALIZACION ENTRE FILAS. Sobre la misma fila alcanza el candado de fila: el reintento de D4
-- espera a la primera y su chequeo ya ve la ruta retirada. Entre filas distintas, sin candado, B
-- podia chequear T (todavia no retirada) antes del commit de A que la retira, y el indice unico la
-- dejaba pasar apenas A soltaba T. Los dos triggers toman `pg_advisory_xact_lock(1201, hash)` de las
-- rutas que tocan, ANTES de escribir la fila (BEFORE): quien llega segundo espera el commit del
-- primero y, en READ COMMITTED, su chequeo (otra sentencia, otra foto) ya ve la ruta retirada. En
-- orden de hash, para que dos reemplazos cruzados (T0->T1 y T1->T0) no se traben entre si. La clase
-- 1201 (T-120) separa estos candados de cualquier otro; un choque de hash solo serializa de mas.
create or replace function public.lock_lesson_file_paths(p_a text, p_b text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_a int := case when p_a is null then null else hashtext(p_a) end;
  v_b int := case when p_b is null then null else hashtext(p_b) end;
begin
  if v_a is not null and v_b is not null and v_b < v_a then
    perform pg_advisory_xact_lock(1201, v_b);
    perform pg_advisory_xact_lock(1201, v_a);
  else
    if v_a is not null then perform pg_advisory_xact_lock(1201, v_a); end if;
    if v_b is not null and v_b is distinct from v_a then perform pg_advisory_xact_lock(1201, v_b); end if;
  end if;
end;
$$;

-- INVARIANTE (sin bypass, tambien service_role y el owner): la ruta nueva no puede estar retirada.
-- Toma tambien el candado de la ruta vieja (UPDATE y DELETE), para que el retiro del AFTER no tenga
-- que pedirlo con la fila ya escrita (ahi podia trabarse con quien espera el indice unico).
create or replace function public.guard_lesson_file_not_retired()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old text := case when tg_op in ('UPDATE', 'DELETE') then old.file_path end;
  v_new text := case when tg_op in ('INSERT', 'UPDATE') then new.file_path end;
begin
  if tg_op = 'UPDATE' and v_old is not distinct from v_new then
    return new;
  end if;
  perform public.lock_lesson_file_paths(v_old, v_new);
  if v_new is not null and exists (select 1 from public.lesson_file_retired r where r.path = v_new) then
    raise exception 'lesson_file_retired: esa ruta ya se retiro y no vuelve a adjuntarse'
      using errcode = '55000';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create trigger lesson_blocks_file_path_not_retired
  before insert or update of file_path or delete on public.lesson_blocks
  for each row execute function public.guard_lesson_file_not_retired();

-- Anota la ruta que dejo de valer: UPDATE a otra o a null, DELETE de la fila (tambien por la
-- cascada de leccion o curso). AFTER: solo si la fila de verdad cambio.
create or replace function public.retire_lesson_file_path()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.file_path is not null and (tg_op = 'DELETE' or new.file_path is distinct from old.file_path) then
    insert into public.lesson_file_retired (path) values (old.file_path) on conflict (path) do nothing;
  end if;
  return null;
end;
$$;

create trigger lesson_blocks_retire_file_path
  after update of file_path or delete on public.lesson_blocks
  for each row execute function public.retire_lesson_file_path();

revoke execute on all functions in schema public from public;
revoke execute on function public.lock_lesson_file_paths(text, text) from anon, authenticated, service_role;
revoke execute on function public.guard_lesson_file_not_retired() from anon, authenticated, service_role;
revoke execute on function public.retire_lesson_file_path() from anon, authenticated, service_role;

-- ---------------------------------------------------------------- Storage (ADR-019)
-- PGlite no trae el schema `storage`: el bloque se saltea y la suite no prueba el bucket. Lo
-- verifica el harness HTTP (b1, casos lf*) contra el stack local.
--
-- SIN POLICIES, a proposito: ninguna sesion lee, lista, firma, sube ni borra en `lesson-files`.
-- service_role lo hace todo (RLS no lo alcanza). La subida del navegador usa una URL de subida
-- firmada que crea service_role para una ruta que elige el servidor (ADR-019): el token autoriza
-- ESE path y nada mas, y con `upsert` apagado no pisa un objeto que ya existe.
-- Los limites van tambien aca y no solo en config.toml, que solo rige en local. 26214400 = 25 MiB,
-- debajo del tope global del plan gratuito (50 MB por archivo).
-- Es el techo del bucket; el tope por tipo (PDF 25 MiB, imagen 5 MiB), la firma real del archivo y
-- el MIME guardado los verifica el servidor al confirmar (`finalizeBlockUploadAction`).
do $$
begin
  if to_regclass('storage.objects') is null then
    raise notice 'T-120: sin schema storage (PGlite); bucket lesson-files no se crea';
    return;
  end if;

  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('lesson-files', 'lesson-files', false, 26214400,
          array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
  on conflict (id) do update
    set public = false,
        file_size_limit = excluded.file_size_limit,
        allowed_mime_types = excluded.allowed_mime_types;
end;
$$;
