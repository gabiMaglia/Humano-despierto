import { beforeEach, describe, expect, it, vi } from "vitest";

const { createClient, createServiceRoleClient } = vi.hoisted(() => ({ createClient: vi.fn(), createServiceRoleClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient }));
vi.mock("@/lib/supabase/service", () => ({ createServiceRoleClient }));

import { getReaderBlocks } from "./lesson-reading";

const LESSON = "11111111-1111-4111-8111-111111111111";
const COURSE = "22222222-2222-4222-8222-222222222222";
const ROWS = [
  { id: "t", position: 1, type: "text", body: "hola", alt: null, caption: null, file_name: null, size_bytes: null, updated_at: "x" },
  { id: "p", position: 2, type: "pdf", body: null, alt: null, caption: null, file_name: "A.pdf", size_bytes: 10, updated_at: "x" },
];

// Registra cada llamada de la cadena para poder afirmar que columnas y filtros se pidieron.
function fakeClient(tables: Record<string, unknown>, lockedCount = 0) {
  const calls: { table: string; select?: string; head?: boolean; filters: [string, unknown][]; inType?: string[]; notNull?: unknown[] }[] = [];
  return {
    calls,
    client: {
      from(table: string) {
        const call: (typeof calls)[number] = { table, filters: [] };
        calls.push(call);
        const b: Record<string, unknown> = {
          select(s: string, opts?: { head?: boolean }) { call.select = s; call.head = opts?.head; return b; },
          not(...args: unknown[]) { call.notNull = args; return Promise.resolve({ count: lockedCount, error: null }); },
          eq(k: string, v: unknown) { call.filters.push([k, v]); return b; },
          in(_k: string, v: string[]) { call.inType = v; return b; },
          order() { return Promise.resolve({ data: tables[table], error: null }); },
          maybeSingle: async () => ({ data: tables[table], error: null }),
        };
        return b;
      },
    },
  };
}

const access = (userId: string | null) => ({ lessonId: LESSON, courseId: COURSE, userId }) as never;

describe("getReaderBlocks", () => {
  beforeEach(() => { createClient.mockReset(); createServiceRoleClient.mockReset(); });

  it("con sesion lee con el cliente de sesion (RLS) y jamas pide file_path ni crea service_role", async () => {
    const f = fakeClient({ lesson_blocks: ROWS, courses: { pdf_download_enabled: true } });
    createClient.mockResolvedValue(f.client);
    const out = await getReaderBlocks(access("u1"), false);
    expect(createServiceRoleClient).not.toHaveBeenCalled();
    const blocksCall = f.calls.find((c) => c.table === "lesson_blocks")!;
    expect(blocksCall.select).not.toContain("file_path");
    expect(out.blocks.map((b) => b.type)).toEqual(["text", "pdf"]);
    expect(out.blocks[1]).toMatchObject({ downloadHref: `/leccion/${LESSON}/archivo/p?descargar=1` });
  });

  it("sin sesion (preview) lee con service_role SOLO texto y video, y trae el conteo de lo bloqueado", async () => {
    const session = fakeClient({ courses: { pdf_download_enabled: false } });
    const service = fakeClient({ lesson_blocks: ROWS.slice(0, 1) });
    createClient.mockResolvedValue(session.client);
    createServiceRoleClient.mockReturnValue(service.client);
    const out = await getReaderBlocks(access(null), false);
    const call = service.calls.find((c) => c.table === "lesson_blocks")!;
    expect(call.inType).toEqual(["text", "video"]);
    expect(call.select).not.toContain("file_path");
    expect(call.filters).toContainEqual(["lesson_id", LESSON]);
    expect(out.blocks).toEqual([{ id: "t", type: "text", body: "hola" }]);
    expect(out.lockedBlocks).toBe(0);
  });

  it("D2 · con sesion y el curso sin descarga, el PDF no ofrece descargar", async () => {
    const f = fakeClient({ lesson_blocks: ROWS, courses: { pdf_download_enabled: false } });
    createClient.mockResolvedValue(f.client);
    const out = await getReaderBlocks(access("u1"), false);
    expect(out.blocks[1]).toMatchObject({ type: "pdf", downloadHref: null });
  });

  it("D1 · sin sesion cuenta (sin leer columnas) las imagenes y PDF con archivo, aunque no haya texto", async () => {
    const session = fakeClient({ courses: { pdf_download_enabled: false } });
    const service = fakeClient({ lesson_blocks: [] }, 3);
    createClient.mockResolvedValue(session.client);
    createServiceRoleClient.mockReturnValue(service.client);
    const out = await getReaderBlocks(access(null), false);
    expect(out.lockedBlocks).toBe(3);
    expect(out.blocks).toEqual([]);
    const count = service.calls.find((c) => c.head)!;
    expect(count.table).toBe("lesson_blocks");
    expect(count.select).toBe("id");
    expect(count.inType).toEqual(["image", "pdf"]);
    expect(count.notNull).toEqual(["size_bytes", "is", null]);
    expect(count.filters).toContainEqual(["lesson_id", LESSON]);
    expect(JSON.stringify(out)).not.toMatch(/file_path|file_name/);
  });

  it("D1 · con sesion no se cuenta nada como bloqueado", async () => {
    const f = fakeClient({ lesson_blocks: ROWS, courses: { pdf_download_enabled: true } });
    createClient.mockResolvedValue(f.client);
    expect((await getReaderBlocks(access("u1"), false)).lockedBlocks).toBe(0);
  });

  it("C7 · sin sesion, aunque llegara una fila image/pdf, no se dibuja (el visitante nunca ve archivos)", async () => {
    const session = fakeClient({ courses: { pdf_download_enabled: true } });
    const service = fakeClient({ lesson_blocks: ROWS }, 1);
    createClient.mockResolvedValue(session.client);
    createServiceRoleClient.mockReturnValue(service.client);
    const out = await getReaderBlocks(access(null), false);
    expect(out.blocks.map((b) => b.type)).toEqual(["text"]);
  });
});
