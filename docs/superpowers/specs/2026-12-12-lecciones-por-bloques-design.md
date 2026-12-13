# Lecciones por bloques (etapa 1): cursos de lectura con texto, imagen, PDF y video

- Fecha: 2026-12-12
- Estado: diseño aprobado por el PO en conversación (partes 1, 2 y 3); pendiente su revisión de este documento.
- Maqueta del panel docente: https://claude.ai/artifact/VgWUmn8YUUYuNdNoBJwqeg
- Relevamiento del código en que se apoya: informe del 2026-12-12 (lecciones, progreso, ADR-003, subidas, panel docente). Las referencias `archivo:línea` de este documento salen de ahí y hay que reverificarlas al implementar.

## 1. Problema y objetivo

La dueña no consigue cursos grabados, pero tiene muchos cursos propios en PDF (`docs/ASTROLOGIA/`, `docs/TAROT/`). Hoy una lección publicada es, por regla de la base, un video de YouTube. El objetivo es que pueda ofrecer cursos de lectura armados por ella misma desde el panel, sin depender de nadie.

## 2. Decisiones de producto (PO, 2026-12-12)

| Tema | Decisión |
|---|---|
| Material | Propio de la dueña |
| Consumo | Lectura dentro del sitio |
| Estructura | Una lección es una pila ordenada de bloques: texto, imagen, PDF y video. El video es opcional; una lección puede ser solo PDF e ilustraciones |
| Video | Como máximo uno por lección |
| Completar | Botón «Marcar como completada»; si la lección tiene video, además hay que haberlo visto |
| Descarga | Opcional por curso, sin cambio de precio; entrega los PDF originales |
| Precio | Sin regla automática ni modalidad «solo PDF» (descartada por el PO) |
| Autonomía | Todo desde el panel docente |
| Entrega | Por etapas; este documento cubre la etapa 1 |

Etapas siguientes, fuera de este documento:

- **Etapa 2:** convertir un PDF a texto con la API gratuita de Google, por tandas de páginas, como borrador. Requiere que la dueña acepte de forma expresa que el nivel gratuito usa el contenido para mejorar productos de Google (hoy esa aceptación existe solo para el tarot).
- **Etapa 3:** ver el PDF por páginas dentro de la lección (protección real del archivo) y cuestionarios de opción múltiple como quinto tipo de bloque (deuda funcional).

## 3. Alcance de la etapa 1

Incluye: bloques de texto, imagen, PDF adjunto y video; publicar sin video; botón de completar; subida protegida de PDF e imágenes; interruptor de descarga por curso; etiquetas «Para leer», «En video», «Video y lectura».

No incluye: conversión con Google, visor de PDF incrustado, cuestionarios, más de un video por lección, arrastrar bloques, PDF generado por el sitio, editor tipo Word. Los `lesson_resources` de Drive siguen como están.

## 4. Experiencia

### Alumno

- Los bloques se muestran en el orden de la docente dentro de `/leccion/[id]`; el currículum y las pestañas de notas, recursos y preguntas siguen.
- Texto: títulos, negrita, cursiva, listas y citas, con los tokens de `tokens.css`.
- Imagen: ancho de lectura, con pie opcional. `alt` obligatorio.
- PDF: tarjeta con nombre y tamaño, botón «Abrir PDF» (otra pestaña) y, si el curso lo permite, «Descargar».
- Video: el reproductor actual, en la posición de su bloque.
- Al final, «Marcar como completada». Si falta ver el video, el botón está deshabilitado y lo dice.
- Una lección sin video no muestra duración, scrubber, capítulos ni tarjeta de fin de video. Tras completar se ofrece la lección siguiente.

### Docente

- La página de lección del panel pasa a ser el editor de la maqueta: pila de bloques con subir, bajar y quitar, y barra para agregar Texto, Imagen, PDF o Video.
- Bloque de texto: `textarea` con botones que insertan marcas y vista previa al lado con el render final.
- Imagen y PDF se suben desde la computadora.
- «Publicar lección» exige al menos un bloque con contenido, no un video.
- En los datos del curso, interruptor «Permitir descargar los PDF de este curso».
- «Ver como alumno» abre la lección en borrador con la vista del alumno (la dueña ya tiene acceso por `resolvePlayerAccess`).

## 5. Modelo de datos

Una migración nueva (timestamp mayor que `20261113140000`); las aplicadas no se editan.

### 5.1 Tabla `lesson_blocks`

| Columna | Tipo | Notas |
|---|---|---|
| `id` | uuid pk | |
| `course_id`, `lesson_id` | uuid | FK compuesta `(lesson_id, course_id)` a `lessons` con cascade, como `lesson_chapters` |
| `position` | int > 0 | `unique(lesson_id, position)` DEFERRABLE |
| `type` | text | CHECK en `('text','image','pdf','video')`; solo se fija al insertar |
| `body` | text | Solo `text`; hasta 20000 caracteres |
| `alt` | text | Solo `image`; obligatorio cuando hay archivo |
| `caption` | text | Solo `image`; opcional |
| `file_path` | text | `image` y `pdf`; **localizador**, solo `service_role` |
| `file_name` | text | `pdf`; nombre para mostrar, saneado en el servidor |
| `size_bytes` | int | `image` y `pdf`; lo escribe el servidor |
| `created_at`, `updated_at` | timestamptz | |

- Un CHECK por tipo impide columnas ajenas al tipo (por ejemplo `body` en un bloque `pdf`).
- Índice único parcial `(lesson_id) where type = 'video'`: un video por lección.
- Tope de 40 bloques por lección (trigger o CHECK diferible; decidirlo al implementar).
- El bloque `video` no guarda nada: marca la posición. El video sigue en `lessons.video_id` y `lessons.duration_seconds`, con sus triggers, capítulos y notas intactos.
- **Backfill:** un bloque `video` en posición 1 para cada lección con `video_id` no nulo. Una lección con `video_id` y sin bloque `video` se trata igual que si lo tuviera primero (defensa ante datos viejos).

### 5.2 Clasificación y permisos

`lesson_blocks` es **Regla B** (la fila entera es contenido pago), como `lesson_chapters`.

- `anon`: ningún grant.
- `authenticated` SELECT: todas las columnas salvo `file_path`. Policy: `owns_course(course_id)` o admin, o lección publicada y (`has_course_access(course_id)` o `lesson_is_preview(lesson_id)`).
- `authenticated` INSERT: `course_id, lesson_id, position, type, body, alt, caption`. UPDATE: `position, body, alt, caption`. DELETE: sí. Todo bajo `owns_course` y `can_author`.
- `file_path`, `file_name`, `size_bytes`: solo `service_role`, con trigger guardián al estilo `lessons_guard`.
- `body`, `alt`, `caption` y `file_name` son texto escribible por la sesión y legible por clientes: llevan su CHECK `*_no_locator` y su guard, y se declaran en los tests de localizadores (`locator-*.test.mjs`: actor y fila por tabla).
- `revoke execute on all functions in schema public from public` al final y `search_path = ''` en toda función.

### 5.3 Columnas nuevas en tablas existentes

- `lessons.has_reading boolean not null default false`. La mantiene un trigger DEFINER sobre `lesson_blocks`: verdadero si existe al menos un bloque `text` con `body` no vacío, o `image`/`pdf` con `file_path`. El cliente no la escribe. Es catálogo: legible por `anon`, para poder mostrar la etiqueta sin leer los bloques.
- `courses.pdf_download_enabled boolean not null default false`, escribible por la docente dueña. Es distinta de `includes_pdf` e `includes_downloads`, que son texto de vidriera.
- `lesson_progress.read_confirmed_at timestamptz` (ver §7).

### 5.4 Regla de publicación

`lessons_published_needs_video` se reemplaza por:

```
not is_published
or (video_id is not null and duration_seconds > 0)
or has_reading
```

Consecuencia buscada: quitar el último bloque con contenido de una lección publicada sin video falla en la base; la acción devuelve «Una lección publicada no puede quedar vacía».

### 5.5 Etiqueta de formato

Función pura en `src/lib/`: `duration_seconds > 0` y `has_reading` dan «En video», «Para leer» o «Video y lectura». La del curso se agrega de sus lecciones publicadas. Las horas totales siguen sumando solo video. Un curso sin video no queda oculto por el filtro de duración del catálogo.

## 6. Entrega de contenido (extiende ADR-003)

- `getLessonAccess` no cambia y sigue sin crear el cliente `service_role` (hay un test que lo fija).
- `getLessonPlayerData`, después de comprobar acceso, lee los bloques. El texto puede leerse con la sesión (la policy ya corta); `file_path` se lee con `service_role`.
- **Imágenes:** URL firmadas por una hora en el servidor, mostradas con `SignedImage`. La página ya llama a `connection()`.
- **PDF:** Route Handler `GET /leccion/[id]/archivo/[blockId]`, calcado de la ruta de recursos: `withRateLimit`, mismo `403` vacío para UUID inválido, sin acceso, inexistente o de otra lección, y `302` con `Cache-Control: private, no-store` a una URL firmada de vida corta (60 s).
  - Sin parámetros: disposición `inline` (se abre en el visor del navegador).
  - `?descargar=1`: solo si `courses.pdf_download_enabled`; URL firmada con nombre de descarga. Si el curso no lo permite, `403`.
- El HTML de la lección nunca contiene `file_path` ni una URL de Storage de un PDF.

**Límite conocido y aceptado para la etapa 1:** «Abrir PDF» usa el visor del navegador, desde donde un alumno inscripto puede guardar el archivo. Con la descarga apagada solo desaparece el botón. Se documenta en `docs/claude/known-gaps.md`; la protección real llega con la etapa 3.

## 7. Progreso (nuevo ADR; enmienda ADR-007 y ADR-013)

`completed` sigue siendo derivado y sin bypass, ni para `service_role`. Cambia la función de la que deriva.

- `lesson_progress.read_confirmed_at`: el cliente puede enviarla en INSERT y UPDATE, pero el guard ignora el valor recibido: si llega no nula y estaba nula, escribe `now()`; una vez escrita no cambia.
- `lesson_progress_completes(lesson_id, seconds, read_confirmed)`:
  - `tiene_video` = `video_id is not null and duration_seconds > 0`.
  - `video_ok` = no `tiene_video`, o `seconds*100 >= duration_seconds*90` (igual que hoy).
  - `lectura_ok` = no `has_reading`, o `read_confirmed`.
  - Completa si (`tiene_video` o `has_reading`) y `video_ok` y `lectura_ok`.

| Lección | Se completa cuando |
|---|---|
| Solo video | 90% visto, automático (sin cambios) |
| Solo lectura | El alumno confirma la lectura |
| Lectura y video | 90% visto y lectura confirmada |

- Completar sigue siendo irreversible; agregar bloques después no descompleta a nadie.
- El tope de reloj de `seconds_watched` no cambia.
- Server Action `confirmLessonRead` en `app/leccion/[id]/actions.ts`: sesión de la alumna, `withRateLimit` con entrada propia en `limits.ts`, mismo patrón UPDATE, INSERT y reintento ante 23505 que `saveLessonProgress`, `actionError` para los errores, y `maybeNotifyCourseCompleted` si la lección queda completa.
- `certificate_eligible`, el porcentaje, el roster y el mail de curso completo no cambian: cuentan lecciones publicadas completadas.
- El ADR deja escrito que en una lectura no se mide si se leyó; el certificado ya es constancia de recorrido (ADR-013).

## 8. Subida de archivos (nuevo ADR; relacionado con D-34 y ADR-015)

El bucket `uploads` no se toca: sigue siendo solo imágenes de hasta 5 MiB y sin escrituras de sesión.

- **Bucket nuevo y privado `lesson-files`**: MIME permitidos `application/pdf`, `image/jpeg`, `image/png`, `image/webp`; tope de 25 MiB. Declarado en migración y en `supabase/config.toml`. Sin ninguna policy para clientes: solo `service_role` lee, firma, escribe y borra.
- Ruta: `lessons/<course_id>/<lesson_id>/<uuid>.<ext>`, armada por el servidor; un CHECK ata `file_path` al curso y la lección de la fila.
- Una Server Action no puede recibir un PDF grande (`bodySizeLimit` de 4 MB y el tope de las funciones de Netlify), así que la subida va en tres pasos:
  1. `requestBlockUploadAction` (docente, `assertOwnsCourse`): valida tipo y tamaño declarados, elige la ruta y devuelve una URL de subida firmada de un solo uso para esa ruta.
  2. El navegador sube el archivo directo a Storage con esa URL.
  3. `finalizeBlockUploadAction`: el servidor lee el objeto con `service_role`, verifica firma de archivo (`%PDF-` o las de imagen de `lib/validation/image.ts`) y tamaño real, y recién entonces escribe `file_path`, `file_name` y `size_bytes` en el bloque. Si algo falla, borra el objeto.
- Topes: PDF 25 MiB, imagen 5 MiB. El `Content-Type` declarado no se cree.
- Reemplazar un archivo o quitar un bloque borra el objeto anterior. Borrar una lección o un curso borra primero los objetos de su prefijo.
- Un archivo subido y nunca confirmado queda huérfano; se anota en `known-gaps.md` (sin barrido automático en esta etapa).
- La API exacta de URL de subida firmada de Supabase se confirma en su documentación vigente antes de implementar. Si la CSP necesita un origen nuevo en `connect-src`, va a `buildCsp` con su test.
- Presupuesto: 1 GB en el plan gratuito de Storage; los PDF de la dueña promedian 1,3 MB y el mayor pesa 18 MB.

## 9. Texto con formato

- Se guarda como texto con un subconjunto de marcas: `## ` título, `**negrita**`, `*cursiva*`, listas con `- ` y `1. `, cita con `> ` y párrafos separados por línea en blanco.
- Sin enlaces, sin HTML, sin imágenes en línea (la imagen es un bloque).
- Intérprete propio en `src/lib/lesson-blocks/` que devuelve nodos de React. Sin `dangerouslySetInnerHTML`; la vista de la alumna no suma dependencia. Lo no reconocido se muestra como texto. (T-124: el **editor** de la docente usa Tiptap 3, que se carga solo en la página del editor; lo guardado y el intérprete siguen siendo estos. Además de las marcas de arriba, el intérprete entiende `\*`, `\#`, `\>`, `\-`, `\.` y `\\` como literales, `***x***` y una línea con solo `>` que separa párrafos dentro de una cita.)
- El mismo intérprete lee el texto que abre el editor visual y dibuja la vista del alumno; ya no hay panel de vista previa aparte (T-124: el editor es la vista previa).
- Cambiar de editor no exige migrar lo guardado (T-124 lo comprobó: pasó de un `textarea` con botones a un editor visual sin tocar la base).

## 10. Server Actions y rutas nuevas

Todas con `withRateLimit("<mismo nombre>")` y su línea en `lib/rate-limit/limits.ts`; `requireTeacher` y `assertOwnsCourse` dentro del `try`; validación con Zod; errores por `actionError`.

| Nombre | Cliente | Qué hace |
|---|---|---|
| `createBlockAction` | sesión | Inserta un bloque al final |
| `updateBlockAction` | sesión | Edita `body`, `alt` o `caption` |
| `moveBlockAction` | sesión | Intercambia posiciones, como `moveLessonAction` |
| `deleteBlockAction` | sesión + `service_role` | Borra el bloque y su archivo |
| `requestBlockUploadAction` | `service_role` | Paso 1 de la subida |
| `finalizeBlockUploadAction` | `service_role` | Paso 3 de la subida |
| `confirmLessonRead` | sesión (alumna) | Confirma la lectura |
| `GET /leccion/[id]/archivo/[blockId]` | `service_role` tras acceso | Abre o descarga un PDF |

`attachLessonVideoAction` y `setLessonPublishedAction` siguen; publicar deja de exigir video. El interruptor de descarga entra en la acción que ya guarda los datos del curso.

## 11. Pruebas

**Base (`webApp/supabase`, PGlite):**

- `anon` y un alumno no inscripto no leen filas de `lesson_blocks`; nadie lee `file_path` desde un cliente.
- La docente no escribe `file_path`, `file_name`, `size_bytes` ni `has_reading`.
- Publicar: pasa con solo lectura, falla con una lección vacía, falla al vaciar una publicada.
- Progreso: las tres filas de la tabla de §7; `read_confirmed_at` ignora el valor del cliente y no se reescribe; sin video visto no se completa una lección mixta; completar es irreversible. Con controles de mutación como los existentes.
- Regresión de `c.1` (umbral de video) sin cambios de resultado.
- Actualizar `insert-guards` (lista de INSERT esperada), `guard-reachability` (`CASOS` para cada trigger nuevo), los tests de localizadores y `seed.mjs`.

**Unitarios (Vitest):** intérprete de marcas (incluidos intentos de inyectar HTML), etiqueta de formato, validación de archivos, cada acción nueva, la ruta de archivo (mismo `403` en todos los fallos, descarga negada sin permiso del curso), `coverage.test.ts` de rate limits y `csp.test.ts` si cambia la CSP.

**E2E (Playwright, stack local, candado `.claude/locks/e2e`, puerto 3101):** la docente arma y publica una lección de solo PDF e ilustraciones; una alumna inscripta la lee, abre el PDF, la marca como completada, el curso llega a 100% y obtiene certificado; una lección de video existente se comporta igual; el HTML del reproductor no contiene localizadores.

**Stack local:** `supabase/harness/b1-postgrest-attacks.sh` para las policies de Storage del bucket nuevo. Nunca contra la nube.

**Manual, del PO:** cargar una lección real desde el panel y leerla en un celular.

## 12. Orden de construcción

Cada pieza en su rama, con plan en `engram/plans/`, QA propia y merge a `dev`. Se publica todo junto al cerrar la etapa.

| Pieza | Contenido | Nivel |
|---|---|---|
| 1 | Migración: `lesson_blocks`, permisos, `has_reading`, regla de publicación, progreso, ADR y tests de base | Strong, con verificador ciego |
| 2 | Bucket `lesson-files`, subida en tres pasos, ruta de archivo, ADR | Strong, con verificador ciego |
| 3 | Panel docente: editor de bloques y sus acciones | Strong en acciones, Advisory en interfaz |
| 4 | Vista del alumno: render de bloques, botón de completar, etiquetas en currículum y catálogo | Advisory, con QA sobre el progreso |
| 5 | Interruptor de descarga, e2e de punta a punta, documentación (`CLAUDE.md`, `docs/claude/*`, corrección de `known-gaps.md:7-8`, que dice que los recursos no se descargan) | Advisory |

## 13. Riesgos y puntos abiertos

- El plan gratuito de Supabase limita el almacenamiento a 1 GB y el tamaño por archivo; confirmar los valores vigentes antes de fijar los 25 MiB.
- La subida directa a Storage con URL firmada es un patrón nuevo en el repo: su ADR tiene que dejar claro por qué no rompe la regla de «sin escrituras de sesión» (la ruta la elige el servidor, el permiso es de un solo uso y el archivo no vale hasta que el servidor lo verifica).
- Las notas del alumno guardan `at_seconds`; en una lección sin video se guardan con 0 y no muestran marca de tiempo.
- No se sabe cuántas lecciones reales hay en producción; el backfill tiene que ser correcto para cualquier cantidad y se prueba con `cloud-parity.sh` antes del release.
- Cambiar una regla de progreso sin bypass exige que la migración sea atómica: función, guards y CHECK en la misma transacción.
