import { beforeEach, describe, expect, it, vi } from "vitest";

const { getLessonAccess, createServiceRoleClient, createClient } = vi.hoisted(() => ({
  getLessonAccess: vi.fn(),
  createServiceRoleClient: vi.fn(),
  createClient: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/server/lesson-player", () => ({ getLessonAccess }));
vi.mock("@/lib/supabase/service", () => ({ createServiceRoleClient }));
vi.mock("@/lib/supabase/server", () => ({ createClient }));

import {
  READ_URL_TTL_SECONDS,
  attachBlockFile,
  createLessonUploadUrl,
  getFileBlock,
  getLessonBlockRedirect,
  inspectLessonFile,
  HEAD_READ_TIMEOUT_MS,
  removeLessonFiles,
  removeLessonFilesUnder,
  sweepRetiredLessonFiles,
  cleanupDeletedLessonFiles,
  cleanupDeletedBlockFile,
  getOwnerLessonFileRedirect,
  CLEANUP_SWEEP_LIMIT,
} from "./lesson-files";
import { buildCsp } from "@/lib/security/csp";
import { createDedupeFetch } from "next/dist/server/lib/dedupe-fetch";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { GENERIC_PDF_NAME, LESSON_FILES_BUCKET, MAX_LESSON_IMAGE_BYTES, MAX_LESSON_PDF_BYTES } from "@/lib/validation/lesson-files";

const SUPABASE = "https://abc.supabase.co";
const COURSE = "40000000-0000-4000-8000-00000000000a";
const LESSON = "60000000-0000-4000-8000-00000000000a";
const OTHER_LESSON = "60000000-0000-4000-8000-00000000000b";
const BLOCK = "c1000000-0000-4000-8000-00000000000a";
const USER = "10000000-0000-4000-8000-000000000001";
const UUID_A = "a1b2c3d4-0000-4000-8000-00000000000a";
const UUID_B = "b1b2c3d4-0000-4000-8000-00000000000b";
const PATH = `lessons/${COURSE}/${LESSON}/${UUID_A}.pdf`;
const OLD = `lessons/${COURSE}/${LESSON}/${UUID_B}.pdf`;
const SIGNED_READ = `${SUPABASE}/storage/v1/object/sign/${LESSON_FILES_BUCKET}/${PATH}?token=t`;

type Result = { data: unknown; error: unknown };

/** Cliente real de supabase-js con un fetch falso: lo que se prueba es la URL que arma storage-js. */
function realStorageClient(fakeFetch: (...a: unknown[]) => Promise<Response>, from: unknown = vi.fn()) {
  const real = createSupabaseClient(SUPABASE, "service-key", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: fakeFetch as typeof fetch },
  });
  return { from, storage: real.storage };
}

/** Doble de la parte de Storage que usa la libreria. Cada metodo es un vi.fn con respuesta fija. */
function fakeStorage(over: Partial<Record<string, (...a: unknown[]) => Promise<Result>>> = {}) {
  const bucket = {
    createSignedUploadUrl: vi.fn(over.createSignedUploadUrl ?? (async () => ({
      data: { signedUrl: `${SUPABASE}/storage/v1/object/upload/sign/${LESSON_FILES_BUCKET}/${PATH}?token=u`, token: "u", path: PATH },
      error: null,
    }))),
    createSignedUrl: vi.fn(over.createSignedUrl ?? (async () => ({ data: { signedUrl: SIGNED_READ }, error: null }))),
    info: vi.fn(over.info ?? (async () => ({ data: { size: 1000, contentType: "application/pdf" }, error: null }))),
    remove: vi.fn(over.remove ?? (async (paths: unknown) => ({ data: (paths as string[]).map((name) => ({ name })), error: null }))),
    list: vi.fn(over.list ?? (async () => ({ data: [], error: null }))),
  };
  const from = vi.fn(() => bucket);
  return { storage: { from }, bucket, from };
}

/** Cuerpo HTTP que entrega `bytes` y despues sigue indefinidamente: si el lector no corta, el test no termina. */
function endlessBody(bytes: Uint8Array) {
  let sent = false;
  const cancel = vi.fn();
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      controller.enqueue(sent ? new Uint8Array(64 * 1024) : bytes);
      sent = true;
    },
    cancel,
  });
  return { body, cancel };
}

describe("createLessonUploadUrl", () => {
  beforeEach(() => createServiceRoleClient.mockReset());

  it("firma con service_role en lesson-files, sin upsert, y devuelve la URL", async () => {
    const s = fakeStorage();
    createServiceRoleClient.mockReturnValue({ storage: s.storage });
    const url = await createLessonUploadUrl(PATH);
    expect(s.from).toHaveBeenCalledWith(LESSON_FILES_BUCKET);
    expect(s.bucket.createSignedUploadUrl).toHaveBeenCalledWith(PATH);
    expect(url).toContain("/object/upload/sign/");
  });

  it("se niega a firmar una ruta fuera de lessons/ sin llegar a Storage", async () => {
    const s = fakeStorage();
    createServiceRoleClient.mockReturnValue({ storage: s.storage });
    await expect(createLessonUploadUrl(`covers/${COURSE}/${UUID_A}.png`)).rejects.toThrow();
    expect(s.bucket.createSignedUploadUrl).not.toHaveBeenCalled();
  });

  it("la URL de subida (storage-js real) va al origen de Supabase, que la CSP ya admite en connect-src", async () => {
    // storage-js arma la URL con el origen del cliente; el doble solo contesta lo que contesta Storage.
    const fakeFetch = vi.fn(async () => Response.json({ url: `/object/upload/sign/${LESSON_FILES_BUCKET}/${PATH}?token=u` }));
    createServiceRoleClient.mockReturnValue(realStorageClient(fakeFetch));
    const url = new URL(await createLessonUploadUrl(PATH));
    const csp = buildCsp({ nonce: "bm9uY2U=", supabaseUrl: SUPABASE, siteUrl: "https://x", isDev: false, enforce: true });
    const connect = csp.value.split("; ").find((d) => d.startsWith("connect-src "))!.split(" ");
    expect(connect).toContain(url.origin);
  });
});

describe("inspectLessonFile: tamaño real y firma real, sin bajar el archivo entero", () => {
  beforeEach(() => createServiceRoleClient.mockReset());

  function setup(info: Result, head: Uint8Array, status = 206) {
    const s = fakeStorage({ info: async () => info });
    createServiceRoleClient.mockReturnValue({ storage: s.storage });
    const { body, cancel } = endlessBody(head);
    const fetchImpl = vi.fn(async () => new Response(body, { status }));
    return { s, fetchImpl, cancel };
  }

  it("PDF valido: kind y tamaño de Storage; pide un rango y corta el cuerpo", async () => {
    const { s, fetchImpl, cancel } = setup({ data: { size: 1234, contentType: "application/pdf" }, error: null }, new TextEncoder().encode("%PDF-1.7\n%"));
    expect(await inspectLessonFile(PATH, "pdf", fetchImpl)).toEqual({ ok: true, kind: "pdf", size: 1234 });
    expect(s.bucket.info).toHaveBeenCalledWith(PATH);
    expect(s.bucket.createSignedUrl).toHaveBeenCalledWith(PATH, READ_URL_TTL_SECONDS);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(SIGNED_READ);
    expect(new Headers(init.headers).get("range")).toBe("bytes=0-15");
    expect(cancel).toHaveBeenCalled();
  });

  it("un servidor que ignora el rango (200) igual se corta tras los primeros bytes", async () => {
    const { fetchImpl, cancel } = setup({ data: { size: MAX_LESSON_PDF_BYTES, contentType: "application/pdf" }, error: null }, new TextEncoder().encode("%PDF-"), 200);
    expect((await inspectLessonFile(PATH, "pdf", fetchImpl)).ok).toBe(true);
    expect(cancel).toHaveBeenCalled();
  });

  it("firma que no es la del tipo: signature (HTML con Content-Type de PDF)", async () => {
    const { fetchImpl } = setup({ data: { size: 10, contentType: "application/pdf" }, error: null }, new TextEncoder().encode("<html><script>"));
    expect(await inspectLessonFile(PATH, "pdf", fetchImpl)).toEqual({ ok: false, reason: "signature" });
  });

  it("PNG real subido a una ruta .jpg: signature", async () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const { fetchImpl } = setup({ data: { size: 10, contentType: "image/jpeg" }, error: null }, png);
    expect(await inspectLessonFile(PATH.replace(".pdf", ".jpg"), "jpg", fetchImpl)).toEqual({ ok: false, reason: "signature" });
  });

  it("MIME guardado distinto del tipo (lo sirve Storage asi): mime, sin leer bytes", async () => {
    const { fetchImpl } = setup({ data: { size: 10, contentType: "image/png" }, error: null }, new TextEncoder().encode("%PDF-"));
    expect(await inspectLessonFile(PATH, "pdf", fetchImpl)).toEqual({ ok: false, reason: "mime" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("tamaño real por encima del tope del tipo: too_big (imagen de 5 MiB + 1)", async () => {
    const { fetchImpl } = setup({ data: { size: MAX_LESSON_IMAGE_BYTES + 1, contentType: "image/png" }, error: null }, new Uint8Array());
    expect(await inspectLessonFile(PATH.replace(".pdf", ".png"), "png", fetchImpl)).toEqual({ ok: false, reason: "too_big" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("PDF de exactamente 25 MiB pasa; uno mas, no", async () => {
    const pdf = new TextEncoder().encode("%PDF-1.4");
    expect((await inspectLessonFile(PATH, "pdf", setup({ data: { size: MAX_LESSON_PDF_BYTES, contentType: "application/pdf" }, error: null }, pdf).fetchImpl)).ok).toBe(true);
    expect(await inspectLessonFile(PATH, "pdf", setup({ data: { size: MAX_LESSON_PDF_BYTES + 1, contentType: "application/pdf" }, error: null }, pdf).fetchImpl)).toEqual({ ok: false, reason: "too_big" });
  });

  it("B1 · lectura cortada antes de los bytes de firma: lanza (no es «firma invalida», que borraria el objeto)", async () => {
    const s = fakeStorage({ info: async () => ({ data: { size: 1000, contentType: "application/pdf" }, error: null }) });
    createServiceRoleClient.mockReturnValue({ storage: s.storage });
    const body = new ReadableStream<Uint8Array>({ start(c) { c.enqueue(new TextEncoder().encode("%P")); c.close(); } });
    const fetchImpl = vi.fn(async () => new Response(body, { status: 206 }));
    await expect(inspectLessonFile(PATH, "pdf", fetchImpl)).rejects.toThrow();
  });

  // B1 (QA T-121): dentro de Next el `fetch` global es `createDedupeFetch`, que parte con `tee()` todo GET sin
  // `signal` y se queda con la otra rama sin leer. Cancelar la rama propia no resuelve hasta cancelar las
  // dos, asi que esperar ese `cancel` colgaba la confirmacion. Se usa el envoltorio real de Next.
  const within = <T,>(p: Promise<T>, ms = 1500) =>
    Promise.race([p, new Promise<"colgada">((r) => setTimeout(() => r("colgada"), ms))]);

  it("B1 · con el fetch de Next (deduplicado con tee) la lectura de la cabecera termina", async () => {
    const pdf = new TextEncoder().encode("%PDF-1.7\n%");
    const { fetchImpl } = setup({ data: { size: 1234, contentType: "application/pdf" }, error: null }, pdf);
    const nextFetch = createDedupeFetch(fetchImpl as unknown as typeof fetch);
    expect(await within(inspectLessonFile(PATH, "pdf", nextFetch))).toEqual({ ok: true, kind: "pdf", size: 1234 });
  });

  it("B1 · pide con su propia señal (sale de la deduplicacion) y la aborta al terminar: no queda la conexion abierta", async () => {
    const { fetchImpl } = setup({ data: { size: 1234, contentType: "application/pdf" }, error: null }, new TextEncoder().encode("%PDF-1.7\n%"));
    await inspectLessonFile(PATH, "pdf", fetchImpl);
    const init = (fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(init.signal!.aborted).toBe(true);
  });

  it("B1 · un cuerpo cuyo cancel() nunca resuelve no retiene la confirmacion", async () => {
    const s = fakeStorage({ info: async () => ({ data: { size: 1234, contentType: "application/pdf" }, error: null }) });
    createServiceRoleClient.mockReturnValue({ storage: s.storage });
    const body = new ReadableStream<Uint8Array>({
      pull(c) { c.enqueue(new TextEncoder().encode("%PDF-1.7\n%PDF-1.7\n")); },
      cancel: () => new Promise<void>(() => {}),
    });
    expect(await within(inspectLessonFile(PATH, "pdf", vi.fn(async () => new Response(body, { status: 206 }))))).toEqual({ ok: true, kind: "pdf", size: 1234 });
  });

  it("B1 · Storage que no manda bytes: lanza al vencer el tope (no es firma invalida, no borra)", async () => {
    vi.useFakeTimers();
    try {
      const s = fakeStorage({ info: async () => ({ data: { size: 1234, contentType: "application/pdf" }, error: null }) });
      createServiceRoleClient.mockReturnValue({ storage: s.storage });
      const stalled = new ReadableStream<Uint8Array>({ pull: () => new Promise<void>(() => {}) });
      const run = inspectLessonFile(PATH, "pdf", vi.fn(async () => new Response(stalled, { status: 206 })));
      const settled = expect(run).rejects.toThrow(/tiempo/);
      await vi.advanceTimersByTimeAsync(HEAD_READ_TIMEOUT_MS + 1);
      await settled;
    } finally {
      vi.useRealTimers();
    }
  });

  it("B1 · un fetch que no responde tambien vence", async () => {
    vi.useFakeTimers();
    try {
      const s = fakeStorage({ info: async () => ({ data: { size: 1234, contentType: "application/pdf" }, error: null }) });
      createServiceRoleClient.mockReturnValue({ storage: s.storage });
      const run = inspectLessonFile(PATH, "pdf", vi.fn(() => new Promise<Response>(() => {})));
      const settled = expect(run).rejects.toThrow(/tiempo/);
      await vi.advanceTimersByTimeAsync(HEAD_READ_TIMEOUT_MS + 1);
      await settled;
    } finally {
      vi.useRealTimers();
    }
  });

  it("un archivo mas chico que los bytes de firma se juzga con lo que tiene", async () => {
    const s = fakeStorage({ info: async () => ({ data: { size: 3, contentType: "application/pdf" }, error: null }) });
    createServiceRoleClient.mockReturnValue({ storage: s.storage });
    const body = new ReadableStream<Uint8Array>({ start(c) { c.enqueue(new TextEncoder().encode("%PD")); c.close(); } });
    expect(await inspectLessonFile(PATH, "pdf", vi.fn(async () => new Response(body, { status: 200 })))).toEqual({ ok: false, reason: "signature" });
  });

  it("tamaño 0 o ausente: empty", async () => {
    for (const size of [0, undefined, -1, 1.5]) {
      const { fetchImpl } = setup({ data: { size, contentType: "application/pdf" }, error: null }, new Uint8Array());
      expect(await inspectLessonFile(PATH, "pdf", fetchImpl)).toEqual({ ok: false, reason: "empty" });
    }
  });

  it("objeto inexistente (nunca se subio): missing", async () => {
    const { fetchImpl } = setup({ data: null, error: { statusCode: "404", message: "Object not found", status: 404 } }, new Uint8Array());
    expect(await inspectLessonFile(PATH, "pdf", fetchImpl)).toEqual({ ok: false, reason: "missing" });
  });

  it("otro error de Storage o una lectura fallida: lanza (no se confunde con un archivo invalido)", async () => {
    const a = setup({ data: null, error: { status: 500, message: "boom" } }, new Uint8Array());
    await expect(inspectLessonFile(PATH, "pdf", a.fetchImpl)).rejects.toThrow();
    const b = setup({ data: { size: 10, contentType: "application/pdf" }, error: null }, new Uint8Array(), 500);
    await expect(inspectLessonFile(PATH, "pdf", b.fetchImpl)).rejects.toThrow();
  });
});

/** Doble del UPDATE de `lesson_blocks` con service_role: guarda los filtros y responde en orden. */
function fakeBlocksUpdate(responses: Result[]) {
  const calls: { values: Record<string, unknown>; filters: [string, string, unknown][] }[] = [];
  const from = vi.fn(() => ({
    update: (values: Record<string, unknown>) => {
      const call = { values, filters: [] as [string, string, unknown][] };
      calls.push(call);
      const b = {
        eq: (c: string, v: unknown) => (call.filters.push(["eq", c, v]), b),
        is: (c: string, v: unknown) => (call.filters.push(["is", c, v]), b),
        select: async () => responses[calls.length - 1],
      };
      return b;
    },
  }));
  return { from, calls };
}

/**
 * Doble de las tablas que tocan la limpieza (ronda 3): `lesson_file_retired` (leer pendientes, marcar
 * `object_removed_at`) y `lessons`/`courses` (¿la carpeta es de algo que sigue vivo?). Cada consulta
 * es un builder encadenable que se resuelve al `await`.
 */
function fakeTables(opts: { pending?: string[]; live?: { lessons?: readonly string[]; courses?: readonly string[] }; failMark?: boolean; failRead?: boolean; failAlive?: boolean } = {}) {
  const marks: { values: Record<string, unknown>; filters: [string, string, unknown][] }[] = [];
  const reads: [string, string, unknown][][] = [];
  const from = vi.fn((table: string) => {
    const filters: [string, string, unknown][] = [];
    let mode: "select" | "update" = "select";
    let values: Record<string, unknown> = {};
    const result = (): Result => {
      if (table === "lesson_file_retired" && mode === "update") {
        marks.push({ values, filters });
        return { data: null, error: opts.failMark ? { code: "XX000", message: "down" } : null };
      }
      if (table === "lesson_file_retired") {
        reads.push(filters);
        if (opts.failRead) return { data: null, error: { code: "XX000", message: "down" } };
        const limit = filters.find((f) => f[0] === "limit")?.[2] as number | undefined;
        return { data: (opts.pending ?? []).slice(0, limit ?? Infinity).map((path) => ({ path })), error: null };
      }
      if (opts.failAlive) return { data: null, error: { code: "XX000", message: "down" } };
      const id = filters.find((f) => f[0] === "eq" && f[1] === "id")?.[2] as string;
      const alive = (table === "lessons" ? opts.live?.lessons : opts.live?.courses) ?? [];
      return { data: alive.includes(id) ? { id } : null, error: null };
    };
    const b = {
      select: () => b,
      update: (v: Record<string, unknown>) => ((mode = "update"), (values = v), b),
      eq: (c: string, v: unknown) => (filters.push(["eq", c, v]), b),
      is: (c: string, v: unknown) => (filters.push(["is", c, v]), b),
      in: (c: string, v: unknown) => (filters.push(["in", c, v]), b),
      order: (c: string) => (filters.push(["order", c, null]), b),
      limit: (n: number) => (filters.push(["limit", "", n]), b),
      maybeSingle: async () => result(),
      then: (ok: (r: Result) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve(result()).then(ok, ko),
    };
    return b;
  });
  return { from, marks, reads };
}

describe("attachBlockFile: escribe la ruta nueva SOLO si el bloque sigue como se leyo", () => {
  let s: ReturnType<typeof fakeStorage>;
  beforeEach(() => {
    createServiceRoleClient.mockReset();
    s = fakeStorage();
  });

  const args = (over = {}) => ({ blockId: BLOCK, courseId: COURSE, previousPath: null as string | null, path: PATH, fileName: "Apunte.pdf" as string | null, sizeBytes: 1000, ...over });

  it("bloque sin archivo: UPDATE condicionado a file_path is null; nada que borrar", async () => {
    const db = fakeBlocksUpdate([{ data: [{ id: BLOCK }], error: null }]);
    createServiceRoleClient.mockReturnValue({ from: db.from, storage: s.storage });
    expect(await attachBlockFile(args())).toEqual({ ok: true, fileName: "Apunte.pdf", sizeBytes: 1000 });
    expect(db.calls[0].values).toEqual({ file_path: PATH, file_name: "Apunte.pdf", size_bytes: 1000 });
    expect(db.calls[0].filters).toEqual([["eq", "id", BLOCK], ["eq", "course_id", COURSE], ["is", "file_path", null]]);
    expect(s.bucket.remove).not.toHaveBeenCalled();
  });

  it("reemplazo: UPDATE condicionado a la ruta vieja, y la vieja se borra DESPUES de escribir la nueva", async () => {
    const order: string[] = [];
    const db = fakeBlocksUpdate([{ data: [{ id: BLOCK }], error: null }]);
    const t = fakeTables();
    const from = vi.fn((table: string) => (table === "lesson_blocks" ? (order.push("update"), db.from()) : t.from(table)));
    s.bucket.remove.mockImplementation(async (p: unknown) => (order.push("remove"), { data: (p as string[]).map((name) => ({ name })), error: null }));
    createServiceRoleClient.mockReturnValue({ from, storage: s.storage });
    expect((await attachBlockFile(args({ previousPath: OLD }))).ok).toBe(true);
    expect(db.calls[0].filters).toContainEqual(["eq", "file_path", OLD]);
    expect(s.bucket.remove).toHaveBeenCalledWith([OLD]);
    expect(order).toEqual(["update", "remove"]);
  });

  it("imagen: no escribe file_name", async () => {
    const db = fakeBlocksUpdate([{ data: [{ id: BLOCK }], error: null }]);
    createServiceRoleClient.mockReturnValue({ from: db.from, storage: s.storage });
    await attachBlockFile(args({ path: PATH.replace(".pdf", ".png"), fileName: null }));
    expect(db.calls[0].values).not.toHaveProperty("file_name");
  });

  it("carrera: otra confirmacion cambio el bloque primero (0 filas): conflict y no borra la ruta vieja", async () => {
    const db = fakeBlocksUpdate([{ data: [], error: null }]);
    createServiceRoleClient.mockReturnValue({ from: db.from, storage: s.storage });
    expect(await attachBlockFile(args({ previousPath: OLD }))).toEqual({ ok: false, reason: "conflict" });
    expect(s.bucket.remove).not.toHaveBeenCalled();
  });

  it("el objeto ya es de otro bloque (23505): taken, sin borrar nada", async () => {
    const db = fakeBlocksUpdate([{ data: null, error: { code: "23505", message: "duplicate key lesson_blocks_file_path_key" } }]);
    createServiceRoleClient.mockReturnValue({ from: db.from, storage: s.storage });
    expect(await attachBlockFile(args())).toEqual({ ok: false, reason: "taken" });
    expect(s.bucket.remove).not.toHaveBeenCalled();
  });

  it("un nombre que el CHECK o el guard de localizadores rechazan se reemplaza por el generico, sin fallar", async () => {
    for (const code of ["23514", "42501"]) {
      const db = fakeBlocksUpdate([{ data: null, error: { code, message: "file_name_no_locator" } }, { data: [{ id: BLOCK }], error: null }]);
      createServiceRoleClient.mockReturnValue({ from: db.from, storage: s.storage });
      expect(await attachBlockFile(args())).toEqual({ ok: true, fileName: GENERIC_PDF_NAME, sizeBytes: 1000 });
      expect(db.calls[1].values.file_name).toBe(GENERIC_PDF_NAME);
    }
  });

  it("si con el nombre generico tambien falla, lanza (la causa no era el nombre)", async () => {
    const db = fakeBlocksUpdate([
      { data: null, error: { code: "23514", message: "x" } },
      { data: null, error: { code: "23514", message: "lessons_published_needs_content" } },
    ]);
    createServiceRoleClient.mockReturnValue({ from: db.from, storage: s.storage });
    await expect(attachBlockFile(args())).rejects.toThrow(/23514/);
  });

  it("r3 · reemplazo: borrado el objeto viejo, marca object_removed_at de esa ruta retirada", async () => {
    const db = fakeBlocksUpdate([{ data: [{ id: BLOCK }], error: null }]);
    const t = fakeTables();
    const from = vi.fn((table: string) => (table === "lesson_blocks" ? db.from() : t.from(table)));
    createServiceRoleClient.mockReturnValue({ from, storage: s.storage });
    expect((await attachBlockFile(args({ previousPath: OLD }))).ok).toBe(true);
    expect(t.marks).toHaveLength(1);
    expect(t.marks[0].filters).toEqual([["in", "path", [OLD]], ["is", "object_removed_at", null]]);
    expect(t.marks[0].values).toHaveProperty("object_removed_at");
  });

  // T-121: antes lanzaba y la docente leia el generico; ahora la accion le pide volver a subir.
  it("r3 · D4: la base rechaza readjuntar una ruta retirada (55000): retired, sin reintento ni borrado", async () => {
    const db = fakeBlocksUpdate([{ data: null, error: { code: "55000", message: "lesson_file_retired: esa ruta ya se retiro" } }]);
    createServiceRoleClient.mockReturnValue({ from: db.from, storage: s.storage });
    expect(await attachBlockFile(args({ previousPath: OLD }))).toEqual({ ok: false, reason: "retired" });
    expect(db.calls).toHaveLength(1);
    expect(s.bucket.remove).not.toHaveBeenCalled();
  });

  it("55000 en el reintento con el nombre generico tambien es retired", async () => {
    const db = fakeBlocksUpdate([
      { data: null, error: { code: "23514", message: "file_name_no_locator" } },
      { data: null, error: { code: "55000", message: "lesson_file_retired" } },
    ]);
    createServiceRoleClient.mockReturnValue({ from: db.from, storage: s.storage });
    expect(await attachBlockFile(args())).toEqual({ ok: false, reason: "retired" });
    expect(s.bucket.remove).not.toHaveBeenCalled();
  });

  it("un fallo al borrar el viejo no deshace lo escrito: queda huerfano y se registra", async () => {
    const db = fakeBlocksUpdate([{ data: [{ id: BLOCK }], error: null }]);
    s.bucket.remove.mockResolvedValue({ data: null, error: { message: "storage down" } });
    const t = fakeTables();
    const from = vi.fn((table: string) => (table === "lesson_blocks" ? db.from() : t.from(table)));
    createServiceRoleClient.mockReturnValue({ from, storage: s.storage });
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await attachBlockFile(args({ previousPath: OLD }))).ok).toBe(true);
    // Sin marca: el barrido de retiradas lo vuelve a intentar.
    expect(t.marks).toHaveLength(0);
  });
});

describe("limpieza de objetos", () => {
  beforeEach(() => {
    createServiceRoleClient.mockReset();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("removeLessonFiles borra solo rutas de lessons/, sin repetir; nada que borrar = 0 sin llamar a Storage", async () => {
    const s = fakeStorage();
    createServiceRoleClient.mockReturnValue({ storage: s.storage, from: fakeTables().from });
    expect(await removeLessonFiles([PATH, PATH, null, undefined, `covers/${COURSE}/${UUID_A}.png`, "../../etc/passwd"])).toBe(1);
    expect(s.bucket.remove).toHaveBeenCalledWith([PATH]);
    s.bucket.remove.mockClear();
    expect(await removeLessonFiles([null, "avatars/x.png"])).toBe(0);
    expect(s.bucket.remove).not.toHaveBeenCalled();
  });

  it("removeLessonFiles no lanza si Storage falla: devuelve 0", async () => {
    const s = fakeStorage({ remove: async () => ({ data: null, error: { message: "down" } }) });
    const t = fakeTables();
    createServiceRoleClient.mockReturnValue({ storage: s.storage, from: t.from });
    expect(await removeLessonFiles([PATH])).toBe(0);
    expect(t.marks).toHaveLength(0);
  });

  it("r3 · un fallo al marcar no hace fallar el borrado (el barrido lo repite: borrar dos veces no rompe nada)", async () => {
    const s = fakeStorage();
    const t = fakeTables({ failMark: true });
    createServiceRoleClient.mockReturnValue({ storage: s.storage, from: t.from });
    expect(await removeLessonFiles([PATH])).toBe(1);
    expect(t.marks).toHaveLength(1);
  });

  it("removeLessonFilesUnder(curso, leccion) lista la carpeta paginando y borra todo, confirmado o no", async () => {
    const files = Array.from({ length: 150 }, (_, i) => ({ id: `o${i}`, name: `${String(i).padStart(8, "0")}-0000-4000-8000-000000000000.pdf` }));
    const s = fakeStorage({
      list: async (_p: unknown, opts: unknown) => {
        const { limit, offset } = opts as { limit: number; offset: number };
        return { data: files.slice(offset, offset + limit), error: null };
      },
    });
    const t = fakeTables();
    createServiceRoleClient.mockReturnValue({ storage: s.storage, from: t.from });
    expect(await removeLessonFilesUnder(COURSE, LESSON)).toBe(150);
    // r3: lo barrido por prefijo queda marcado si estaba retirado.
    expect(t.marks.flatMap((m) => m.filters.find((f) => f[0] === "in")![2] as string[])).toHaveLength(150);
    expect(s.bucket.list).toHaveBeenCalledWith(`lessons/${COURSE}/${LESSON}`, expect.objectContaining({ offset: 0 }));
    const removed = s.bucket.remove.mock.calls.flatMap((c) => c[0] as string[]);
    expect(removed).toHaveLength(150);
    expect(removed.every((p) => p.startsWith(`lessons/${COURSE}/${LESSON}/`))).toBe(true);
  });

  it("removeLessonFilesUnder(curso) recorre las carpetas de sus lecciones", async () => {
    const s = fakeStorage({
      list: async (p: unknown) => {
        if (p === `lessons/${COURSE}`) return { data: [{ id: null, name: LESSON }, { id: null, name: OTHER_LESSON }], error: null };
        return { data: [{ id: "x", name: `${UUID_A}.pdf` }], error: null };
      },
    });
    createServiceRoleClient.mockReturnValue({ storage: s.storage, from: fakeTables().from });
    expect(await removeLessonFilesUnder(COURSE)).toBe(2);
    const removed = s.bucket.remove.mock.calls.flatMap((c) => c[0] as string[]);
    expect(removed.sort()).toEqual([`lessons/${COURSE}/${LESSON}/${UUID_A}.pdf`, `lessons/${COURSE}/${OTHER_LESSON}/${UUID_A}.pdf`].sort());
  });

  it("removeLessonFilesUnder con ids que no son uuid no toca Storage (nunca un prefijo armado con basura)", async () => {
    const s = fakeStorage();
    createServiceRoleClient.mockReturnValue({ storage: s.storage });
    expect(await removeLessonFilesUnder("", undefined)).toBe(0);
    expect(await removeLessonFilesUnder(COURSE, "../otro")).toBe(0);
    expect(s.bucket.list).not.toHaveBeenCalled();
  });

  it("r3 · removeLessonFilesUnder no barre la carpeta de una leccion (ni de un curso) que sigue viva", async () => {
    for (const [live, call] of [
      [{ lessons: [LESSON] }, () => removeLessonFilesUnder(COURSE, LESSON)],
      [{ courses: [COURSE] }, () => removeLessonFilesUnder(COURSE)],
    ] as const) {
      const s = fakeStorage({ list: async () => ({ data: [{ id: "x", name: `${UUID_A}.pdf` }], error: null }) });
      createServiceRoleClient.mockReturnValue({ storage: s.storage, from: fakeTables({ live }).from });
      expect(await call()).toBe(0);
      expect(s.bucket.list).not.toHaveBeenCalled();
      expect(s.bucket.remove).not.toHaveBeenCalled();
    }
  });
});

describe("limpieza tras borrar filas (T-121)", () => {
  beforeEach(() => {
    createServiceRoleClient.mockReset();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("D-T120-5 · si falla la consulta de «sigue viva», no barre: 0 y sin listar ni borrar", async () => {
    for (const call of [() => removeLessonFilesUnder(COURSE, LESSON), () => removeLessonFilesUnder(COURSE)]) {
      const s = fakeStorage({ list: async () => ({ data: [{ id: "x", name: `${UUID_A}.pdf` }], error: null }) });
      createServiceRoleClient.mockReturnValue({ storage: s.storage, from: fakeTables({ failAlive: true }).from });
      expect(await call()).toBe(0);
      expect(s.bucket.list).not.toHaveBeenCalled();
      expect(s.bucket.remove).not.toHaveBeenCalled();
    }
  });

  it("cleanupDeletedLessonFiles(curso, lecciones): barre cada carpeta y despues las retiradas pendientes, acotado", async () => {
    const order: string[] = [];
    const s = fakeStorage({
      list: async (p: unknown) => (order.push(`list ${p}`), { data: [{ id: "x", name: `${UUID_A}.pdf` }], error: null }),
    });
    const t = fakeTables({ pending: [OLD] });
    createServiceRoleClient.mockReturnValue({ storage: s.storage, from: t.from });
    await cleanupDeletedLessonFiles(COURSE, [LESSON, OTHER_LESSON]);
    expect(order).toEqual([`list lessons/${COURSE}/${LESSON}`, `list lessons/${COURSE}/${OTHER_LESSON}`]);
    const removed = s.bucket.remove.mock.calls.flatMap((c) => c[0] as string[]);
    expect(removed).toEqual([`lessons/${COURSE}/${LESSON}/${UUID_A}.pdf`, `lessons/${COURSE}/${OTHER_LESSON}/${UUID_A}.pdf`, OLD]);
    expect(t.reads[0]).toContainEqual(["limit", "", CLEANUP_SWEEP_LIMIT]);
  });

  it("cleanupDeletedLessonFiles(curso): barre la carpeta del curso", async () => {
    const s = fakeStorage({ list: async () => ({ data: [], error: null }) });
    createServiceRoleClient.mockReturnValue({ storage: s.storage, from: fakeTables().from });
    await cleanupDeletedLessonFiles(COURSE);
    expect(s.bucket.list).toHaveBeenCalledWith(`lessons/${COURSE}`, expect.anything());
  });

  // S14 (QA T-121): el objeto del bloque borrado se borra en el momento, no queda esperando al barrido.
  it("cleanupDeletedBlockFile(ruta): borra ese objeto primero, aunque no haya retiradas pendientes", async () => {
    const s = fakeStorage();
    createServiceRoleClient.mockReturnValue({ storage: s.storage, from: fakeTables({ pending: [] }).from });
    await cleanupDeletedBlockFile(PATH);
    expect(s.bucket.remove.mock.calls[0]?.[0]).toEqual([PATH]);
  });

  it("cleanupDeletedBlockFile(null) (texto o video): no borra objetos, solo barre", async () => {
    const s = fakeStorage();
    const t = fakeTables({ pending: [OLD] });
    createServiceRoleClient.mockReturnValue({ storage: s.storage, from: t.from });
    await cleanupDeletedBlockFile(null);
    expect(s.bucket.remove.mock.calls.flatMap((c) => c[0] as string[])).toEqual([OLD]);
  });

  it("nunca lanza, aunque el cliente de servicio no se pueda crear", async () => {
    createServiceRoleClient.mockImplementation(() => {
      throw new Error("sin clave");
    });
    await expect(cleanupDeletedLessonFiles(COURSE, [LESSON])).resolves.toBeUndefined();
  });
});

describe("getOwnerLessonFileRedirect (ruta de la duena, T-121)", () => {
  beforeEach(() => createServiceRoleClient.mockReset());

  const IMG = PATH.replace(".pdf", ".png");
  function service(block: unknown, error: unknown = null) {
    const s = fakeStorage();
    const filters: [string, unknown][] = [];
    let cols = "";
    const b = {
      select: (c: string) => ((cols = c), b),
      eq: (c: string, v: unknown) => (filters.push([c, v]), b),
      maybeSingle: async () => ({ data: block, error }),
    };
    createServiceRoleClient.mockReturnValue({ from: vi.fn(() => b), storage: s.storage });
    return { s, filters, cols: () => cols };
  }

  it("pdf o imagen de la leccion y del curso: URL firmada de 60 s para ver en linea", async () => {
    for (const [type, path] of [["pdf", PATH], ["image", IMG]] as const) {
      const { s, filters, cols } = service({ id: BLOCK, course_id: COURSE, lesson_id: LESSON, type, file_path: path });
      expect(await getOwnerLessonFileRedirect(COURSE, LESSON, BLOCK)).toBe(SIGNED_READ);
      expect(s.bucket.createSignedUrl).toHaveBeenCalledWith(path, READ_URL_TTL_SECONDS);
      expect(filters).toEqual([["id", BLOCK], ["course_id", COURSE]]);
      expect(cols()).not.toMatch(/\*/);
    }
  });

  it.each([
    ["inexistente u otro curso", null],
    ["de otra leccion", { lesson_id: OTHER_LESSON, type: "pdf", file_path: PATH }],
    ["texto", { lesson_id: LESSON, type: "text", file_path: null }],
    ["video", { lesson_id: LESSON, type: "video", file_path: null }],
    ["sin archivo", { lesson_id: LESSON, type: "pdf", file_path: null }],
    ["ruta de otra leccion", { lesson_id: LESSON, type: "pdf", file_path: PATH.replace(LESSON, OTHER_LESSON) }],
  ])("%s: null sin firmar", async (_n, block) => {
    const { s } = service(block ? { id: BLOCK, course_id: COURSE, ...block } : null);
    expect(await getOwnerLessonFileRedirect(COURSE, LESSON, BLOCK)).toBeNull();
    expect(s.bucket.createSignedUrl).not.toHaveBeenCalled();
  });

  it("ids que no son uuid: null sin tocar la base", async () => {
    expect(await getOwnerLessonFileRedirect(COURSE, LESSON, "x")).toBeNull();
    expect(createServiceRoleClient).not.toHaveBeenCalled();
  });

  it("error de la base: lanza sin el mensaje del motor", async () => {
    service(null, { code: "XX000", message: "relation secreta" });
    await expect(getOwnerLessonFileRedirect(COURSE, LESSON, BLOCK)).rejects.toThrow(/XX000/);
    await expect(getOwnerLessonFileRedirect(COURSE, LESSON, BLOCK)).rejects.not.toThrow(/secreta/);
  });
});

describe("sweepRetiredLessonFiles: borra los objetos de rutas retiradas y los marca", () => {
  beforeEach(() => {
    createServiceRoleClient.mockReset();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("lee solo las pendientes (sin marca), las mas viejas primero y hasta el limite; borra y marca", async () => {
    const s = fakeStorage();
    const t = fakeTables({ pending: [PATH, OLD, `lessons/${COURSE}/${LESSON}/${UUID_B}.png`] });
    createServiceRoleClient.mockReturnValue({ storage: s.storage, from: t.from });
    expect(await sweepRetiredLessonFiles(2)).toBe(2);
    expect(t.reads[0]).toEqual([["is", "object_removed_at", null], ["order", "retired_at", null], ["limit", "", 2]]);
    expect(s.bucket.remove).toHaveBeenCalledWith([PATH, OLD]);
    expect(t.marks[0].filters).toEqual([["in", "path", [PATH, OLD]], ["is", "object_removed_at", null]]);
  });

  it("si Storage falla no marca nada (siguen pendientes) y no lanza", async () => {
    const s = fakeStorage({ remove: async () => ({ data: null, error: { message: "down" } }) });
    const t = fakeTables({ pending: [PATH] });
    createServiceRoleClient.mockReturnValue({ storage: s.storage, from: t.from });
    expect(await sweepRetiredLessonFiles(10)).toBe(0);
    expect(t.marks).toHaveLength(0);
  });

  it("nada pendiente: 0 sin tocar Storage; error de lectura: 0 sin tocar Storage", async () => {
    for (const opts of [{ pending: [] }, { failRead: true }]) {
      const s = fakeStorage();
      createServiceRoleClient.mockReturnValue({ storage: s.storage, from: fakeTables(opts).from });
      expect(await sweepRetiredLessonFiles(10)).toBe(0);
      expect(s.bucket.remove).not.toHaveBeenCalled();
    }
  });

  it("un limite fuera de rango se acota (1..1000)", async () => {
    const s = fakeStorage();
    const t = fakeTables({ pending: [PATH] });
    createServiceRoleClient.mockReturnValue({ storage: s.storage, from: t.from });
    await sweepRetiredLessonFiles(0);
    await sweepRetiredLessonFiles(1e9);
    expect(t.reads.map((r) => r.find((f) => f[0] === "limit")![2])).toEqual([1, 1000]);
  });
});

/** Cliente de service_role para la ruta: bloque y curso por tabla, Storage firmado. */
function fakeRouteService(block: Result, course: Result = { data: { pdf_download_enabled: false }, error: null }) {
  const s = fakeStorage();
  const selects: Record<string, string> = {};
  const from = vi.fn((table: string) => {
    const b = {
      select: (cols: string) => ((selects[table] = cols), b),
      eq: () => b,
      maybeSingle: async () => (table === "lesson_blocks" ? block : course),
    };
    return b;
  });
  return { client: { from, storage: s.storage }, bucket: s.bucket, from, selects };
}

const ACCESS = { lessonId: LESSON, courseId: COURSE, hasAccess: true, userId: USER };
const PDF_BLOCK = { lesson_id: LESSON, type: "pdf", file_path: PATH, file_name: "Apunte de casas.pdf" };

describe("getLessonBlockRedirect", () => {
  let rpc: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    getLessonAccess.mockReset();
    createServiceRoleClient.mockReset();
    rpc = vi.fn(async () => ({ data: true, error: null }));
    createClient.mockReset().mockResolvedValue({ rpc });
  });

  it("con acceso: firma 60 s para abrir en linea (sin download)", async () => {
    getLessonAccess.mockResolvedValue(ACCESS);
    const svc = fakeRouteService({ data: PDF_BLOCK, error: null });
    createServiceRoleClient.mockReturnValue(svc.client);
    expect(await getLessonBlockRedirect(LESSON, BLOCK, false)).toBe(SIGNED_READ);
    expect(rpc).toHaveBeenCalledWith("can_read_lesson_blocks", { p_course_id: COURSE, p_lesson_id: LESSON });
    expect(svc.bucket.createSignedUrl).toHaveBeenCalledWith(PATH, 60);
    expect(svc.from).not.toHaveBeenCalledWith("courses");
  });

  it("descarga con el curso que lo permite: firma con el nombre para mostrar", async () => {
    getLessonAccess.mockResolvedValue(ACCESS);
    const svc = fakeRouteService({ data: PDF_BLOCK, error: null }, { data: { pdf_download_enabled: true }, error: null });
    createServiceRoleClient.mockReturnValue(svc.client);
    expect(new URL((await getLessonBlockRedirect(LESSON, BLOCK, true))!).searchParams.get("download")).toBe("Apunte de casas.pdf");
    expect(svc.bucket.createSignedUrl).toHaveBeenCalledWith(PATH, 60);
    expect(svc.selects.courses).toBe("pdf_download_enabled");
  });

  it("B2 · descarga con storage-js real: el nombre con acentos llega decodificado una sola vez y la firma no cambia", async () => {
    getLessonAccess.mockResolvedValue(ACCESS);
    const tables = fakeRouteService({ data: { ...PDF_BLOCK, file_name: "Pere Puiggros - PLUTÓN.pdf" }, error: null }, { data: { pdf_download_enabled: true }, error: null });
    const fakeFetch = vi.fn(async () => Response.json({ signedURL: `/object/sign/${LESSON_FILES_BUCKET}/${PATH}?token=t.firma` }));
    createServiceRoleClient.mockReturnValue(realStorageClient(fakeFetch, tables.from));
    const location = new URL((await getLessonBlockRedirect(LESSON, BLOCK, true))!);
    expect(location.searchParams.get("download")).toBe("Pere Puiggros - PLUTÓN.pdf");
    expect(location.searchParams.get("token")).toBe("t.firma");
    expect(location.origin).toBe(SUPABASE);
    // El pedido de firma no lleva el nombre: `download` no forma parte de la firma (ADR-019).
    const [, init] = fakeFetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(String(init.body)).not.toContain("download");
  });

  it("B2 · un nombre con &, +, # y % no inyecta parametros: un solo token y download exacto", async () => {
    getLessonAccess.mockResolvedValue(ACCESS);
    const name = "a+b&token=x#y%z.pdf";
    const tables = fakeRouteService({ data: { ...PDF_BLOCK, file_name: name }, error: null }, { data: { pdf_download_enabled: true }, error: null });
    const fakeFetch = vi.fn(async () => Response.json({ signedURL: `/object/sign/${LESSON_FILES_BUCKET}/${PATH}?token=t.firma` }));
    createServiceRoleClient.mockReturnValue(realStorageClient(fakeFetch, tables.from));
    const location = new URL((await getLessonBlockRedirect(LESSON, BLOCK, true))!);
    expect(location.searchParams.getAll("token")).toEqual(["t.firma"]);
    expect(location.searchParams.getAll("download")).toEqual([name]);
    expect(location.hash).toBe("");
  });

  it("B2 · abrir (sin descarga) con storage-js real: la URL no lleva download", async () => {
    getLessonAccess.mockResolvedValue(ACCESS);
    const tables = fakeRouteService({ data: PDF_BLOCK, error: null });
    const fakeFetch = vi.fn(async () => Response.json({ signedURL: `/object/sign/${LESSON_FILES_BUCKET}/${PATH}?token=t` }));
    createServiceRoleClient.mockReturnValue(realStorageClient(fakeFetch, tables.from));
    const location = new URL((await getLessonBlockRedirect(LESSON, BLOCK, false))!);
    expect(location.searchParams.has("download")).toBe(false);
  });

  it("descarga con el curso que no lo permite (o sin fila): null, sin firmar", async () => {
    for (const course of [{ data: { pdf_download_enabled: false }, error: null }, { data: null, error: null }]) {
      getLessonAccess.mockResolvedValue(ACCESS);
      const svc = fakeRouteService({ data: PDF_BLOCK, error: null }, course);
      createServiceRoleClient.mockReturnValue(svc.client);
      expect(await getLessonBlockRedirect(LESSON, BLOCK, true)).toBeNull();
      expect(svc.bucket.createSignedUrl).not.toHaveBeenCalled();
    }
  });

  it("sin acceso o leccion invisible: null sin crear service_role ni preguntar la regla", async () => {
    for (const access of [null, { ...ACCESS, hasAccess: false }]) {
      getLessonAccess.mockResolvedValue(access);
      expect(await getLessonBlockRedirect(LESSON, BLOCK, false)).toBeNull();
    }
    expect(createServiceRoleClient).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("preview sin sesion: null (can_read_lesson_blocks no existe para anon)", async () => {
    getLessonAccess.mockResolvedValue({ ...ACCESS, userId: null });
    expect(await getLessonBlockRedirect(LESSON, BLOCK, false)).toBeNull();
    expect(createServiceRoleClient).not.toHaveBeenCalled();
  });

  it("la regla de lectura de bloques dice que no (preview de curso no legible): null sin service_role", async () => {
    getLessonAccess.mockResolvedValue(ACCESS);
    rpc.mockResolvedValue({ data: false, error: null });
    expect(await getLessonBlockRedirect(LESSON, BLOCK, false)).toBeNull();
    expect(createServiceRoleClient).not.toHaveBeenCalled();
  });

  it("error de la regla: lanza sin el mensaje del motor", async () => {
    getLessonAccess.mockResolvedValue(ACCESS);
    rpc.mockResolvedValue({ data: null, error: { code: "42501", message: "permission denied for function" } });
    const err = (await getLessonBlockRedirect(LESSON, BLOCK, false).catch((e: unknown) => e)) as Error;
    expect(err.message).toContain("42501");
    expect(err.message).not.toContain("permission denied");
  });

  it.each([
    ["inexistente", null],
    ["de otra leccion", { ...PDF_BLOCK, lesson_id: OTHER_LESSON }],
    ["de tipo texto", { ...PDF_BLOCK, type: "text", file_path: null, file_name: null }],
    ["de tipo video", { ...PDF_BLOCK, type: "video", file_path: null, file_name: null }],
    // D3 (QA T-122): con ruta valida, lo unico que los frena es el tipo del bloque.
    ["de tipo texto con una ruta de archivo valida", { ...PDF_BLOCK, type: "text" }],
    ["de tipo video con una ruta de archivo valida", { ...PDF_BLOCK, type: "video" }],
    ["sin archivo", { ...PDF_BLOCK, file_path: null, file_name: null }],
    ["con una ruta de otra leccion (defensa en profundidad del CHECK)", { ...PDF_BLOCK, file_path: `lessons/${COURSE}/${OTHER_LESSON}/${UUID_A}.pdf` }],
  ])("bloque %s: null sin firmar", async (_n, data) => {
    getLessonAccess.mockResolvedValue(ACCESS);
    const svc = fakeRouteService({ data, error: null }, { data: { pdf_download_enabled: true }, error: null });
    createServiceRoleClient.mockReturnValue(svc.client);
    expect(await getLessonBlockRedirect(LESSON, BLOCK, false)).toBeNull();
    expect(await getLessonBlockRedirect(LESSON, BLOCK, true)).toBeNull();
    expect(svc.bucket.createSignedUrl).not.toHaveBeenCalled();
  });

  it("lee del bloque solo lesson_id, type, file_path y file_name", async () => {
    getLessonAccess.mockResolvedValue(ACCESS);
    const svc = fakeRouteService({ data: PDF_BLOCK, error: null });
    createServiceRoleClient.mockReturnValue(svc.client);
    await getLessonBlockRedirect(LESSON, BLOCK, false);
    expect(svc.selects.lesson_blocks).toBe("lesson_id, type, file_path, file_name");
  });

  it("error de la base o de la firma: lanza sin el mensaje del motor", async () => {
    getLessonAccess.mockResolvedValue(ACCESS);
    const svc = fakeRouteService({ data: null, error: { code: "22P02", message: "invalid input syntax" } });
    createServiceRoleClient.mockReturnValue(svc.client);
    const err = (await getLessonBlockRedirect(LESSON, BLOCK, false).catch((e: unknown) => e)) as Error;
    expect(err.message).toContain("22P02");
    expect(err.message).not.toContain("invalid input");

    const svc2 = fakeRouteService({ data: PDF_BLOCK, error: null });
    svc2.bucket.createSignedUrl.mockResolvedValue({ data: null, error: { message: "Object not found" } });
    createServiceRoleClient.mockReturnValue(svc2.client);
    await expect(getLessonBlockRedirect(LESSON, BLOCK, false)).rejects.toThrow();
  });
});

/** Doble de una lectura simple de `lesson_blocks` con service_role: registra columnas y filtros. */
function fakeBlockRead(result: Result) {
  const seen: { select?: string; filters: [string, unknown][] } = { filters: [] };
  const b = {
    select: (cols: string) => ((seen.select = cols), b),
    eq: (c: string, v: unknown) => (seen.filters.push([c, v]), b),
    limit: () => b,
    maybeSingle: async () => result,
  };
  return { client: { from: vi.fn(() => b) }, seen };
}

describe("lecturas de bloque para las acciones de subida (service_role, despues de assertOwnsCourse)", () => {
  beforeEach(() => createServiceRoleClient.mockReset());

  it("getFileBlock filtra por id Y por curso, y trae solo lo que la subida necesita", async () => {
    const row = { id: BLOCK, course_id: COURSE, lesson_id: LESSON, type: "pdf", alt: null, file_path: null, file_name: null, size_bytes: null };
    const f = fakeBlockRead({ data: row, error: null });
    createServiceRoleClient.mockReturnValue(f.client);
    expect(await getFileBlock(COURSE, BLOCK)).toEqual(row);
    expect(f.seen.filters).toEqual([["id", BLOCK], ["course_id", COURSE]]);
    expect(f.seen.select).toBe("id, course_id, lesson_id, type, alt, file_path, file_name, size_bytes");
  });

  it("getFileBlock: inexistente o de otro curso = null; error = lanza sin el mensaje del motor", async () => {
    createServiceRoleClient.mockReturnValue(fakeBlockRead({ data: null, error: null }).client);
    expect(await getFileBlock(COURSE, BLOCK)).toBeNull();
    createServiceRoleClient.mockReturnValue(fakeBlockRead({ data: null, error: { code: "22P02", message: "invalid input" } }).client);
    const err = (await getFileBlock(COURSE, BLOCK).catch((e: unknown) => e)) as Error;
    expect(err.message).toContain("22P02");
    expect(err.message).not.toContain("invalid input");
  });

});
