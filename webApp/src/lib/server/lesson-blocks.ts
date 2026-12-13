import "server-only";
import { createClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/supabase/service";
import { actionError } from "@/lib/server/action-error";
import type { BlockType } from "@/lib/validation/lesson-blocks";

// Bloques de lección del panel docente (T-121, ADR-018). Leer, crear, editar y mover van con la
// sesión: la RLS de `lesson_blocks` exige dueña con rol docente. service_role solo para
// `lessons.video_id` (localizador) y, en `lesson-files.ts`, para `file_path`.

/** Lo que el editor recibe de un bloque. Nunca `file_path`: la sesión no puede leerlo y no hace falta. */
export interface TeacherBlockView {
  id: string;
  position: number;
  type: BlockType;
  body: string | null;
  alt: string | null;
  caption: string | null;
  fileName: string | null;
  sizeBytes: number | null;
  /** `size_bytes` va siempre junto a `file_path` (CHECK de forma de 0083). */
  hasFile: boolean;
  /** `updated_at`: cambia al reemplazar el archivo, así la vista previa no se queda con la imagen vieja. */
  version: string;
}

interface BlockRow {
  id: string;
  position: number;
  type: BlockType;
  body: string | null;
  alt: string | null;
  caption: string | null;
  file_name: string | null;
  size_bytes: number | null;
  updated_at: string;
}

export async function listTeacherLessonBlocks(courseId: string, lessonId: string): Promise<TeacherBlockView[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("lesson_blocks")
    .select("id, position, type, body, alt, caption, file_name, size_bytes, updated_at")
    .eq("lesson_id", lessonId)
    .eq("course_id", courseId)
    .order("position");
  if (error) throw new Error(`No se pudieron leer los bloques (${error.code ?? "sin código"})`);
  return ((data ?? []) as BlockRow[]).map((r) => ({
    id: r.id,
    position: r.position,
    type: r.type,
    body: r.body,
    alt: r.alt,
    caption: r.caption,
    fileName: r.file_name,
    sizeBytes: r.size_bytes,
    hasFile: r.size_bytes !== null,
    version: r.updated_at,
  }));
}

export interface DbError {
  code?: string;
  message: string;
}

type SessionClient = Awaited<ReturnType<typeof createClient>>;

const POSITION_TAKEN = "lesson_blocks_position_key";
const INSERT_ATTEMPTS = 3;

/** Inserta al final (máximo + 1). Si otra pestaña tomó la posición en el medio, relee y reintenta. */
export async function insertBlockAtEnd(
  supabase: SessionClient,
  args: { courseId: string; lessonId: string; type: BlockType },
): Promise<{ error: DbError | null }> {
  let last: DbError | null = null;
  for (let i = 0; i < INSERT_ATTEMPTS; i++) {
    const { data, error } = await supabase
      .from("lesson_blocks")
      .select("position")
      .eq("lesson_id", args.lessonId)
      .order("position", { ascending: false })
      .limit(1);
    if (error) return { error };
    const position = ((data as { position: number }[] | null)?.[0]?.position ?? 0) + 1;
    const { error: insertError } = await supabase
      .from("lesson_blocks")
      .insert({ course_id: args.courseId, lesson_id: args.lessonId, position, type: args.type });
    if (!insertError) return { error: null };
    if (insertError.code !== "23505" || !insertError.message.includes(POSITION_TAKEN)) return { error: insertError };
    last = insertError;
  }
  return { error: last };
}

/** El video de una lección tiene su bloque en la pila (uno como máximo). Null si quedó o ya estaba. */
export async function ensureVideoBlock(supabase: SessionClient, courseId: string, lessonId: string): Promise<DbError | null> {
  const { data, error } = await supabase
    .from("lesson_blocks")
    .select("id")
    .eq("lesson_id", lessonId)
    .eq("type", "video")
    .limit(1);
  if (error) return error;
  if ((data ?? []).length > 0) return null;
  const { error: insertError } = await insertBlockAtEnd(supabase, { courseId, lessonId, type: "video" });
  if (insertError?.message.includes(ONE_VIDEO)) return null;
  return insertError;
}

/**
 * Quita el video de la lección: `video_id` y `duration_seconds` son de servidor (`lessons_guard`).
 * El llamador ya verificó la titularidad. En una lección publicada sin lectura la base lo rechaza
 * (23514, `lessons_published_needs_content`) y no cambia nada.
 */
export async function detachLessonVideo(courseId: string, lessonId: string): Promise<DbError | null> {
  const { error } = await createServiceRoleClient()
    .from("lessons")
    .update({ video_id: null, duration_seconds: 0 })
    .eq("id", lessonId)
    .eq("course_id", courseId);
  return error ?? null;
}

export const LESSON_EMPTY_MESSAGE = "Una lección publicada no puede quedar vacía";
const ONE_VIDEO = "lesson_blocks_one_video";

/**
 * Traduce lo que la docente puede arreglar. El texto del motor no sale nunca (D-120): se reconoce
 * por el nombre de la regla y el resto va por `actionError`.
 */
export function blockWriteError(error: DbError, fallback: string): string {
  const msg = error.message ?? "";
  if (msg.includes("lessons_published_needs_content")) return LESSON_EMPTY_MESSAGE;
  if (msg.includes("como maximo 40 bloques")) return "Una lección admite hasta 40 bloques.";
  if (msg.includes(ONE_VIDEO)) return "La lección ya tiene un video.";
  if (msg.includes("lesson_blocks_image_shape")) return "Una imagen cargada necesita su descripción.";
  if (error.code === "23514" && msg.includes("_no_locator")) return "El texto no puede contener links.";
  if (error.code === "42501" && msg.includes("localizador de contenido pago")) {
    return "El texto contiene el identificador de un video o de un archivo de una lección. Ese dato es de contenido pago y no puede aparecer en un campo que se lee sin inscripción.";
  }
  return actionError(error, fallback);
}
