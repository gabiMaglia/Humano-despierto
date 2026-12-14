import { beforeEach, describe, expect, it, vi } from "vitest";

const { rateLimitSubject } = vi.hoisted(() => ({ rateLimitSubject: vi.fn() }));
vi.mock("@/lib/server/rate-limit-subject", () => ({ currentRateLimitSubject: rateLimitSubject }));

const h = vi.hoisted(() => ({
  createClient: vi.fn(),
  createServiceRoleClient: vi.fn(),
  requireTeacher: vi.fn(),
  assertOwnsCourse: vi.fn(),
  getFileBlock: vi.fn(),
  cleanupDeletedBlockFile: vi.fn(),
  revalidatePath: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: h.createClient }));
vi.mock("@/lib/supabase/service", () => ({ createServiceRoleClient: h.createServiceRoleClient }));
vi.mock("@/lib/server/teacher", () => ({ requireTeacher: h.requireTeacher, assertOwnsCourse: h.assertOwnsCourse }));
vi.mock("@/lib/server/lesson-files", () => ({ getFileBlock: h.getFileBlock, cleanupDeletedBlockFile: h.cleanupDeletedBlockFile }));
vi.mock("next/cache", () => ({ revalidatePath: h.revalidatePath }));

import { createBlockAction, deleteBlockAction, moveBlockAction, updateBlockAction } from "./block-actions";
import { UserFacingError } from "@/lib/server/action-error";
import { __resetRateLimiterForTests } from "@/lib/server/rate-limit";
import { BLOCK_BODY_MAX } from "@/lib/validation/lesson-blocks";

const INITIAL = { error: null, success: null };
const TEACHER = { id: "20000000-0000-4000-8000-00000000000a", role: "teacher" };
const COURSE = "40000000-0000-4000-8000-00000000000a";
const LESSON = "60000000-0000-4000-8000-00000000000a";
const BLOCK = "c1000000-0000-4000-8000-00000000000a";
const PATH = `lessons/${COURSE}/${LESSON}/a1b2c3d4-0000-4000-8000-00000000000a.pdf`;
const EMPTY = "Una lección publicada no puede quedar vacía";
const NOT_YOURS = "No autorizado: ese curso no te pertenece.";

type Result = { data?: unknown; error?: unknown };
type Call = { table: string; ops: [string, unknown[]][] };
/** Cliente falso: registra cada consulta y resuelve con la próxima respuesta de la cola (en orden). */
function fakeClient(queue: Result[]) {
  const calls: Call[] = [];
  const next = () => {
    const r = queue.shift() ?? {};
    return { data: r.data ?? null, error: r.error ?? null };
  };
  const from = vi.fn((table: string) => {
    const entry: Call = { table, ops: [] };
    calls.push(entry);
    const b: Record<string, unknown> = {};
    for (const op of ["select", "insert", "update", "delete", "eq", "is", "order", "limit", "in"]) {
      b[op] = (...args: unknown[]) => (entry.ops.push([op, args]), b);
    }
    b.maybeSingle = async () => (entry.ops.push(["maybeSingle", []]), next());
    b.then = (ok: (r: unknown) => unknown, ko: (e: unknown) => unknown) => Promise.resolve(next()).then(ok, ko);
    return b;
  });
  const rpc = vi.fn(async (name: string, args: unknown) => (calls.push({ table: `rpc:${name}`, ops: [["args", [args]]] }), next()));
  return { client: { from, rpc }, calls };
}

function form(fields: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

let session: ReturnType<typeof fakeClient>;
let service: ReturnType<typeof fakeClient>;
function setClients(sessionQueue: Result[], serviceQueue: Result[] = []) {
  session = fakeClient(sessionQueue);
  service = fakeClient(serviceQueue);
  h.createClient.mockResolvedValue(session.client);
  h.createServiceRoleClient.mockReturnValue(service.client);
}

beforeEach(() => {
  __resetRateLimiterForTests();
  rateLimitSubject.mockResolvedValue({ kind: "user", id: "u-test" });
  for (const fn of Object.values(h)) fn.mockReset();
  h.requireTeacher.mockResolvedValue(TEACHER);
  h.assertOwnsCourse.mockResolvedValue(undefined);
  h.cleanupDeletedBlockFile.mockResolvedValue(undefined);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

const respuestaSinLocalizador = (r: unknown) => expect(JSON.stringify(r)).not.toMatch(/lessons\/|file_path|\/object\/sign\//);

describe("createBlockAction", () => {
  const create = (over: Record<string, string> = {}) =>
    createBlockAction(INITIAL, form({ courseId: COURSE, lessonId: LESSON, type: "text", ...over }));

  it("dueña: verifica la lección con la sesión e inserta al final con la sesión", async () => {
    setClients([{ data: { id: LESSON } }, { data: [{ position: 4 }] }, {}]);
    const r = await create({ type: "pdf" });
    expect(r).toEqual({ error: null, success: "Bloque agregado." });
    expect(h.assertOwnsCourse).toHaveBeenCalledWith(COURSE, TEACHER.id);
    expect(session.calls[0].ops).toContainEqual(["eq", ["course_id", COURSE]]);
    expect(session.calls[2].ops[0]).toEqual(["insert", [{ course_id: COURSE, lesson_id: LESSON, position: 5, type: "pdf" }]]);
    expect(h.createServiceRoleClient).not.toHaveBeenCalled();
    expect(h.revalidatePath).toHaveBeenCalled();
  });

  it("tipo fuera de la lista o ids malformados: Datos inválidos sin tocar nada", async () => {
    setClients([]);
    for (const over of [{ type: "audio" }, { courseId: "x" }, { lessonId: "" }] as Record<string, string>[]) {
      expect((await create(over)).error).toBe("Datos inválidos.");
    }
    expect(h.requireTeacher).not.toHaveBeenCalled();
  });

  it("lección de otro curso con el courseId propio: rechazo sin insertar", async () => {
    setClients([{ data: null }]);
    expect((await create()).error).toBe("Esa lección no pertenece a este curso.");
    expect(session.calls).toHaveLength(1);
  });

  it("no dueña / degradada: el mensaje de la verificación, dentro del try, sin consultas", async () => {
    setClients([]);
    h.assertOwnsCourse.mockRejectedValue(new UserFacingError(NOT_YOURS));
    expect((await create()).error).toBe(NOT_YOURS);
    h.requireTeacher.mockRejectedValue(new UserFacingError("No autorizado: se requiere rol docente."));
    expect((await create()).error).toBe("No autorizado: se requiere rol docente.");
    expect(session.calls).toHaveLength(0);
  });

  it("segundo video y tope de 40: mensajes claros, sin el texto del motor", async () => {
    setClients([{ data: { id: LESSON } }, { data: [{ position: 1 }] }, { error: { code: "23505", message: 'duplicate key value violates unique constraint "lesson_blocks_one_video"' } }]);
    expect((await create({ type: "video" })).error).toBe("La lección ya tiene un video.");
    setClients([{ data: { id: LESSON } }, { data: [{ position: 40 }] }, { error: { code: "23514", message: "una leccion admite como maximo 40 bloques" } }]);
    expect((await create()).error).toBe("Una lección admite hasta 40 bloques.");
  });
});

describe("updateBlockAction", () => {
  const update = (fields: Record<string, string>) => updateBlockAction(INITIAL, form({ courseId: COURSE, blockId: BLOCK, ...fields }));

  it("texto: solo body, con la sesión, filtrando por bloque y curso", async () => {
    setClients([{ data: { id: BLOCK, type: "text", lesson_id: LESSON } }, { data: [{ id: BLOCK }] }]);
    const r = await update({ body: "## Hola", alt: "colado", caption: "colado" });
    expect(r).toEqual({ error: null, success: "Bloque guardado." });
    expect(session.calls[1].ops[0]).toEqual(["update", [{ body: "## Hola" }]]);
    expect(session.calls[1].ops).toContainEqual(["eq", ["id", BLOCK]]);
    expect(session.calls[1].ops).toContainEqual(["eq", ["course_id", COURSE]]);
    expect(h.createServiceRoleClient).not.toHaveBeenCalled();
  });

  it("imagen: solo alt y caption (recortados; vacío = null)", async () => {
    setClients([{ data: { id: BLOCK, type: "image", lesson_id: LESSON } }, { data: [{ id: BLOCK }] }]);
    await update({ alt: " Rueda zodiacal ", caption: "", body: "colado" });
    expect(session.calls[1].ops[0]).toEqual(["update", [{ alt: "Rueda zodiacal", caption: null }]]);
  });

  // O6: el formulario manda los saltos como CRLF; la vista previa y la base cuentan LF. Se normaliza antes
  // de validar y de guardar, así el tope es el mismo en los tres lugares.
  it("texto con CRLF: se guarda con LF y el tope cuenta un carácter por salto", async () => {
    setClients([{ data: { id: BLOCK, type: "text", lesson_id: LESSON } }, { data: [{ id: BLOCK }] }]);
    const lineas = "a".repeat(9) + "\r\n";
    const body = lineas.repeat(BLOCK_BODY_MAX / 10).slice(0, -2) + "\r\n"; // 2000 saltos: 22000 con CRLF, 20000 con LF
    expect(body.length).toBeGreaterThan(BLOCK_BODY_MAX);
    expect(await update({ body })).toEqual({ error: null, success: "Bloque guardado." });
    const guardado = (session.calls[1].ops[0][1][0] as { body: string }).body;
    expect(guardado).not.toContain("\r");
    expect(guardado.length).toBe(BLOCK_BODY_MAX);
  });

  it("un CR suelto también se vuelve LF", async () => {
    setClients([{ data: { id: BLOCK, type: "text", lesson_id: LESSON } }, { data: [{ id: BLOCK }] }]);
    await update({ body: "uno\rdos" });
    expect(session.calls[1].ops[0]).toEqual(["update", [{ body: "uno\ndos" }]]);
  });

  it("topes de la base: body de 20000 + 1, alt de 301, caption de 501 no llegan a la base", async () => {
    setClients([]);
    expect((await update({ body: "a".repeat(BLOCK_BODY_MAX + 1) })).error).toMatch(/20000/);
    expect((await update({ alt: "a".repeat(301), caption: "" })).error).toMatch(/300/);
    expect((await update({ alt: "a", caption: "c".repeat(501) })).error).toMatch(/500/);
    expect(h.requireTeacher).not.toHaveBeenCalled();
  });

  it("pdf y video no tienen campos editables", async () => {
    for (const type of ["pdf", "video"]) {
      setClients([{ data: { id: BLOCK, type, lesson_id: LESSON } }]);
      expect((await update({ body: "x" })).error).toMatch(/no tiene campos/);
      expect(session.calls).toHaveLength(1);
    }
  });

  it("campos de otro tipo (alt en un texto, body en una imagen): datos inválidos", async () => {
    setClients([{ data: { id: BLOCK, type: "text", lesson_id: LESSON } }]);
    expect((await update({ alt: "x", caption: "" })).error).toBe("Datos inválidos.");
    setClients([{ data: { id: BLOCK, type: "image", lesson_id: LESSON } }]);
    expect((await update({ body: "x" })).error).toBe("Datos inválidos.");
  });

  it("bloque de otro curso con el courseId propio (o inexistente): no encontrado", async () => {
    setClients([{ data: null }]);
    expect((await update({ body: "x" })).error).toBe("No se encontró el bloque.");
    expect(session.calls[0].ops).toContainEqual(["eq", ["course_id", COURSE]]);
  });

  it("vaciar el único texto de una publicada sin video: «Una lección publicada no puede quedar vacía»", async () => {
    setClients([
      { data: { id: BLOCK, type: "text", lesson_id: LESSON } },
      { error: { code: "23514", message: 'new row for relation "lessons" violates check constraint "lessons_published_needs_content"' } },
    ]);
    expect((await update({ body: "" })).error).toBe(EMPTY);
  });

  it("imagen con archivo sin descripción: mensaje claro", async () => {
    setClients([
      { data: { id: BLOCK, type: "image", lesson_id: LESSON } },
      { error: { code: "23514", message: 'violates check constraint "lesson_blocks_image_shape"' } },
    ]);
    expect((await update({ alt: "", caption: "" })).error).toBe("Una imagen cargada necesita su descripción.");
  });

  it("0 filas (RLS: no puede escribir): genérico", async () => {
    setClients([{ data: { id: BLOCK, type: "text", lesson_id: LESSON } }, { data: [] }]);
    expect((await update({ body: "x" })).error).toBe("No se pudo guardar el bloque.");
  });
});

describe("moveBlockAction", () => {
  const move = (direction = "up") => moveBlockAction(INITIAL, form({ courseId: COURSE, blockId: BLOCK, direction }));

  it("llama a move_lesson_block con la sesión", async () => {
    setClients([{ data: 1 }]);
    expect(await move("down")).toEqual({ error: null, success: null });
    expect(session.calls[0]).toEqual({ table: "rpc:move_lesson_block", ops: [["args", [{ p_course_id: COURSE, p_block_id: BLOCK, p_direction: "down" }]]] });
    expect(h.createServiceRoleClient).not.toHaveBeenCalled();
  });

  it("borde (0): nada que hacer, sin error", async () => {
    setClients([{ data: 0 }]);
    expect(await move()).toEqual({ error: null, success: null });
  });

  it("-1 (otro curso, ajeno o inexistente): no encontrado", async () => {
    setClients([{ data: -1 }]);
    expect((await move()).error).toBe("No se encontró el bloque.");
  });

  it("dirección inválida no llega a la base; error del motor: genérico", async () => {
    setClients([]);
    expect((await move("left")).error).toBe("Datos inválidos.");
    setClients([{ error: { code: "42501", message: "move_lesson_block: sin permiso" } }]);
    expect((await move()).error).toBe("No se pudo reordenar.");
  });

  it("no dueña: rechazada sin llamar a la base", async () => {
    setClients([]);
    h.assertOwnsCourse.mockRejectedValue(new UserFacingError(NOT_YOURS));
    expect((await move()).error).toBe(NOT_YOURS);
    expect(session.client.rpc).not.toHaveBeenCalled();
  });
});

describe("deleteBlockAction", () => {
  const del = () => deleteBlockAction(INITIAL, form({ courseId: COURSE, blockId: BLOCK }));
  const fileBlock = (over = {}) => ({
    id: BLOCK, course_id: COURSE, lesson_id: LESSON, type: "pdf", alt: null, file_path: PATH, file_name: "A.pdf", size_bytes: 10, ...over,
  });

  it("con archivo: primero la fila (sesión), después el objeto y el barrido", async () => {
    const order: string[] = [];
    h.getFileBlock.mockResolvedValue(fileBlock());
    setClients([{ data: [{ id: BLOCK }] }]);
    const from = session.client.from;
    session.client.from = vi.fn((t: string) => (order.push("delete-row"), from(t)));
    h.cleanupDeletedBlockFile.mockImplementation(async () => void order.push("cleanup"));
    const r = await del();
    expect(r).toEqual({ error: null, success: "Bloque quitado." });
    expect(h.getFileBlock).toHaveBeenCalledWith(COURSE, BLOCK);
    expect(h.cleanupDeletedBlockFile).toHaveBeenCalledWith(PATH);
    expect(order).toEqual(["delete-row", "cleanup"]);
    respuestaSinLocalizador(r);
  });

  it("el DELETE va con la sesión y filtra por bloque y curso", async () => {
    h.getFileBlock.mockResolvedValue(fileBlock({ type: "text", file_path: null }));
    setClients([{ data: [{ id: BLOCK }] }]);
    await del();
    expect(session.calls[0].ops).toEqual([["delete", []], ["eq", ["id", BLOCK]], ["eq", ["course_id", COURSE]], ["select", ["id"]]]);
    expect(h.cleanupDeletedBlockFile).toHaveBeenCalledWith(null);
  });

  it("quitar el último contenido de una publicada sin video: el mensaje, y no se toca Storage", async () => {
    h.getFileBlock.mockResolvedValue(fileBlock());
    setClients([{ error: { code: "23514", message: 'new row for relation "lessons" violates check constraint "lessons_published_needs_content"' } }]);
    expect((await del()).error).toBe(EMPTY);
    expect(h.cleanupDeletedBlockFile).not.toHaveBeenCalled();
  });

  it("un fallo de Storage no se muestra como error del borrado", async () => {
    h.getFileBlock.mockResolvedValue(fileBlock());
    setClients([{ data: [{ id: BLOCK }] }]);
    h.cleanupDeletedBlockFile.mockRejectedValue(new Error("storage down"));
    expect(await del()).toEqual({ error: null, success: "Bloque quitado." });
  });

  it("bloque de otro curso con el courseId propio (o inexistente): no encontrado, sin borrar", async () => {
    h.getFileBlock.mockResolvedValue(null);
    setClients([]);
    expect((await del()).error).toBe("No se encontró el bloque.");
    expect(session.calls).toHaveLength(0);
    expect(h.cleanupDeletedBlockFile).not.toHaveBeenCalled();
  });

  it("no dueña: rechazada antes de leer el bloque con service_role", async () => {
    h.assertOwnsCourse.mockRejectedValue(new UserFacingError(NOT_YOURS));
    setClients([]);
    expect((await del()).error).toBe(NOT_YOURS);
    expect(h.getFileBlock).not.toHaveBeenCalled();
  });

  it("0 filas borradas (RLS): genérico y sin limpiar", async () => {
    h.getFileBlock.mockResolvedValue(fileBlock());
    setClients([{ data: [] }]);
    expect((await del()).error).toBe("No se pudo quitar el bloque.");
    expect(h.cleanupDeletedBlockFile).not.toHaveBeenCalled();
  });

  // M1 (verificador): el video se va con el bloque en la misma sentencia (trigger de 0086); la app no
  // escribe la lección, así que un DELETE que falla no deja nada a medias.
  it("video: solo el DELETE de la sesión, sin tocar la lección desde la app", async () => {
    h.getFileBlock.mockResolvedValue(fileBlock({ type: "video", file_path: null }));
    setClients([{ data: [{ id: BLOCK }] }]);
    expect(await del()).toEqual({ error: null, success: "Bloque quitado." });
    expect(session.calls).toHaveLength(1);
    expect(session.calls[0].ops[0]).toEqual(["delete", []]);
    expect(service.calls).toHaveLength(0);
  });

  it("video de una publicada sin lectura: el 23514 de la base da el mensaje y nada se escribió", async () => {
    h.getFileBlock.mockResolvedValue(fileBlock({ type: "video", file_path: null }));
    setClients([{ error: { code: "23514", message: 'new row for relation "lessons" violates check constraint "lessons_published_needs_content"' } }]);
    expect((await del()).error).toBe(EMPTY);
    expect(service.calls).toHaveLength(0);
    expect(h.cleanupDeletedBlockFile).not.toHaveBeenCalled();
  });

  it("video: si el DELETE falla (error o 0 filas), no hay ningún otro efecto", async () => {
    for (const r of [{ error: { code: "XX000", message: "se cortó" } }, { data: [] }]) {
      h.getFileBlock.mockResolvedValue(fileBlock({ type: "video", file_path: null }));
      setClients([r]);
      expect((await del()).error).toBe("No se pudo quitar el bloque.");
      expect(service.calls).toHaveLength(0);
      expect(h.cleanupDeletedBlockFile).not.toHaveBeenCalled();
    }
  });
});

describe("las cuatro acciones exigen docente y dueña antes de abrir un cliente", () => {
  const ALL = [
    () => createBlockAction(INITIAL, form({ courseId: COURSE, lessonId: LESSON, type: "text" })),
    () => updateBlockAction(INITIAL, form({ courseId: COURSE, blockId: BLOCK, body: "Hola" })),
    () => moveBlockAction(INITIAL, form({ courseId: COURSE, blockId: BLOCK, direction: "up" })),
    () => deleteBlockAction(INITIAL, form({ courseId: COURSE, blockId: BLOCK })),
  ];

  it("sin sesión de docente: error y ninguna consulta", async () => {
    h.requireTeacher.mockRejectedValue(new Error("redirect"));
    for (const run of ALL) {
      const r = await run();
      expect(r.error).toBeTruthy();
      expect(r.success).toBeFalsy();
    }
    expect(h.createClient).not.toHaveBeenCalled();
    expect(h.createServiceRoleClient).not.toHaveBeenCalled();
    expect(h.getFileBlock).not.toHaveBeenCalled();
  });

  it("curso ajeno: el mensaje de titularidad y ninguna consulta", async () => {
    h.assertOwnsCourse.mockRejectedValue(new UserFacingError(NOT_YOURS));
    for (const run of ALL) expect((await run()).error).toBe(NOT_YOURS);
    expect(h.createClient).not.toHaveBeenCalled();
    expect(h.createServiceRoleClient).not.toHaveBeenCalled();
    expect(h.getFileBlock).not.toHaveBeenCalled();
  });
});
