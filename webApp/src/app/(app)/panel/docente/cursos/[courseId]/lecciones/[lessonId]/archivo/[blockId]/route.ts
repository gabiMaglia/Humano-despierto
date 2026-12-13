import type { NextRequest } from "next/server";
import { getOwnerLessonFileRedirect } from "@/lib/server/lesson-files";
import { requireTeacher, assertOwnsCourse } from "@/lib/server/teacher";
import { log } from "@/lib/server/log";
import { withRateLimit } from "@/lib/server/rate-limit";
import type { RateLimitDenied } from "@/lib/rate-limit/core";

// Imagen o PDF de un bloque, para la DUEÑA desde el editor (T-121, decisión 1 del plan): la ruta del
// alumno no abre lecciones en borrador. Mismo contrato que /leccion/[id]/archivo/[blockId]: el HTML
// del editor solo lleva esta ruta y la URL de Storage existe 60 s, solo en el 302.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Un 302 cacheado por un proxy compartido le serviría la URL firmada a la siguiente persona.
const HEADERS = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" };

// Sin sesión, sin rol docente, curso ajeno, bloque de otra lección o sin archivo: la misma respuesta.
function denied(): Response {
  return new Response(null, { status: 403, headers: HEADERS });
}

function tooManyRequests(rejected: RateLimitDenied): Response {
  return new Response(null, { status: 429, headers: { ...HEADERS, "Retry-After": String(rejected.retryAfter) } });
}

export const GET = withRateLimit(
  "teacherLessonFileGet",
  async function GET(
    _request: NextRequest,
    { params }: { params: Promise<{ courseId: string; lessonId: string; blockId: string }> },
  ): Promise<Response> {
    const { courseId, lessonId, blockId } = await params;
    if (!UUID.test(courseId) || !UUID.test(lessonId) || !UUID.test(blockId)) return denied();

    let target: string | null;
    try {
      const teacher = await requireTeacher();
      await assertOwnsCourse(courseId, teacher.id);
      target = await getOwnerLessonFileRedirect(courseId, lessonId, blockId);
    } catch (err) {
      log.warn("teacher_lesson_file_denied", { block_id: blockId, err });
      return denied();
    }
    if (!target) return denied();

    return new Response(null, { status: 302, headers: { ...HEADERS, Location: target } });
  },
  tooManyRequests,
);
