import "server-only";
import { createClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/supabase/service";
import { toReaderBlocks, type ReaderBlock, type ReaderBlockRow } from "@/lib/lesson-blocks/reader";
import type { LessonAccess } from "@/lib/server/lesson-player";

// Bloques de una lección para la alumna (T-122, ADR-018/019). Nunca se lee `file_path`.

// Anónimo: la policy de `lesson_blocks` no existe para `anon` (0083), así que la preview sin sesión
// la resuelve el servidor. Después de verificar acceso, solo texto y marca de video.
const COLUMNS = "id, position, type, body, alt, caption, file_name, size_bytes, updated_at";
const ANON_TYPES = ["text", "video"];

export async function getReaderBlocks(
  access: Pick<LessonAccess, "lessonId" | "courseId" | "userId">,
  hasVideo: boolean,
): Promise<{ blocks: ReaderBlock[]; lockedBlocks: number }> {
  const session = await createClient();

  const { data: course, error: courseError } = await session
    .from("courses")
    .select("pdf_download_enabled")
    .eq("id", access.courseId)
    .maybeSingle();
  if (courseError) throw new Error(`No se pudo leer el curso (${courseError.code ?? "sin código"})`);

  let rows: ReaderBlockRow[];
  if (access.userId) {
    const { data, error } = await session
      .from("lesson_blocks")
      .select(COLUMNS)
      .eq("lesson_id", access.lessonId)
      .order("position");
    if (error) throw new Error(`No se pudieron leer los bloques (${error.code ?? "sin código"})`);
    rows = (data ?? []) as ReaderBlockRow[];
  } else {
    const { data, error } = await createServiceRoleClient()
      .from("lesson_blocks")
      .select(COLUMNS)
      .eq("lesson_id", access.lessonId)
      .in("type", ANON_TYPES)
      .order("position");
    if (error) throw new Error(`No se pudieron leer los bloques (${error.code ?? "sin código"})`);
    rows = (data ?? []) as ReaderBlockRow[];
  }

  return toReaderBlocks(rows, {
    lessonId: access.lessonId,
    hasVideo,
    signedIn: access.userId !== null,
    downloadEnabled: course?.pdf_download_enabled === true,
  });
}
