// Subida de un archivo de bloque desde el navegador (T-121, ADR-019 (3)): pedir una URL firmada,
// subir directo a Storage y confirmar. Puro e inyectable: el hook lo conecta a las Server Actions.
import type { FinalizeBlockUploadResult, RequestBlockUploadResult } from "@/app/(app)/panel/docente/cursos/[courseId]/lecciones/[lessonId]/block-file-actions";
import { LESSON_FILE_MIME, MAX_LESSON_IMAGE_BYTES, MAX_LESSON_PDF_BYTES, type FileBlockType } from "@/lib/validation/lesson-files";

export type UploadStage = "preparing" | "uploading" | "verifying" | "done" | "error";

export interface UploadDeps {
  request(input: { courseId: string; blockId: string; contentType: string; sizeBytes: number }): Promise<RequestBlockUploadResult>;
  put(url: string, file: File): Promise<{ ok: boolean }>;
  finalize(input: { courseId: string; blockId: string; fileId: string; fileName: string }): Promise<FinalizeBlockUploadResult>;
}

export const UPLOAD_NETWORK_ERROR = "No se pudo subir el archivo. Revisá tu conexión y probá de nuevo.";

const IMAGE_TYPES = new Set([LESSON_FILE_MIME.jpg, LESSON_FILE_MIME.png, LESSON_FILE_MIME.webp]);
const MB = 1024 * 1024;

/** Aviso temprano con lo que declara el navegador. Quien decide es el servidor, por los bytes. */
export function precheckFile(blockType: FileBlockType, file: { type: string; size: number }): string | null {
  if (blockType === "pdf") {
    if (file.type !== LESSON_FILE_MIME.pdf) return "Elegí un archivo PDF.";
    if (file.size > MAX_LESSON_PDF_BYTES) return `El PDF pesa más de ${MAX_LESSON_PDF_BYTES / MB} MB.`;
  } else {
    if (!IMAGE_TYPES.has(file.type)) return "La imagen tiene que ser JPG, PNG o WEBP.";
    if (file.size > MAX_LESSON_IMAGE_BYTES) return `La imagen pesa más de ${MAX_LESSON_IMAGE_BYTES / MB} MB.`;
  }
  if (file.size <= 0) return "El archivo está vacío.";
  return null;
}

/** El PUT que acepta la URL firmada de Storage. Sin upsert: el mismo token no pisa un objeto ya creado. */
export async function putToSignedUrl(url: string, file: File, fetchImpl: typeof fetch = fetch): Promise<{ ok: boolean }> {
  const res = await fetchImpl(url, { method: "PUT", body: file, headers: { "content-type": file.type, "x-upsert": "false" } });
  return { ok: res.ok };
}

export async function runBlockUpload(
  args: { courseId: string; blockId: string; blockType: FileBlockType; file: File },
  deps: UploadDeps,
  onStage: (stage: UploadStage) => void,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const fail = (error: string) => {
    onStage("error");
    return { ok: false as const, error };
  };
  const early = precheckFile(args.blockType, args.file);
  if (early) return fail(early);

  try {
    onStage("preparing");
    const req = await deps.request({ courseId: args.courseId, blockId: args.blockId, contentType: args.file.type, sizeBytes: args.file.size });
    if (!req.ok) return fail(req.error);

    onStage("uploading");
    const put = await deps.put(req.uploadUrl, args.file).catch(() => ({ ok: false }));
    if (!put.ok) return fail(UPLOAD_NETWORK_ERROR);

    onStage("verifying");
    const fin = await deps.finalize({ courseId: args.courseId, blockId: args.blockId, fileId: req.fileId, fileName: args.file.name });
    if (!fin.ok) return fail(fin.error);
  } catch {
    return fail(UPLOAD_NETWORK_ERROR);
  }
  onStage("done");
  return { ok: true };
}
