import type { NextRequest } from "next/server";
import { getLessonBlockRedirect } from "@/lib/server/lesson-files";
import { log } from "@/lib/server/log";
import { withRateLimit } from "@/lib/server/rate-limit";
import type { RateLimitDenied } from "@/lib/rate-limit/core";

// PDF o imagen de un bloque (T-120/T-122, ADR-019). Calcado de /leccion/[id]/recurso/[resourceId]: el HTML de la
// leccion solo lleva esta ruta; la URL de Storage existe 60 s y solo en el 302.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Un 302 cacheado por un proxy compartido le serviria la URL firmada a la siguiente persona.
const HEADERS = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" };

// Una sola forma de decir que no: malformado, sin acceso, inexistente, de otra leccion, que no es
// pdf, sin archivo o descarga no permitida (o descarga de una imagen) responden identico.
function denied(): Response {
  return new Response(null, { status: 403, headers: HEADERS });
}

function tooManyRequests(rejected: RateLimitDenied): Response {
  return new Response(null, { status: 429, headers: { ...HEADERS, "Retry-After": String(rejected.retryAfter) } });
}

export const GET = withRateLimit(
  "lessonFileGet",
  async function GET(
    request: NextRequest,
    { params }: { params: Promise<{ id: string; blockId: string }> },
  ): Promise<Response> {
    const { id, blockId } = await params;
    if (!UUID.test(id) || !UUID.test(blockId)) return denied();
    const download = new URL(request.url).searchParams.get("descargar") === "1";

    let target: string | null;
    try {
      target = await getLessonBlockRedirect(id, blockId, download);
    } catch (err) {
      log.error("lesson_file_unresolved", { block_id: blockId, err });
      return denied();
    }
    if (!target) return denied();

    return new Response(null, { status: 302, headers: { ...HEADERS, Location: target } });
  },
  tooManyRequests,
);
