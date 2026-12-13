import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  getOwnerLessonFileRedirect: vi.fn(),
  requireTeacher: vi.fn(),
  assertOwnsCourse: vi.fn(),
  subject: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/server/lesson-files", () => ({ getOwnerLessonFileRedirect: h.getOwnerLessonFileRedirect }));
vi.mock("@/lib/server/teacher", () => ({ requireTeacher: h.requireTeacher, assertOwnsCourse: h.assertOwnsCourse }));
vi.mock("@/lib/server/rate-limit-subject", () => ({ currentRateLimitSubject: h.subject }));

import { GET } from "./route";
import { __resetRateLimiterForTests } from "@/lib/server/rate-limit";
import { UserFacingError } from "@/lib/server/action-error";

const COURSE = "40000000-0000-4000-8000-00000000000a";
const LESSON = "60000000-0000-4000-8000-00000000000a";
const BLOCK = "c1000000-0000-4000-8000-00000000000a";
const TEACHER = { id: "20000000-0000-4000-8000-00000000000a", role: "teacher" };
const SIGNED = "https://abc.supabase.co/storage/v1/object/sign/lesson-files/lessons/x/y/z.pdf?token=t";

function call(courseId = COURSE, lessonId = LESSON, blockId = BLOCK): Promise<Response> {
  const req = new Request(`http://localhost:3000/panel/docente/cursos/${courseId}/lecciones/${lessonId}/archivo/${blockId}`);
  return GET(req as never, { params: Promise.resolve({ courseId, lessonId, blockId }) });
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

describe("GET /panel/docente/cursos/[courseId]/lecciones/[lessonId]/archivo/[blockId]", () => {
  beforeEach(() => {
    for (const fn of Object.values(h)) fn.mockReset();
    __resetRateLimiterForTests();
    h.subject.mockResolvedValue({ kind: "user", id: "u-1" });
    h.requireTeacher.mockResolvedValue(TEACHER);
    h.assertOwnsCourse.mockResolvedValue(undefined);
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  it("dueña: 302 a la URL firmada, privado y sin caché, aunque la lección sea borrador", async () => {
    h.getOwnerLessonFileRedirect.mockResolvedValue(SIGNED);
    expect(await snapshot(await call())).toEqual({ ...DENIED, status: 302, location: SIGNED });
    expect(h.assertOwnsCourse).toHaveBeenCalledWith(COURSE, TEACHER.id);
    expect(h.getOwnerLessonFileRedirect).toHaveBeenCalledWith(COURSE, LESSON, BLOCK);
  });

  it("sin rol docente (alumna, admin, degradada): el mismo 403 vacío", async () => {
    h.requireTeacher.mockRejectedValue(new UserFacingError("No autorizado: se requiere rol docente."));
    expect(await snapshot(await call())).toEqual(DENIED);
    expect(h.getOwnerLessonFileRedirect).not.toHaveBeenCalled();
  });

  it("docente que no es dueña: el mismo 403 vacío, sin leer el bloque", async () => {
    h.assertOwnsCourse.mockRejectedValue(new UserFacingError("No autorizado: ese curso no te pertenece."));
    expect(await snapshot(await call())).toEqual(DENIED);
    expect(h.getOwnerLessonFileRedirect).not.toHaveBeenCalled();
  });

  it("bloque inexistente, de otra lección, sin archivo o que no es archivo: el mismo 403", async () => {
    h.getOwnerLessonFileRedirect.mockResolvedValue(null);
    expect(await snapshot(await call())).toEqual(DENIED);
  });

  it("error interno: el mismo 403, nunca 500", async () => {
    h.getOwnerLessonFileRedirect.mockRejectedValue(new Error("XX000"));
    expect(await snapshot(await call())).toEqual(DENIED);
  });

  it("ids que no son uuid: el mismo 403 sin tocar la sesión", async () => {
    for (const args of [["x", LESSON, BLOCK], [COURSE, "../a", BLOCK], [COURSE, LESSON, "b"]] as const) {
      expect(await snapshot(await call(...args))).toEqual(DENIED);
    }
    expect(h.requireTeacher).not.toHaveBeenCalled();
  });

  it("pasado el tope responde 429 con Retry-After, sin consultar nada", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-12T12:05:00Z"), toFake: ["Date"] });
    h.getOwnerLessonFileRedirect.mockResolvedValue(SIGNED);
    for (let i = 0; i < 120; i++) expect((await call()).status).toBe(302);
    h.getOwnerLessonFileRedirect.mockClear();
    const res = await call();
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBeTruthy();
    expect(res.headers.get("location")).toBeNull();
    expect(h.getOwnerLessonFileRedirect).not.toHaveBeenCalled();
    vi.useRealTimers();
  });
});
