import { beforeEach, describe, expect, it, vi } from "vitest";

const { rateLimitSubject } = vi.hoisted(() => ({ rateLimitSubject: vi.fn() }));
vi.mock("@/lib/server/rate-limit-subject", () => ({ currentRateLimitSubject: rateLimitSubject }));
const { createClient, getLessonAccess, ensureCertificate } = vi.hoisted(() => ({
  createClient: vi.fn(),
  getLessonAccess: vi.fn(),
  ensureCertificate: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient }));
vi.mock("@/lib/server/lesson-player", () => ({ getLessonAccess }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/server/certificates", () => ({ ensureCertificate }));
vi.mock("@/lib/server/mail/notify", () => ({ notifyCourseCompleted: vi.fn() }));
vi.mock("next/server", () => ({ after: vi.fn() }));

import { confirmLessonRead } from "./actions";
import { __resetRateLimiterForTests } from "@/lib/server/rate-limit";

const LESSON = "11111111-1111-4111-8111-111111111111";
const COURSE = "22222222-2222-4222-8222-222222222222";
const ACCESS = { lessonId: LESSON, courseId: COURSE, userId: "u1", hasAccess: true, player: { canTrackProgress: true } };
const DONE = { seconds_watched: 0, completed: true, completed_at: "t", read_confirmed_at: "t", course_id: COURSE };

type Res = { data: unknown; error: unknown };

// Cliente de sesión falso: cada tabla/operación devuelve lo que el test decida y todo se registra.
function session(opts: { user?: { id: string } | null; hasReading?: boolean | null; lessonError?: { code: string; message: string }; update?: Res[]; insert?: Res[] }) {
  const log: { table: string; op: string; payload?: Record<string, unknown> }[] = [];
  const updates = [...(opts.update ?? [{ data: DONE, error: null }])];
  const inserts = [...(opts.insert ?? [])];
  const from = vi.fn((table: string) => {
    let op = "select";
    let payload: Record<string, unknown> | undefined;
    const b: Record<string, unknown> = {
      select: () => b,
      update: (p: Record<string, unknown>) => ((op = "update"), (payload = p), b),
      insert: (p: Record<string, unknown>) => ((op = "insert"), (payload = p), b),
      eq: () => b,
      maybeSingle: async () => {
        log.push({ table, op, payload });
        if (table === "lessons" && opts.lessonError) return { data: null, error: opts.lessonError };
        if (table === "lessons") return { data: opts.hasReading === null ? null : { course_id: COURSE, has_reading: opts.hasReading ?? true }, error: null };
        if (table === "certificates") return { data: null, error: null };
        if (op === "update") return updates.shift() ?? { data: null, error: null };
        return { data: null, error: null };
      },
      single: async () => {
        log.push({ table, op, payload });
        return inserts.shift() ?? { data: DONE, error: null };
      },
    };
    return b;
  });
  createClient.mockResolvedValue({ auth: { getUser: async () => ({ data: { user: opts.user === undefined ? { id: "u1" } : opts.user } }) }, from });
  return { log, writes: () => log.filter((l) => l.table === "lesson_progress" && l.op !== "select") };
}

describe("confirmLessonRead", () => {
  beforeEach(() => {
    __resetRateLimiterForTests();
    rateLimitSubject.mockResolvedValue({ kind: "user", id: "u1" });
    createClient.mockReset();
    getLessonAccess.mockReset().mockResolvedValue(ACCESS);
    ensureCertificate.mockReset().mockResolvedValue(null);
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("actualiza la fila existente: manda read_confirmed_at (el guard lo sella) y nunca completed", async () => {
    const s = session({});
    const r = await confirmLessonRead(LESSON);
    expect(r).toMatchObject({ ok: true, completed: true, readConfirmed: true });
    const [w] = s.writes();
    expect(w.op).toBe("update");
    expect(Object.keys(w.payload!).sort()).toEqual(["last_seen_at", "read_confirmed_at"]);
    expect(w.payload).not.toHaveProperty("completed");
    expect(w.payload).not.toHaveProperty("completed_at");
  });

  it("sin fila de progreso inserta una con segundos 0 y el course_id que resolvio el servidor", async () => {
    const s = session({ update: [{ data: null, error: null }], insert: [{ data: { ...DONE, completed: false }, error: null }] });
    const r = await confirmLessonRead(LESSON);
    expect(r).toMatchObject({ ok: true, completed: false, readConfirmed: true });
    const ins = s.writes().find((w) => w.op === "insert")!;
    expect(ins.payload).toMatchObject({ user_id: "u1", course_id: COURSE, lesson_id: LESSON, seconds_watched: 0 });
    expect(ins.payload).not.toHaveProperty("completed");
  });

  it("carrera de dos pestañas (23505 en el INSERT): reintenta como UPDATE", async () => {
    const s = session({
      update: [{ data: null, error: null }, { data: DONE, error: null }],
      insert: [{ data: null, error: { code: "23505", message: "dup" } }],
    });
    expect(await confirmLessonRead(LESSON)).toMatchObject({ ok: true, completed: true });
    expect(s.writes().map((w) => w.op)).toEqual(["update", "insert", "update"]);
  });

  it("completar dispara el chequeo del certificado/mail solo si la lección quedó completa", async () => {
    session({ update: [{ data: { ...DONE, completed: false }, error: null }] });
    await confirmLessonRead(LESSON);
    expect(ensureCertificate).not.toHaveBeenCalled();
    session({});
    await confirmLessonRead(LESSON);
    expect(ensureCertificate).toHaveBeenCalledWith(COURSE);
  });

  it.each([
    ["sin sesion", { user: null }],
  ])("%s: no escribe", async (_n, o) => {
    const s = session(o);
    expect(await confirmLessonRead(LESSON)).toMatchObject({ ok: false });
    expect(s.writes()).toEqual([]);
  });

  it("lección inexistente, no publicada o sin acceso (getLessonAccess null o sin tracking): no escribe y responde igual", async () => {
    const msgs: unknown[] = [];
    for (const access of [null, { ...ACCESS, hasAccess: false }, { ...ACCESS, player: { canTrackProgress: false } }, { ...ACCESS, userId: null }]) {
      getLessonAccess.mockResolvedValue(access);
      const s = session({});
      msgs.push(await confirmLessonRead(LESSON));
      expect(s.writes()).toEqual([]);
    }
    expect(new Set(msgs.map((m) => JSON.stringify(m))).size).toBe(1);
    expect(msgs[0]).toMatchObject({ ok: false });
  });

  it("una lección sin lectura no se confirma: no escribe", async () => {
    const s = session({ hasReading: false });
    expect(await confirmLessonRead(LESSON)).toMatchObject({ ok: false });
    expect(s.writes()).toEqual([]);
  });

  it("A9 · error del motor al leer la lección: mensaje genérico y no escribe", async () => {
    const s = session({ lessonError: { code: "XX000", message: "relation lessons denied" } });
    expect(await confirmLessonRead(LESSON)).toEqual({ ok: false, error: "No se pudo confirmar la lectura." });
    expect(s.writes()).toEqual([]);
  });

  it("id que no es uuid: rechaza antes de tocar la base", async () => {
    expect(await confirmLessonRead("x'; drop")).toMatchObject({ ok: false });
    expect(createClient).not.toHaveBeenCalled();
    expect(getLessonAccess).not.toHaveBeenCalled();
  });

  it("si la base no selló la confirmación (read_confirmed_at nulo) no la da por hecha", async () => {
    session({ update: [{ data: { ...DONE, read_confirmed_at: null, completed: false }, error: null }] });
    expect(await confirmLessonRead(LESSON)).toMatchObject({ ok: false });
  });

  it("un error del motor no viaja crudo", async () => {
    session({ update: [{ data: null, error: { code: "42501", message: "permission denied for table lesson_progress" } }] });
    const r = await confirmLessonRead(LESSON);
    expect(r).toEqual({ ok: false, error: "No se pudo confirmar la lectura." });
  });

  it("pasado el tope: mensaje humano y sin escribir", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-13T12:05:00Z"), toFake: ["Date"] });
    const s = session({});
    for (let i = 0; i < 30; i++) await confirmLessonRead(LESSON);
    const writes = s.writes().length;
    expect(await confirmLessonRead(LESSON)).toEqual({ ok: false, error: "Demasiados intentos. Esperá 5 minutos y volvé a probar." });
    expect(s.writes().length).toBe(writes);
    vi.useRealTimers();
  });
});
