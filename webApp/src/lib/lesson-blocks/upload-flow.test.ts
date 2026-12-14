import { describe, expect, it, vi } from "vitest";
import { precheckFile, putToSignedUrl, runBlockUpload, UPLOAD_NETWORK_ERROR, type UploadDeps } from "./upload-flow";
import { MAX_LESSON_IMAGE_BYTES, MAX_LESSON_PDF_BYTES } from "@/lib/validation/lesson-files";

const COURSE = "40000000-0000-4000-8000-00000000000a";
const BLOCK = "c1000000-0000-4000-8000-00000000000a";
const URL_UP = "https://abc.supabase.co/storage/v1/object/upload/sign/lesson-files/lessons/a/b/c.pdf?token=u";
const FILE_ID = "a1b2c3d4-0000-4000-8000-00000000000a.pdf";

const file = (name: string, type: string, size = 10) => new File([new Uint8Array(size)], name, { type });

function deps(over: Partial<UploadDeps> = {}): UploadDeps {
  return {
    request: vi.fn(async () => ({ ok: true as const, uploadUrl: URL_UP, fileId: FILE_ID })),
    put: vi.fn(async () => ({ ok: true })),
    finalize: vi.fn(async () => ({ ok: true as const, fileName: "Apunte.pdf", sizeBytes: 10 })),
    ...over,
  };
}

describe("precheckFile: avisa antes de subir, en lenguaje claro", () => {
  it("pdf", () => {
    expect(precheckFile("pdf", file("a.pdf", "application/pdf"))).toBeNull();
    expect(precheckFile("pdf", file("a.docx", "application/vnd.openxmlformats"))).toBe("Elegí un archivo PDF.");
    expect(precheckFile("pdf", { type: "application/pdf", size: MAX_LESSON_PDF_BYTES + 1 })).toBe("El PDF pesa más de 25 MB.");
    expect(precheckFile("pdf", { type: "application/pdf", size: 0 })).toBe("El archivo está vacío.");
  });

  it("imagen", () => {
    for (const type of ["image/jpeg", "image/png", "image/webp"]) expect(precheckFile("image", file("x", type))).toBeNull();
    expect(precheckFile("image", file("x.svg", "image/svg+xml"))).toBe("La imagen tiene que ser JPG, PNG o WEBP.");
    expect(precheckFile("image", file("x.pdf", "application/pdf"))).toBe("La imagen tiene que ser JPG, PNG o WEBP.");
    expect(precheckFile("image", { type: "image/png", size: MAX_LESSON_IMAGE_BYTES + 1 })).toBe("La imagen pesa más de 5 MB.");
  });
});

describe("runBlockUpload: pedir, subir directo a Storage, confirmar", () => {
  it("camino feliz: etapas en orden y los datos exactos en cada paso", async () => {
    const d = deps();
    const stages: string[] = [];
    const f = file("Apunte de casas.pdf", "application/pdf", 1234);
    const r = await runBlockUpload({ courseId: COURSE, blockId: BLOCK, blockType: "pdf", file: f }, d, (s) => stages.push(s));
    expect(r).toEqual({ ok: true });
    expect(stages).toEqual(["preparing", "uploading", "verifying", "done"]);
    expect(d.request).toHaveBeenCalledWith({ courseId: COURSE, blockId: BLOCK, contentType: "application/pdf", sizeBytes: 1234 });
    expect(d.put).toHaveBeenCalledWith(URL_UP, f);
    expect(d.finalize).toHaveBeenCalledWith({ courseId: COURSE, blockId: BLOCK, fileId: FILE_ID, fileName: "Apunte de casas.pdf" });
  });

  it("archivo inválido: ni siquiera pide la subida", async () => {
    const d = deps();
    const r = await runBlockUpload({ courseId: COURSE, blockId: BLOCK, blockType: "pdf", file: file("a.png", "image/png") }, d, () => {});
    expect(r).toEqual({ ok: false, error: "Elegí un archivo PDF." });
    expect(d.request).not.toHaveBeenCalled();
  });

  it("el servidor rechaza el pedido (p. ej. imagen sin descripción): su mensaje, sin subir", async () => {
    const d = deps({ request: vi.fn(async () => ({ ok: false as const, error: "Escribí la descripción de la imagen antes de subirla." })) });
    const r = await runBlockUpload({ courseId: COURSE, blockId: BLOCK, blockType: "image", file: file("a.png", "image/png") }, d, () => {});
    expect(r).toEqual({ ok: false, error: "Escribí la descripción de la imagen antes de subirla." });
    expect(d.put).not.toHaveBeenCalled();
  });

  it("la subida a Storage falla (HTTP o red): mensaje de conexión, sin confirmar", async () => {
    for (const put of [vi.fn(async () => ({ ok: false })), vi.fn(async () => Promise.reject(new TypeError("Failed to fetch")))]) {
      const d = deps({ put });
      const r = await runBlockUpload({ courseId: COURSE, blockId: BLOCK, blockType: "pdf", file: file("a.pdf", "application/pdf") }, d, () => {});
      expect(r).toEqual({ ok: false, error: UPLOAD_NETWORK_ERROR });
      expect(d.finalize).not.toHaveBeenCalled();
    }
  });

  it("la confirmación rechaza (firma, ruta retirada): el mensaje del servidor llega tal cual", async () => {
    const msg = "Ese archivo ya no se puede usar en este bloque. Volvé a subirlo.";
    const d = deps({ finalize: vi.fn(async () => ({ ok: false as const, error: msg })) });
    const stages: string[] = [];
    const r = await runBlockUpload({ courseId: COURSE, blockId: BLOCK, blockType: "pdf", file: file("a.pdf", "application/pdf") }, d, (s) => stages.push(s));
    expect(r).toEqual({ ok: false, error: msg });
    expect(stages.at(-1)).toBe("error");
  });

  it("una acción que lanza (red caída): mensaje de conexión, nunca el texto de la excepción", async () => {
    const d = deps({ request: vi.fn(async () => Promise.reject(new Error("fetch failed: ECONNRESET"))) });
    const r = await runBlockUpload({ courseId: COURSE, blockId: BLOCK, blockType: "pdf", file: file("a.pdf", "application/pdf") }, d, () => {});
    expect(r).toEqual({ ok: false, error: UPLOAD_NETWORK_ERROR });
  });
});

describe("putToSignedUrl", () => {
  it("PUT con el archivo, su content-type y x-upsert: false (contrato de ADR-019)", async () => {
    const fetchImpl = vi.fn(async () => new Response(null, { status: 200 }));
    const f = file("a.pdf", "application/pdf");
    expect(await putToSignedUrl(URL_UP, f, fetchImpl as unknown as typeof fetch)).toEqual({ ok: true });
    expect(fetchImpl).toHaveBeenCalledWith(URL_UP, {
      method: "PUT",
      body: f,
      headers: { "content-type": "application/pdf", "x-upsert": "false" },
    });
  });

  it("respuesta de error: ok false", async () => {
    const fetchImpl = vi.fn(async () => new Response(null, { status: 400 }));
    expect(await putToSignedUrl(URL_UP, file("a.pdf", "application/pdf"), fetchImpl as unknown as typeof fetch)).toEqual({ ok: false });
  });
});
