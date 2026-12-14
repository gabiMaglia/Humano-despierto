"use server";

// Subida de archivos de bloque en tres pasos (T-120, ADR-019, diseño §8). Un PDF de hasta 25 MiB no
// entra en una Server Action (`bodySizeLimit` de 4 MB): el navegador lo sube directo a Storage con
// una URL firmada para una ruta que eligio el servidor, y el archivo recien cuenta cuando
// `finalizeBlockUploadAction` lo verifica y lo escribe en el bloque.
// Las llama el editor (T-121, `useBlockUpload`) con un objeto, no con un <form>: devuelven el error, no lanzan.

import { requireTeacher, assertOwnsCourse } from "@/lib/server/teacher";
import {
  attachBlockFile,
  createLessonUploadUrl,
  getFileBlock,
  inspectLessonFile,
  removeLessonFiles,
  type FileInspection,
} from "@/lib/server/lesson-files";
import {
  buildLessonFilePath,
  kindForUpload,
  maxBytesFor,
  newFileId,
  parseFileId,
  sanitizePdfFileName,
  type LessonFileKind,
} from "@/lib/validation/lesson-files";
import { objectNameFor } from "@/lib/server/lesson-file-names";
import { z } from "@/lib/validation/zod";
import { withRateLimit } from "@/lib/server/rate-limit";
import { rateLimitMessage, type RateLimitDenied } from "@/lib/rate-limit/core";
import { actionError } from "@/lib/server/action-error";

export type RequestBlockUploadResult = { ok: true; uploadUrl: string; fileId: string } | { ok: false; error: string };
export type FinalizeBlockUploadResult =
  | { ok: true; fileName: string | null; sizeBytes: number }
  | { ok: false; error: string };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const requestSchema = z.object({
  courseId: z.string().regex(UUID_RE),
  blockId: z.string().regex(UUID_RE),
  contentType: z.string().max(100),
  sizeBytes: z.number().int().positive(),
});

const finalizeSchema = z.object({
  courseId: z.string().regex(UUID_RE),
  blockId: z.string().regex(UUID_RE),
  fileId: z.string().max(60),
  // M1: el nombre nunca hace fallar la confirmacion; lo que no sea texto lo resuelve el saneo.
  fileName: z.unknown().optional(),
});

const ERR = {
  invalid: "Datos inválidos.",
  noBlock: "No se encontró el bloque.",
  type: "Ese tipo de archivo no se puede subir a este bloque.",
  alt: "Escribí la descripción de la imagen antes de subirla.",
  missing: "No encontramos el archivo subido. Probá subirlo de nuevo.",
  empty: "El archivo está vacío.",
  taken: "Ese archivo ya está en otro bloque.",
  conflict: "El bloque cambió mientras subías el archivo. Probá de nuevo.",
  // 55000 (0084): la ruta ya se uso y se retiro; un pedido nuevo de subida da otra.
  retired: "Ese archivo ya no se puede usar en este bloque. Volvé a subirlo.",
} as const;

const fail = (error: string) => ({ ok: false as const, error });
const limited = (denied: RateLimitDenied) => fail(rateLimitMessage(denied.retryAfter));

function tooBigMessage(kind: LessonFileKind): string {
  const mb = maxBytesFor(kind) / (1024 * 1024);
  return kind === "pdf" ? `El PDF pesa más de ${mb} MB.` : `La imagen pesa más de ${mb} MB.`;
}

function rejectionMessage(reason: Exclude<FileInspection, { ok: true }>["reason"], kind: LessonFileKind): string {
  if (reason === "missing") return ERR.missing;
  if (reason === "empty") return ERR.empty;
  if (reason === "too_big") return tooBigMessage(kind);
  return kind === "pdf" ? "El archivo no es un PDF válido." : "La imagen tiene que ser JPG, PNG o WEBP, del tipo que elegiste.";
}

const needsAlt = (block: { type: string; alt: string | null }) => block.type === "image" && !block.alt?.trim();

/** Paso 1: valida lo declarado, elige la ruta y devuelve una URL de subida firmada para ella. */
export const requestBlockUploadAction = withRateLimit(
  "requestBlockUploadAction",
  async function requestBlockUploadAction(input: {
    courseId: string;
    blockId: string;
    contentType: string;
    sizeBytes: number;
  }): Promise<RequestBlockUploadResult> {
    const parsed = requestSchema.safeParse(input);
    if (!parsed.success) return fail(ERR.invalid);
    const { courseId, blockId, contentType, sizeBytes } = parsed.data;

    try {
      const teacher = await requireTeacher();
      await assertOwnsCourse(courseId, teacher.id);
      const block = await getFileBlock(courseId, blockId);
      if (!block) return fail(ERR.noBlock);

      const kind = kindForUpload(block.type, contentType);
      if (!kind) return fail(ERR.type);
      if (sizeBytes > maxBytesFor(kind)) return fail(tooBigMessage(kind));
      if (needsAlt(block)) return fail(ERR.alt);

      const fileId = newFileId(kind);
      const object = objectNameFor(block.id, parseFileId(fileId)!.uuid, kind);
      const uploadUrl = await createLessonUploadUrl(buildLessonFilePath(block.course_id, block.lesson_id, object));
      return { ok: true, uploadUrl, fileId };
    } catch (err) {
      return fail(actionError(err, "No se pudo preparar la subida."));
    }
  },
  limited,
);

/**
 * Paso 3: lee lo que quedo en Storage (tamaño y firma reales), y recien entonces escribe
 * `file_path`, `file_name` y `size_bytes`. La respuesta no lleva la ruta ni ninguna URL.
 *
 * B1 (ronda 2). Un rechazo solo borra el objeto cuando la verificacion lo juzgo por su contenido
 * (firma, MIME o tamaño guardados). Ese juicio depende solo de bytes y metadatos que no cambian
 * (sin upsert un objeto no se reescribe) y adjuntar exige pasarlo, asi que ninguna confirmacion pudo
 * haberlo adjuntado: borrar es seguro sin consultar la base. Cualquier otro rechazo (tipo, alt,
 * carrera, red o base) deja el objeto; si quedo huerfano lo recoge el barrido de la carpeta.
 */
export const finalizeBlockUploadAction = withRateLimit(
  "finalizeBlockUploadAction",
  async function finalizeBlockUploadAction(input: {
    courseId: string;
    blockId: string;
    fileId: string;
    fileName?: unknown;
  }): Promise<FinalizeBlockUploadResult> {
    const parsed = finalizeSchema.safeParse(input);
    if (!parsed.success) return fail(ERR.invalid);
    const { courseId, blockId, fileId, fileName } = parsed.data;
    const file = parseFileId(fileId);
    if (!file) return fail(ERR.invalid);

    try {
      const teacher = await requireTeacher();
      await assertOwnsCourse(courseId, teacher.id);
      const block = await getFileBlock(courseId, blockId);
      if (!block) return fail(ERR.noBlock);
      // Rechazos baratos primero, sin mirar ni tocar el objeto.
      if ((block.type === "pdf") !== (file.kind === "pdf") || (block.type !== "pdf" && block.type !== "image")) {
        return fail(ERR.type);
      }
      if (needsAlt(block)) return fail(ERR.alt);

      // El objeto es el de ESTE bloque: el nombre sale del bloque y del fileId (objectNameFor).
      const target = buildLessonFilePath(block.course_id, block.lesson_id, objectNameFor(block.id, file.uuid, file.kind));
      // La misma confirmacion dos veces: el archivo ya es el del bloque. Nada que verificar ni borrar.
      // Seguro porque un objeto adjunto no cambia: sin upsert el token no lo pisa (b1 lf10b/lf10d) y
      // solo se borran rutas retiradas, que la base no deja volver a adjuntar (0084, ronda 3).
      if (block.file_path === target) {
        return { ok: true, fileName: block.file_name, sizeBytes: block.size_bytes ?? 0 };
      }

      const inspection = await inspectLessonFile(target, file.kind);
      if (!inspection.ok) {
        if (inspection.reason !== "missing") await removeLessonFiles([target]);
        return fail(rejectionMessage(inspection.reason, file.kind));
      }

      const attached = await attachBlockFile({
        blockId: block.id,
        courseId: block.course_id,
        previousPath: block.file_path,
        path: target,
        fileName: file.kind === "pdf" ? sanitizePdfFileName(fileName) : null,
        sizeBytes: inspection.size,
      });
      if (!attached.ok) return fail(ERR[attached.reason]);
      return { ok: true, fileName: attached.fileName, sizeBytes: attached.sizeBytes };
    } catch (err) {
      return fail(actionError(err, "No se pudo guardar el archivo."));
    }
  },
  limited,
);
