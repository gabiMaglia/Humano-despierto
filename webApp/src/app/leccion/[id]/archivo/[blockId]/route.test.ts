import { beforeEach, describe, expect, it, vi } from "vitest";

const { getLessonBlockRedirect } = vi.hoisted(() => ({ getLessonBlockRedirect: vi.fn() }));
vi.mock("@/lib/server/lesson-files", () => ({ getLessonBlockRedirect }));
const { subject } = vi.hoisted(() => ({ subject: vi.fn() }));
vi.mock("@/lib/server/rate-limit-subject", () => ({ currentRateLimitSubject: subject }));

import { GET } from "./route";
import { RATE_LIMITS } from "@/lib/rate-limit/limits";
import { __resetRateLimiterForTests } from "@/lib/server/rate-limit";

const LESSON = "11111111-1111-4111-8111-111111111111";
const BLOCK = "c1000000-0000-4000-8000-00000000000a";
const SIGNED = "https://abc.supabase.co/storage/v1/object/sign/lesson-files/lessons/x/y/z.pdf?token=t";

function call(id: string, blockId: string, query = ""): Promise<Response> {
  const req = new Request(`http://localhost:3000/leccion/${id}/archivo/${blockId}${query}`);
  return GET(req as never, { params: Promise.resolve({ id, blockId }) });
}

async function snapshot(res: Response) {
  return {
    status: res.status,
    body: await res.text(),
    cacheControl: res.headers.get("cache-control"),
    robots: res.headers.get("x-robots-tag"),
    location: res.headers.get("location"),
  };
}

const DENIED = { status: 403, body: "", cacheControl: "private, no-store", robots: "noindex, nofollow", location: null };

describe("GET /leccion/[id]/archivo/[blockId]", () => {
  beforeEach(() => {
    getLessonBlockRedirect.mockReset();
    __resetRateLimiterForTests();
    subject.mockResolvedValue({ kind: "user", id: "u-1" });
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("sin parametros: 302 a la URL firmada para abrir, privado y sin cache", async () => {
    getLessonBlockRedirect.mockResolvedValue(SIGNED);
    expect(await snapshot(await call(LESSON, BLOCK))).toEqual({
      status: 302, body: "", cacheControl: "private, no-store", robots: "noindex, nofollow", location: SIGNED,
    });
    expect(getLessonBlockRedirect).toHaveBeenCalledWith(LESSON, BLOCK, false);
  });

  it("?descargar=1: pide la descarga", async () => {
    getLessonBlockRedirect.mockResolvedValue(`${SIGNED}&download=Apunte.pdf`);
    const res = await call(LESSON, BLOCK, "?descargar=1");
    expect(res.status).toBe(302);
    expect(getLessonBlockRedirect).toHaveBeenCalledWith(LESSON, BLOCK, true);
  });

  it("cualquier otro valor de descargar no es descarga", async () => {
    getLessonBlockRedirect.mockResolvedValue(SIGNED);
    for (const q of ["?descargar=0", "?descargar=true", "?descargar=", "?download=1"]) {
      await call(LESSON, BLOCK, q);
      expect(getLessonBlockRedirect).toHaveBeenLastCalledWith(LESSON, BLOCK, false);
    }
  });

  it("sin destino (sin acceso, inexistente, otra leccion, no pdf, sin archivo, descarga no permitida): 403 vacio", async () => {
    getLessonBlockRedirect.mockResolvedValue(null);
    expect(await snapshot(await call(LESSON, BLOCK))).toEqual(DENIED);
    expect(await snapshot(await call(LESSON, BLOCK, "?descargar=1"))).toEqual(DENIED);
  });

  it("excepcion: el mismo 403 vacio, sin traza", async () => {
    getLessonBlockRedirect.mockRejectedValue(new Error("No se pudo leer el bloque (22P02)"));
    expect(await snapshot(await call(LESSON, BLOCK))).toEqual(DENIED);
  });

  it("ids malformados: 403 vacio sin llegar a la base", async () => {
    for (const [id, bid] of [[LESSON, "no-es-un-uuid"], ["no-es-un-uuid", BLOCK], [LESSON, `${BLOCK}' or 1=1`]]) {
      expect(await snapshot(await call(id, bid))).toEqual(DENIED);
    }
    expect(getLessonBlockRedirect).not.toHaveBeenCalled();
  });

  it("pasado el tope responde 429 con Retry-After, sin consultar el bloque", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-12T12:05:00Z"), toFake: ["Date"] });
    getLessonBlockRedirect.mockResolvedValue(SIGNED);
    for (let i = 0; i < RATE_LIMITS.lessonFileGet.max; i++) expect((await call(LESSON, BLOCK)).status).toBe(302);
    getLessonBlockRedirect.mockClear();
    const res = await call(LESSON, BLOCK);
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("300");
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("location")).toBeNull();
    expect(getLessonBlockRedirect).not.toHaveBeenCalled();
    vi.useRealTimers();
  });
});
