-- T-120 · ADR-019 · Lecciones por bloques, pieza 2: archivos de los bloques image y pdf.
--
-- Este archivo crea:
--   · `lesson_blocks_file_path_shape`: `file_path` solo admite
--     `lessons/<course_id>/<lesson_id>/<uuid>.<ext>` con los ids de SU fila, y la extension de su
--     tipo (`pdf` para pdf; `jpg`, `png` o `webp` para image).
--   · `lesson_blocks_file_path_key`: un objeto lo apunta un solo bloque.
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
