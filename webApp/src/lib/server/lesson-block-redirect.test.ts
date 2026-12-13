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

import { getLessonBlockRedirect } from "./lesson-files";

const COURSE = "40000000-0000-4000-8000-00000000000a";
const LESSON = "60000000-0000-4000-8000-00000000000a";
const OTHER = "60000000-0000-4000-8000-00000000000b";
const BLOCK = "c1000000-0000-4000-8000-00000000000a";
const UUID = "a1b2c3d4-0000-4000-8000-00000000000a";
const PDF_PATH = `lessons/${COURSE}/${LESSON}/${UUID}.pdf`;
const PNG_PATH = `lessons/${COURSE}/${LESSON}/${UUID}.png`;
const ACCESS = { lessonId: LESSON, courseId: COURSE, hasAccess: true, userId: "u1" };
const PDF = { lesson_id: LESSON, type: "pdf", file_path: PDF_PATH, file_name: "Apunte.pdf" };
const IMAGE = { lesson_id: LESSON, type: "image", file_path: PNG_PATH, file_name: null };

function service(block: unknown, downloadEnabled = false) {
  const createSignedUrl = vi.fn(async (path: string) => ({ data: { signedUrl: `https://x.supabase.co/sign/${path}?token=t` }, error: null }));
  const selects: Record<string, string> = {};
  const from = vi.fn((table: string) => {
    const b = {
      select: (c: string) => ((selects[table] = c), b),
      eq: () => b,
      maybeSingle: async () => ({ data: table === "lesson_blocks" ? block : { pdf_download_enabled: downloadEnabled }, error: null }),
    };
    return b;
  });
  const client = { from, storage: { from: () => ({ createSignedUrl }) } };
  createServiceRoleClient.mockReturnValue(client);
  return { createSignedUrl, selects, from };
}

describe("getLessonBlockRedirect", () => {
  let rpc: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    getLessonAccess.mockReset().mockResolvedValue(ACCESS);
    createServiceRoleClient.mockReset();
    rpc = vi.fn(async () => ({ data: true, error: null }));
    createClient.mockReset().mockResolvedValue({ rpc });
  });

  it("pdf: firma 60 s y abre en linea", async () => {
    const s = service(PDF);
    expect(await getLessonBlockRedirect(LESSON, BLOCK, false)).toContain(PDF_PATH);
    expect(s.createSignedUrl).toHaveBeenCalledWith(PDF_PATH, 60);
    expect(rpc).toHaveBeenCalledWith("can_read_lesson_blocks", { p_course_id: COURSE, p_lesson_id: LESSON });
  });

  it("imagen: firma 60 s", async () => {
    const s = service(IMAGE);
    expect(await getLessonBlockRedirect(LESSON, BLOCK, false)).toContain(PNG_PATH);
    expect(s.createSignedUrl).toHaveBeenCalledWith(PNG_PATH, 60);
  });

  it("?descargar=1 solo aplica a pdf: en una imagen es null, sin firmar", async () => {
    const s = service(IMAGE, true);
    expect(await getLessonBlockRedirect(LESSON, BLOCK, true)).toBeNull();
    expect(s.createSignedUrl).not.toHaveBeenCalled();
  });

  it("pdf con descarga: nombre para mostrar, solo si el curso lo permite", async () => {
    service(PDF, true);
    const url = new URL((await getLessonBlockRedirect(LESSON, BLOCK, true))!);
    expect(url.searchParams.get("download")).toBe("Apunte.pdf");
    service(PDF, false);
    expect(await getLessonBlockRedirect(LESSON, BLOCK, true)).toBeNull();
  });

  it("sin acceso, sin sesion o regla en falso: null antes de crear service_role", async () => {
    getLessonAccess.mockResolvedValue(null);
    expect(await getLessonBlockRedirect(LESSON, BLOCK, false)).toBeNull();
    getLessonAccess.mockResolvedValue({ ...ACCESS, hasAccess: false });
    expect(await getLessonBlockRedirect(LESSON, BLOCK, false)).toBeNull();
    getLessonAccess.mockResolvedValue({ ...ACCESS, userId: null });
    expect(await getLessonBlockRedirect(LESSON, BLOCK, false)).toBeNull();
    getLessonAccess.mockResolvedValue(ACCESS);
    rpc.mockResolvedValue({ data: false, error: null });
    expect(await getLessonBlockRedirect(LESSON, BLOCK, false)).toBeNull();
    expect(createServiceRoleClient).not.toHaveBeenCalled();
  });

  it.each([
    ["inexistente", null],
    ["de otra leccion", { ...PDF, lesson_id: OTHER }],
    ["de tipo texto", { lesson_id: LESSON, type: "text", file_path: null, file_name: null }],
    ["de tipo video", { lesson_id: LESSON, type: "video", file_path: null, file_name: null }],
    ["de tipo texto con ruta valida", { lesson_id: LESSON, type: "text", file_path: PDF_PATH, file_name: null }],
    ["de tipo video con ruta valida", { lesson_id: LESSON, type: "video", file_path: PDF_PATH, file_name: null }],
    ["sin archivo", { ...IMAGE, file_path: null }],
    ["con ruta de otra leccion", { ...IMAGE, file_path: `lessons/${COURSE}/${OTHER}/${UUID}.png` }],
  ])("bloque %s: null sin firmar", async (_n, block) => {
    const s = service(block, true);
    expect(await getLessonBlockRedirect(LESSON, BLOCK, false)).toBeNull();
    expect(s.createSignedUrl).not.toHaveBeenCalled();
  });

  it("lee del bloque solo las columnas necesarias", async () => {
    const s = service(IMAGE);
    await getLessonBlockRedirect(LESSON, BLOCK, false);
    expect(s.selects.lesson_blocks).toBe("lesson_id, type, file_path, file_name");
  });

  it("error de la regla: lanza sin el mensaje del motor", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "42501", message: "permission denied" } });
    const err = (await getLessonBlockRedirect(LESSON, BLOCK, false).catch((e: unknown) => e)) as Error;
    expect(err.message).toContain("42501");
    expect(err.message).not.toContain("permission denied");
  });
});
