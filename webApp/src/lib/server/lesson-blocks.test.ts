import { beforeEach, describe, expect, it, vi } from "vitest";

const { createClient, createServiceRoleClient } = vi.hoisted(() => ({
  createClient: vi.fn(),
  createServiceRoleClient: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient }));
vi.mock("@/lib/supabase/service", () => ({ createServiceRoleClient }));

import {
  LESSON_EMPTY_MESSAGE,
  blockWriteError,
  isBlockCapError,
  insertBlockAtEnd,
  listTeacherLessonBlocks,
} from "./lesson-blocks";

const COURSE = "40000000-0000-4000-8000-00000000000a";
const LESSON = "60000000-0000-4000-8000-00000000000a";

type Result = { data?: unknown; error?: unknown };
/** Constructor de consultas falso: registra cada llamada y resuelve con la próxima respuesta de la cola. */
function fakeClient(queue: Result[]) {
  const calls: { table: string; ops: [string, unknown[]][] }[] = [];
  const from = vi.fn((table: string) => {
    const entry = { table, ops: [] as [string, unknown[]][] };
    calls.push(entry);
    const builder: Record<string, unknown> = {};
    for (const op of ["select", "insert", "update", "delete", "eq", "is", "order", "limit", "maybeSingle", "single", "in"]) {
      builder[op] = (...args: unknown[]) => {
        entry.ops.push([op, args]);
        return builder;
      };
    }
    builder.then = (resolve: (r: Result) => unknown, reject: (e: unknown) => unknown) => {
      const next = queue.shift() ?? { data: null, error: null };
      return Promise.resolve({ data: next.data ?? null, error: next.error ?? null }).then(resolve, reject);
    };
    return builder;
  });
  return { client: { from }, calls };
}

beforeEach(() => {
  createClient.mockReset();
  createServiceRoleClient.mockReset().mockImplementation(() => {
    throw new Error("service_role no debía usarse acá");
  });
});

describe("listTeacherLessonBlocks", () => {
  it("lee con la sesión, en orden, sin pedir file_path, y arma la vista sin localizador", async () => {
    const { client, calls } = fakeClient([
      {
        data: [
          { id: "b1", position: 1, type: "text", body: "## Hola", alt: null, caption: null, file_name: null, size_bytes: null, updated_at: "t1" },
          { id: "b2", position: 2, type: "pdf", body: null, alt: null, caption: null, file_name: "Apunte.pdf", size_bytes: 2048, updated_at: "t2" },
        ],
      },
    ]);
    createClient.mockResolvedValue(client);
    const blocks = await listTeacherLessonBlocks(COURSE, LESSON);
    const select = calls[0].ops.find(([op]) => op === "select")![1][0] as string;
    expect(select).not.toMatch(/file_path|\*/);
    expect(calls[0].ops).toContainEqual(["eq", ["lesson_id", LESSON]]);
    expect(calls[0].ops).toContainEqual(["eq", ["course_id", COURSE]]);
    expect(calls[0].ops).toContainEqual(["order", ["position"]]);
    expect(blocks).toEqual([
      { id: "b1", position: 1, type: "text", body: "## Hola", alt: null, caption: null, fileName: null, sizeBytes: null, hasFile: false, version: "t1" },
      { id: "b2", position: 2, type: "pdf", body: null, alt: null, caption: null, fileName: "Apunte.pdf", sizeBytes: 2048, hasFile: true, version: "t2" },
    ]);
    expect(JSON.stringify(blocks)).not.toMatch(/lessons\//);
  });

  it("un error de la base lanza", async () => {
    const { client } = fakeClient([{ error: { code: "42P01", message: "x" } }]);
    createClient.mockResolvedValue(client);
    await expect(listTeacherLessonBlocks(COURSE, LESSON)).rejects.toThrow();
  });
});

describe("insertBlockAtEnd", () => {
  it("inserta en max + 1 con los campos de sesión", async () => {
    const { client, calls } = fakeClient([{ data: [{ position: 7 }] }, {}]);
    expect(await insertBlockAtEnd(client as never, { courseId: COURSE, lessonId: LESSON, type: "text" })).toEqual({ error: null });
    expect(calls[1].ops[0]).toEqual(["insert", [{ course_id: COURSE, lesson_id: LESSON, position: 8, type: "text" }]]);
  });

  it("lección vacía: posición 1", async () => {
    const { client, calls } = fakeClient([{ data: [] }, {}]);
    await insertBlockAtEnd(client as never, { courseId: COURSE, lessonId: LESSON, type: "pdf" });
    expect((calls[1].ops[0][1][0] as { position: number }).position).toBe(1);
  });

  it("carrera por la posición (23505 en lesson_blocks_position_key): relee y reintenta", async () => {
    const dup = { code: "23505", message: 'duplicate key value violates unique constraint "lesson_blocks_position_key"' };
    const { client, calls } = fakeClient([{ data: [{ position: 2 }] }, { error: dup }, { data: [{ position: 3 }] }, {}]);
    expect(await insertBlockAtEnd(client as never, { courseId: COURSE, lessonId: LESSON, type: "text" })).toEqual({ error: null });
    expect((calls[3].ops[0][1][0] as { position: number }).position).toBe(4);
  });

  it("otro error (segundo video, tope de 40) vuelve sin reintentar", async () => {
    const err = { code: "23505", message: 'duplicate key value violates unique constraint "lesson_blocks_one_video"' };
    const { client, calls } = fakeClient([{ data: [{ position: 2 }] }, { error: err }]);
    expect(await insertBlockAtEnd(client as never, { courseId: COURSE, lessonId: LESSON, type: "video" })).toEqual({ error: err });
    expect(calls).toHaveLength(2);
  });

  it("tres choques seguidos: se rinde con el error", async () => {
    const dup = { code: "23505", message: 'duplicate key value violates unique constraint "lesson_blocks_position_key"' };
    const { client } = fakeClient([{ data: [] }, { error: dup }, { data: [] }, { error: dup }, { data: [] }, { error: dup }]);
    expect((await insertBlockAtEnd(client as never, { courseId: COURSE, lessonId: LESSON, type: "text" })).error).toEqual(dup);
  });
});

describe("isBlockCapError", () => {
  it("reconoce el tope de 0083 por código y regla, y nada más", () => {
    expect(isBlockCapError({ code: "23514", message: "una leccion admite como maximo 40 bloques" })).toBe(true);
    expect(isBlockCapError({ code: "XX000", message: "una leccion admite como maximo 40 bloques" })).toBe(false);
    expect(isBlockCapError({ code: "23514", message: 'violates check constraint "lessons_published_needs_content"' })).toBe(false);
  });
});

describe("blockWriteError", () => {
  const spy = () => vi.spyOn(console, "error").mockImplementation(() => {});
  it.each([
    [{ code: "23514", message: 'new row for relation "lessons" violates check constraint "lessons_published_needs_content"' }, LESSON_EMPTY_MESSAGE],
    [{ code: "23514", message: "una leccion admite como maximo 40 bloques" }, "Una lección admite hasta 40 bloques."],
    [{ code: "23505", message: 'duplicate key value violates unique constraint "lesson_blocks_one_video"' }, "La lección ya tiene un video."],
    [{ code: "23514", message: 'new row for relation "lesson_blocks" violates check constraint "lesson_blocks_image_shape"' }, "Una imagen cargada necesita su descripción."],
    [{ code: "23514", message: 'new row for relation "lesson_blocks" violates check constraint "lesson_blocks_body_no_locator"' }, "El texto no puede contener links."],
    [{ code: "42501", message: "un campo publico de lesson_blocks contiene un localizador de contenido pago" }, expect.stringMatching(/identificador de un video/)],
  ])("%o", (error, expected) => {
    spy();
    expect(blockWriteError(error, "Fallback.")).toEqual(expected);
  });

  it("lo demás: el genérico, nunca el mensaje del motor", () => {
    spy();
    const out = blockWriteError({ code: "42501", message: 'new row violates row-level security policy for table "lesson_blocks"' }, "No se pudo.");
    expect(out).toBe("No se pudo.");
  });

  it("el mensaje de vaciar es el del contrato", () => {
    expect(LESSON_EMPTY_MESSAGE).toBe("Una lección publicada no puede quedar vacía");
  });
});
