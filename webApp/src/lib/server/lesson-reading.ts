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
  let lockedForVisitor = 0;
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

    // Las filas image/pdf no se leen para el visitante, así que el aviso «piden sesión» sale de un
    // conteo: ni ids, ni `file_name`, ni `file_path` salen del servidor.
    const locked = await createServiceRoleClient()
      .from("lesson_blocks")
      .select("id", { count: "exact", head: true })
      .eq("lesson_id", access.lessonId)
      .in("type", ["image", "pdf"])
      .not("size_bytes", "is", null);
    if (locked.error) throw new Error(`No se pudieron contar los bloques (${locked.error.code ?? "sin código"})`);
    lockedForVisitor = locked.count ?? 0;
  }

  const read = toReaderBlocks(rows, {
    lessonId: access.lessonId,
    hasVideo,
    signedIn: access.userId !== null,
    downloadEnabled: course?.pdf_download_enabled === true,
  });
  return { blocks: read.blocks, lockedBlocks: access.userId ? read.lockedBlocks : lockedForVisitor };
}
