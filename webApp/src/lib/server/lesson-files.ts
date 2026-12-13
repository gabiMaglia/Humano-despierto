import "server-only";
import { createClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/supabase/service";
import { getLessonAccess } from "@/lib/server/lesson-player";
import { log } from "@/lib/server/log";
import { isUuid } from "@/lib/validation/image";
import {
  GENERIC_PDF_NAME,
  LESSON_FILES_BUCKET,
  LESSON_FILE_MIME,
  detectLessonFileKind,
  isLessonFilePath,
  maxBytesFor,
  type LessonFileKind,
} from "@/lib/validation/lesson-files";

// Archivos de los bloques image y pdf (T-120, ADR-019). Bucket privado SIN policies: todo lo que
// toca Storage aca es service_role, y siempre despues de que el llamador verifico el permiso.

/** Vida de la URL firmada de lectura (diseño §6). Alcanza para que el navegador arranque la descarga. */
export const READ_URL_TTL_SECONDS = 60;

// Bytes de cabecera que se leen para verificar la firma: `%PDF-` son 5, WEBP pide 12.
const HEAD_BYTES = 16;

function bucket() {
  return createServiceRoleClient().storage.from(LESSON_FILES_BUCKET);
}

/**
 * URL de subida firmada para UNA ruta que armo el servidor. Sin `upsert`: con el objeto ya creado,
 * el mismo token no lo pisa. Vive 2 h (fijo en Storage). No da lectura de nada.
 */
export async function createLessonUploadUrl(path: string): Promise<string> {
  if (!isLessonFilePath(path)) throw new Error("Ruta de archivo de leccion invalida");
  const { data, error } = await bucket().createSignedUploadUrl(path);
  if (error || !data) throw new Error(`No se pudo firmar la subida (${error?.message ?? "sin datos"})`);
  return data.signedUrl;
}

export type FileInspection =
  | { ok: true; kind: LessonFileKind; size: number }
  | { ok: false; reason: "missing" | "empty" | "too_big" | "mime" | "signature" };

function isNotFound(error: unknown): boolean {
  const e = error as { status?: number; statusCode?: string | number };
  return e?.status === 404 || String(e?.statusCode) === "404";
}

/**
 * Lee de Storage lo que realmente quedo: tamaño y MIME guardados (`info`) y los primeros bytes. No
 * cree nada de lo que declaro el navegador. El MIME guardado importa porque es el que Storage manda
 * al servir el archivo. La cabecera se pide con `Range` y ademas se corta el cuerpo apenas llegan
 * los bytes necesarios: si el servidor ignora el rango, igual no se bajan 25 MiB.
 */
export async function inspectLessonFile(
  path: string,
  expected: LessonFileKind,
  fetchImpl: typeof fetch = fetch,
): Promise<FileInspection> {
  const storage = bucket();
  const { data: info, error: infoError } = await storage.info(path);
  if (infoError) {
    if (isNotFound(infoError)) return { ok: false, reason: "missing" };
    throw new Error(`No se pudo leer el archivo subido (${infoError.message})`);
  }
  const size = info?.size;
  if (typeof size !== "number" || !Number.isInteger(size) || size <= 0) return { ok: false, reason: "empty" };
  if (size > maxBytesFor(expected)) return { ok: false, reason: "too_big" };
  const stored = info.contentType ?? (info.metadata as { mimetype?: string } | undefined)?.mimetype;
  if (stored !== LESSON_FILE_MIME[expected]) return { ok: false, reason: "mime" };

  const head = await readHead(path, Math.min(HEAD_BYTES, size), fetchImpl);
  if (detectLessonFileKind(head) !== expected) return { ok: false, reason: "signature" };
  return { ok: true, kind: expected, size };
}

/** Tope de la lectura de la cabecera: un Storage lento no retiene la confirmacion (ni las demas acciones de la pagina). */
export const HEAD_READ_TIMEOUT_MS = 10_000;

// `needed` = bytes que el objeto TIENE que dar (16, o su tamaño si es menor). Una lectura que trae menos,
// o que no llega a tiempo, es un problema de red y no un archivo invalido: lanza, y el objeto no se borra
// (B1, ronda 2 de T-120).
//
// B1 (QA T-121): en Next el `fetch` global deduplica todo GET sin `signal` partiendo el cuerpo con `tee()` y
// guardando la otra rama sin leer; `cancel()` de una rama no resuelve hasta cancelar las dos, y esperarlo
// colgaba la accion. Con su propia señal el pedido sale de la deduplicacion; al terminar se aborta, lo que
// cierra la conexion del rango, y el `cancel` no se espera.
async function readHead(path: string, needed: number, fetchImpl: typeof fetch): Promise<Uint8Array> {
  const { data, error } = await bucket().createSignedUrl(path, READ_URL_TTL_SECONDS);
  if (error || !data) throw new Error(`No se pudo firmar la lectura (${error?.message ?? "sin datos"})`);

  const controller = new AbortController();
  const timedOut = new Promise<never>((_, reject) => {
    controller.signal.addEventListener("abort", () => reject(new Error("Se agoto el tiempo para leer el archivo subido")), { once: true });
  });
  timedOut.catch(() => {});
  const timer = setTimeout(() => controller.abort(), HEAD_READ_TIMEOUT_MS);
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  const head = new Uint8Array(HEAD_BYTES);
  let filled = 0;
  try {
    const res = await Promise.race([
      fetchImpl(data.signedUrl, { headers: { Range: `bytes=0-${HEAD_BYTES - 1}` }, cache: "no-store", signal: controller.signal }),
      timedOut,
    ]);
    if (!res.ok || !res.body) throw new Error(`No se pudo leer el archivo subido (HTTP ${res.status})`);
    reader = res.body.getReader();
    while (filled < HEAD_BYTES) {
      const { done, value } = await Promise.race([reader.read(), timedOut]);
      if (done || !value) break;
      const take = Math.min(value.length, HEAD_BYTES - filled);
      head.set(value.subarray(0, take), filled);
      filled += take;
    }
  } finally {
    clearTimeout(timer);
    controller.abort();
    void reader?.cancel().catch(() => {});
  }
  if (filled < needed) throw new Error(`Lectura incompleta del archivo subido (${filled} de ${needed} bytes)`);
  return head.subarray(0, filled);
}

export interface FileBlockRow {
  id: string;
  course_id: string;
  lesson_id: string;
  type: string;
  alt: string | null;
  file_path: string | null;
  file_name: string | null;
  size_bytes: number | null;
}

/**
 * El bloque de ESE curso (null si no existe o es de otro). service_role porque `file_path` no lo lee
 * ninguna sesion; el llamador ya paso `assertOwnsCourse(courseId)`.
 */
export async function getFileBlock(courseId: string, blockId: string): Promise<FileBlockRow | null> {
  const { data, error } = await createServiceRoleClient()
    .from("lesson_blocks")
    .select("id, course_id, lesson_id, type, alt, file_path, file_name, size_bytes")
    .eq("id", blockId)
    .eq("course_id", courseId)
    .maybeSingle();
  if (error) throw new Error(`No se pudo leer el bloque (${error.code ?? "sin código"})`);
  return (data as FileBlockRow | null) ?? null;
}

export type AttachResult =
  | { ok: true; fileName: string | null; sizeBytes: number }
  | { ok: false; reason: "conflict" | "taken" | "retired" };

interface AttachArgs {
  blockId: string;
  courseId: string;
  /** La ruta que tenia el bloque al leerlo. El UPDATE solo pasa si sigue siendo esa (carrera). */
  previousPath: string | null;
  path: string;
  /** Solo pdf; null en una imagen. */
  fileName: string | null;
  sizeBytes: number;
}

/**
 * Escribe la ruta nueva en UNA sentencia (una leccion publicada sin video no puede quedar un
 * instante sin contenido: 23514) y recien despues borra el objeto anterior. El UPDATE esta
 * condicionado a la ruta que se leyo: si otra confirmacion gano, no se pisa nada (`conflict`).
 * Ese CAS mira el valor, no la historia (ABA, D4): lo completa la base, que retira la ruta vieja y
 * no deja volver a escribirla (55000 → `retired`: la accion le pide a la docente volver a subir).
 * Por eso borrar el objeto anterior despues del UPDATE es siempre seguro.
 */
export async function attachBlockFile(args: AttachArgs): Promise<AttachResult> {
  const service = createServiceRoleClient();
  const write = (fileName: string | null) => {
    const values: Record<string, unknown> = { file_path: args.path };
    if (fileName !== null) values.file_name = fileName;
    values.size_bytes = args.sizeBytes;
    const q = service.from("lesson_blocks").update(values).eq("id", args.blockId).eq("course_id", args.courseId);
    return (args.previousPath === null ? q.is("file_path", null) : q.eq("file_path", args.previousPath)).select("id");
  };

  let fileName = args.fileName;
  let { data, error } = await write(fileName);
  // El nombre lo saneo el servidor, pero el CHECK de forma (23514) y el guard de coincidencia exacta
  // (42501) tienen la ultima palabra. Un nombre nunca hace fallar la confirmacion: va el generico.
  if (error && fileName !== null && fileName !== GENERIC_PDF_NAME && (error.code === "23514" || error.code === "42501")) {
    log.warn("lesson_file_name_replaced", { block_id: args.blockId, code: error.code });
    fileName = GENERIC_PDF_NAME;
    ({ data, error } = await write(fileName));
  }
  if (error) {
    if (error.code === "23505") return { ok: false, reason: "taken" };
    if (error.code === "55000") return { ok: false, reason: "retired" };
    throw new Error(`No se pudo guardar el archivo en el bloque (${error.code ?? "sin código"})`);
  }
  if (!data || data.length === 0) return { ok: false, reason: "conflict" };

  if (args.previousPath && args.previousPath !== args.path) await removeLessonFiles([args.previousPath]);
  return { ok: true, fileName, sizeBytes: args.sizeBytes };
}

const REMOVE_CHUNK = 100;

/**
 * Ronda 3: anota que Storage ya borro esos objetos. Solo afecta rutas retiradas (las que estan en
 * `lesson_file_retired`); para las demas no hay fila y no hace nada. Si falla, el barrido de
 * retiradas las vuelve a borrar: borrar un objeto que ya no existe no rompe nada.
 */
async function markRemoved(paths: string[]): Promise<void> {
  const { error } = await createServiceRoleClient()
    .from("lesson_file_retired")
    .update({ object_removed_at: new Date().toISOString() })
    .in("path", paths)
    .is("object_removed_at", null);
  if (error) log.error("lesson_files_mark_failed", { count: paths.length, code: error.code ?? null });
}

/** Borra por tandas y devuelve cuantos objetos borro Storage y que rutas quedaron resueltas. */
async function removeChunks(paths: string[]): Promise<{ removed: number; cleared: string[] }> {
  const storage = bucket();
  let removed = 0;
  const cleared: string[] = [];
  for (let i = 0; i < paths.length; i += REMOVE_CHUNK) {
    const chunk = paths.slice(i, i + REMOVE_CHUNK);
    const { data, error } = await storage.remove(chunk);
    if (error) {
      log.error("lesson_files_orphan", { count: chunk.length, message: error.message });
      continue;
    }
    removed += data?.length ?? 0;
    cleared.push(...chunk);
    await markRemoved(chunk);
  }
  return { removed, cleared };
}

/**
 * Borra objetos del bucket. Solo rutas con la forma de 0084: nunca un path que no sea de una
 * leccion. No lanza: un objeto que no se pudo borrar queda huerfano y se registra.
 */
export async function removeLessonFiles(paths: (string | null | undefined)[]): Promise<number> {
  const valid = [...new Set(paths.filter((p): p is string => isLessonFilePath(p)))];
  if (valid.length === 0) return 0;
  return (await removeChunks(valid)).removed;
}

const SWEEP_MAX = 1000;

/**
 * Ronda 3: borra los objetos de rutas retiradas que todavia no se borraron (un borrado que fallo, o
 * una ruta que retiro la cascada de una leccion o un curso) y las marca. Siempre seguro: la base no
 * deja volver a adjuntar una ruta retirada. Las filas no se borran: son la garantia. Devuelve
 * cuantas rutas quedaron resueltas. No lanza. Lo llaman, acotado, los borrados del panel (T-121).
 */
export async function sweepRetiredLessonFiles(limit: number): Promise<number> {
  const n = Math.min(SWEEP_MAX, Math.max(1, Math.floor(Number.isFinite(limit) ? limit : 1)));
  try {
    const { data, error } = await createServiceRoleClient()
      .from("lesson_file_retired")
      .select("path")
      .is("object_removed_at", null)
      .order("retired_at")
      .limit(n);
    if (error) throw new Error(`No se pudieron leer las rutas retiradas (${error.code ?? "sin código"})`);
    const paths = ((data ?? []) as { path: string }[]).map((r) => r.path).filter((p) => isLessonFilePath(p));
    if (paths.length === 0) return 0;
    return (await removeChunks(paths)).cleared.length;
  } catch (err) {
    log.error("lesson_files_sweep_failed", { err });
    return 0;
  }
}

const LIST_PAGE = 100;

async function listAll(prefix: string): Promise<{ id: string | null; name: string }[]> {
  const storage = bucket();
  const out: { id: string | null; name: string }[] = [];
  for (let offset = 0; ; offset += LIST_PAGE) {
    const { data, error } = await storage.list(prefix, { limit: LIST_PAGE, offset });
    if (error) throw new Error(`No se pudo listar ${prefix} (${error.message})`);
    out.push(...(data ?? []));
    if (!data || data.length < LIST_PAGE) return out;
  }
}

/**
 * Borra todo lo que haya en la carpeta de una leccion BORRADA, o de todas las lecciones de un curso
 * BORRADO, confirmado o no (un objeto subido y nunca confirmado tambien vive ahi). Llamarla despues
 * de borrar la fila; con la fila viva no hace nada. Recorre Storage y no la
 * tabla, a proposito: asi tambien encuentra lo que ninguna fila apunta. No lanza.
 */
export async function removeLessonFilesUnder(courseId: string, lessonId?: string): Promise<number> {
  if (!isUuid(courseId) || (lessonId !== undefined && !isUuid(lessonId))) return 0;
  try {
    // Ronda 3: solo la carpeta de algo que ya no existe. En una leccion viva, una confirmacion en
    // curso podia adjuntar un objeto que este barrido borraba (bloque apuntando a nada). Borrada la
    // fila, ningun bloque puede volver a apuntar ahi (FK y CHECK de forma de 0084).
    const { data: alive, error } = await createServiceRoleClient()
      .from(lessonId ? "lessons" : "courses")
      .select("id")
      .eq("id", lessonId ?? courseId)
      .maybeSingle();
    if (error) throw new Error(`No se pudo verificar que la carpeta sea de algo borrado (${error.code ?? "sin código"})`);
    if (alive) {
      log.error("lesson_files_sweep_live_folder", { course_id: courseId, lesson_id: lessonId ?? null });
      return 0;
    }
    const lessons = lessonId
      ? [lessonId]
      : (await listAll(`lessons/${courseId}`)).filter((e) => e.id === null && isUuid(e.name)).map((e) => e.name);
    const paths: string[] = [];
    for (const lesson of lessons) {
      const prefix = `lessons/${courseId}/${lesson}`;
      for (const e of await listAll(prefix)) if (e.id !== null) paths.push(`${prefix}/${e.name}`);
    }
    return await removeLessonFiles(paths);
  } catch (err) {
    log.error("lesson_files_cleanup_failed", { course_id: courseId, lesson_id: lessonId ?? null, err });
    return 0;
  }
}

/** Tope del barrido de retiradas que sigue a cada borrado del panel: acota lo que cuesta un clic. */
export const CLEANUP_SWEEP_LIMIT = 50;

/**
 * Despues de borrar la FILA de una o varias lecciones (o del curso entero, sin `lessonIds`): barre
 * sus carpetas y despues las rutas retiradas pendientes. Orden de ADR-019 (10): primero la fila,
 * despues los objetos. Nunca lanza: un fallo de Storage deja huerfanos registrados, no rompe el borrado.
 */
export async function cleanupDeletedLessonFiles(courseId: string, lessonIds?: string[]): Promise<void> {
  try {
    if (lessonIds === undefined) await removeLessonFilesUnder(courseId);
    else for (const lessonId of lessonIds) await removeLessonFilesUnder(courseId, lessonId);
    await sweepRetiredLessonFiles(CLEANUP_SWEEP_LIMIT);
  } catch (err) {
    log.error("lesson_files_cleanup_failed", { course_id: courseId, err });
  }
}

/**
 * Despues de borrar la FILA de un bloque: su objeto (si tenia) y las retiradas pendientes, acotado.
 * Nunca lanza. La ruta salio del bloque recien borrado, asi que ya esta retirada: borrarla es seguro.
 */
export async function cleanupDeletedBlockFile(path: string | null): Promise<void> {
  try {
    if (path) await removeLessonFiles([path]);
    await sweepRetiredLessonFiles(CLEANUP_SWEEP_LIMIT);
  } catch (err) {
    log.error("lesson_files_cleanup_failed", { err });
  }
}

/**
 * Destino del 302 de la ruta del panel `.../lecciones/[lessonId]/archivo/[blockId]` (T-121): la dueña
 * ve su imagen o abre su PDF aunque la leccion este en borrador. El llamador ya paso `requireTeacher`
 * y `assertOwnsCourse(courseId)`. null = denegar, sin distinguir el motivo.
 */
export async function getOwnerLessonFileRedirect(courseId: string, lessonId: string, blockId: string): Promise<string | null> {
  if (!isUuid(courseId) || !isUuid(lessonId) || !isUuid(blockId)) return null;
  const block = await getFileBlock(courseId, blockId);
  if (!block || block.lesson_id !== lessonId || (block.type !== "pdf" && block.type !== "image")) return null;
  if (!isLessonFilePath(block.file_path, courseId, lessonId)) return null;
  const signed = await bucket().createSignedUrl(block.file_path!, READ_URL_TTL_SECONDS);
  if (signed.error || !signed.data) throw new Error("No se pudo firmar el archivo");
  return signed.data.signedUrl;
}

/**
 * Destino del 302 de `GET /leccion/[id]/archivo/[blockId]`, o null = denegar (el handler no
 * distingue el motivo). Mismo orden que `getLessonResourceRedirect`: el acceso se resuelve con la
 * sesion y recien despues se lee `file_path` con service_role.
 *
 * Ademas de `getLessonAccess`, la regla de lectura de bloques (`can_read_lesson_blocks`, ADR-018,
 * con la sesion): el archivo se entrega exactamente a quien puede leer la fila del bloque. Esa
 * regla no existe para `anon`, asi que una preview sin sesion no abre PDF.
 */
export async function getLessonFileRedirect(lessonId: string, blockId: string, download: boolean): Promise<string | null> {
  const access = await getLessonAccess(lessonId);
  if (!access?.hasAccess || !access.userId) return null;

  const session = await createClient();
  const { data: canRead, error: ruleError } = await session.rpc("can_read_lesson_blocks", {
    p_course_id: access.courseId,
    p_lesson_id: access.lessonId,
  });
  if (ruleError) throw new Error(`No se pudo verificar la lectura del bloque (${ruleError.code ?? "sin código"})`);
  if (canRead !== true) return null;

  const service = createServiceRoleClient();
  const { data: block, error } = await service
    .from("lesson_blocks")
    .select("lesson_id, type, file_path, file_name")
    .eq("id", blockId)
    .maybeSingle();
  if (error) throw new Error(`No se pudo leer el bloque (${error.code ?? "sin código"})`);
  if (!block || block.lesson_id !== access.lessonId || block.type !== "pdf") return null;
  if (!isLessonFilePath(block.file_path, access.courseId, access.lessonId)) return null;

  if (download) {
    const { data: course, error: courseError } = await service
      .from("courses")
      .select("pdf_download_enabled")
      .eq("id", access.courseId)
      .maybeSingle();
    if (courseError) throw new Error(`No se pudo leer el curso (${courseError.code ?? "sin código"})`);
    if (course?.pdf_download_enabled !== true) return null;
  }

  const signed = await service.storage.from(LESSON_FILES_BUCKET).createSignedUrl(block.file_path, READ_URL_TTL_SECONDS);
  if (signed.error || !signed.data) throw new Error("No se pudo firmar el archivo");
  if (!download) return signed.data.signedUrl;
  // B2 (ronda 2): storage-js 2.112.2 codifica `download` dos veces (URLSearchParams y despues
  // encodeURI sobre toda la URL), y un nombre con acentos se guardaba con `%C3%93`. Se agrega aca,
  // codificado una vez. No forma parte de la firma (el pedido de firma solo lleva `expiresIn`):
  // por eso el permiso de descarga se decide antes, en el servidor (ADR-019).
  return `${signed.data.signedUrl}&download=${encodeURIComponent(block.file_name ?? GENERIC_PDF_NAME)}`;
}

/**
 * T-122 · Destino del 302 de `GET /leccion/[id]/archivo/[blockId]` para la alumna: PDF e imagen.
 * Mismas reglas que `getLessonFileRedirect` (acceso con la sesión, regla `can_read_lesson_blocks`,
 * recién después service_role) y una más: `descargar` solo existe para pdf, en una imagen es null.
 * null = denegar sin distinguir el motivo. Reemplaza a `getLessonFileRedirect` en la ruta; esa
 * quedó sin uso y se borra al integrar T-121.
 */
export async function getLessonBlockRedirect(lessonId: string, blockId: string, download: boolean): Promise<string | null> {
  const access = await getLessonAccess(lessonId);
  if (!access?.hasAccess || !access.userId) return null;

  const session = await createClient();
  const { data: canRead, error: ruleError } = await session.rpc("can_read_lesson_blocks", {
    p_course_id: access.courseId,
    p_lesson_id: access.lessonId,
  });
  if (ruleError) throw new Error(`No se pudo verificar la lectura del bloque (${ruleError.code ?? "sin código"})`);
  if (canRead !== true) return null;

  const service = createServiceRoleClient();
  const { data: block, error } = await service
    .from("lesson_blocks")
    .select("lesson_id, type, file_path, file_name")
    .eq("id", blockId)
    .maybeSingle();
  if (error) throw new Error(`No se pudo leer el bloque (${error.code ?? "sin código"})`);
  if (!block || block.lesson_id !== access.lessonId || (block.type !== "pdf" && block.type !== "image")) return null;
  if (block.type === "image" && download) return null;
  if (!isLessonFilePath(block.file_path, access.courseId, access.lessonId)) return null;

  if (download) {
    const { data: course, error: courseError } = await service
      .from("courses")
      .select("pdf_download_enabled")
      .eq("id", access.courseId)
      .maybeSingle();
    if (courseError) throw new Error(`No se pudo leer el curso (${courseError.code ?? "sin código"})`);
    if (course?.pdf_download_enabled !== true) return null;
  }

  const signed = await service.storage.from(LESSON_FILES_BUCKET).createSignedUrl(block.file_path, READ_URL_TTL_SECONDS);
  if (signed.error || !signed.data) throw new Error("No se pudo firmar el archivo");
  if (!download) return signed.data.signedUrl;
  // Mismo parche que B2 de getLessonFileRedirect: storage-js codifica `download` dos veces.
  return `${signed.data.signedUrl}&download=${encodeURIComponent(block.file_name ?? GENERIC_PDF_NAME)}`;
}
