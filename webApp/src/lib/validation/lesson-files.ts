// Archivos de los bloques image y pdf (T-120, ADR-019). Sin `server-only`: el editor de la pieza 3
// reusa los topes y el `accept` para avisar antes de subir. Quien decide es el servidor, por los
// bytes que quedaron en Storage, nunca por el tipo o el nombre que declara el navegador.
import { detectImageKind, IMAGE_ACCEPT, IMAGE_MIME, type ImageKind } from "@/lib/validation/image";
import { hasLocator } from "@/lib/validation/locator.mjs";

export const LESSON_FILES_BUCKET = "lesson-files";

export const MAX_LESSON_PDF_BYTES = 25 * 1024 * 1024;
export const MAX_LESSON_IMAGE_BYTES = 5 * 1024 * 1024;

export type LessonFileKind = "pdf" | ImageKind;
export type FileBlockType = "pdf" | "image";

export const LESSON_FILE_MIME: Record<LessonFileKind, string> = { pdf: "application/pdf", ...IMAGE_MIME };
export const LESSON_FILE_ACCEPT: Record<FileBlockType, string> = { pdf: LESSON_FILE_MIME.pdf, image: IMAGE_ACCEPT };

export const GENERIC_PDF_NAME = "documento.pdf";

export function maxBytesFor(kind: LessonFileKind): number {
  return kind === "pdf" ? MAX_LESSON_PDF_BYTES : MAX_LESSON_IMAGE_BYTES;
}

/** Tipo de archivo que corresponde a lo declarado, o null si no es admitido para ese bloque. */
export function kindForUpload(blockType: string, contentType: string): LessonFileKind | null {
  if (blockType === "pdf") return contentType === LESSON_FILE_MIME.pdf ? "pdf" : null;
  if (blockType !== "image") return null;
  const match = (Object.entries(IMAGE_MIME) as [ImageKind, string][]).find(([, mime]) => mime === contentType);
  return match ? match[0] : null;
}

const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46, 0x2d]; // "%PDF-"

/** `%PDF-` en el byte 0, a proposito estricto: el diseño pide esa firma y no buscarla mas adelante. */
export function detectLessonFileKind(bytes: Uint8Array): LessonFileKind | null {
  if (bytes.length >= PDF_MAGIC.length && PDF_MAGIC.every((b, i) => bytes[i] === b)) return "pdf";
  return detectImageKind(bytes);
}

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const FILE_ID_RE = new RegExp(`^(${UUID})\\.(pdf|jpg|png|webp)$`);
const LESSON_FILE_PATH_RE = new RegExp(`^lessons/(${UUID})/(${UUID})/${UUID}\\.(pdf|jpg|png|webp)$`);

/** Nombre del objeto dentro de la carpeta de la leccion. Lo elige el servidor. */
export function newFileId(kind: LessonFileKind, uuid: string = crypto.randomUUID()): string {
  return `${uuid}.${kind}`;
}

export function parseFileId(fileId: string): { uuid: string; kind: LessonFileKind } | null {
  const m = FILE_ID_RE.exec(fileId);
  return m ? { uuid: m[1], kind: m[2] as LessonFileKind } : null;
}

/** Espejo de `lesson_blocks_file_path_shape` (0084). */
export function buildLessonFilePath(courseId: string, lessonId: string, fileId: string): string {
  return `lessons/${courseId}/${lessonId}/${fileId}`;
}

/** true si la ruta tiene la forma de 0084 y, si se pasan, es de ese curso y esa leccion. */
export function isLessonFilePath(path: string | null | undefined, courseId?: string, lessonId?: string): boolean {
  if (!path) return false;
  const m = LESSON_FILE_PATH_RE.exec(path);
  if (!m) return false;
  return (courseId === undefined || m[1] === courseId) && (lessonId === undefined || m[2] === lessonId);
}

// Deja lugar para ".pdf" dentro de los 200 caracteres de `lesson_blocks_file_name_max`.
const MAX_STEM = 120;

/**
 * Nombre para mostrar del PDF. `file_name` lo lee la alumna y pasa por `text_has_locator` (CHECK):
 * un nombre que parezca un localizador no se "arregla", se cambia por uno generico. Nunca lanza.
 */
export function sanitizePdfFileName(raw: unknown): string {
  if (typeof raw !== "string") return GENERIC_PDF_NAME;
  const base = raw.split(/[\\/]/).pop() ?? "";
  let stem = base
    .normalize("NFC")
    // Controles, formato (cero ancho, marcas bidi que dan vuelta el texto), separadores de linea y
    // surrogates sueltos (rompen el encodeURIComponent del enlace de descarga).
    .replace(/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/gu, "")
    .replace(/\p{Zs}/gu, " ")
    .replace(/\.pdf\s*$/i, "")
    .replace(/_/g, " ")
    .replace(/ {2,}/g, " ")
    .trim();
  stem = Array.from(stem).slice(0, MAX_STEM).join("").trim();
  // Sin una letra o un numero el nombre no dice nada (solo puntos, signos o marcas combinantes).
  if (!/[\p{L}\p{N}]/u.test(stem)) return GENERIC_PDF_NAME;
  const name = `${stem}.pdf`;
  return hasLocator(name) ? GENERIC_PDF_NAME : name;
}
