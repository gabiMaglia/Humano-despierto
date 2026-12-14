import { beforeEach, describe, expect, it, vi } from "vitest";

const { rateLimitSubject } = vi.hoisted(() => ({ rateLimitSubject: vi.fn() }));
vi.mock("@/lib/server/rate-limit-subject", () => ({ currentRateLimitSubject: rateLimitSubject }));

const lib = vi.hoisted(() => ({
  requireTeacher: vi.fn(),
  assertOwnsCourse: vi.fn(),
  getFileBlock: vi.fn(),
  createLessonUploadUrl: vi.fn(),
  inspectLessonFile: vi.fn(),
  attachBlockFile: vi.fn(),
  removeLessonFiles: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/server/teacher", () => ({ requireTeacher: lib.requireTeacher, assertOwnsCourse: lib.assertOwnsCourse }));
vi.mock("@/lib/server/lesson-files", () => ({
  getFileBlock: lib.getFileBlock,
  createLessonUploadUrl: lib.createLessonUploadUrl,
  inspectLessonFile: lib.inspectLessonFile,
  attachBlockFile: lib.attachBlockFile,
  removeLessonFiles: lib.removeLessonFiles,
}));
// El limitador real abriria un cliente de Supabase; el de memoria alcanza para estas pruebas.
vi.mock("@/lib/supabase/service", () => ({ createServiceRoleClient: vi.fn(() => { throw new Error("sin service_role en este test"); }) }));

import { finalizeBlockUploadAction, requestBlockUploadAction } from "./block-file-actions";
import { UserFacingError } from "@/lib/server/action-error";
import { __resetRateLimiterForTests } from "@/lib/server/rate-limit";
import { GENERIC_PDF_NAME, MAX_LESSON_IMAGE_BYTES, MAX_LESSON_PDF_BYTES, buildLessonFilePath, parseFileId } from "@/lib/validation/lesson-files";
import { objectNameFor } from "@/lib/server/lesson-file-names";

const RETIRED_MESSAGE = "Ese archivo ya no se puede usar en este bloque. Volvé a subirlo.";
const TEACHER = { id: "20000000-0000-4000-8000-00000000000a", role: "teacher" };
const COURSE = "40000000-0000-4000-8000-00000000000a";
const LESSON = "60000000-0000-4000-8000-00000000000a";
const BLOCK = "c1000000-0000-4000-8000-00000000000a";
const OTHER_BLOCK = "c1000000-0000-4000-8000-00000000000b";
const UUID_A = "a1b2c3d4-0000-4000-8000-00000000000a";
const UUID_B = "b1b2c3d4-0000-4000-8000-00000000000b";
// El objeto se llama por un uuid derivado del bloque y del fileId (ronda 2, B1): el de un bloque no es el de otro.
const pathFor = (block: string, fileId: string) => {
  const f = parseFileId(fileId)!;
  return buildLessonFilePath(COURSE, LESSON, objectNameFor(block, f.uuid, f.kind));
};
const PATH = pathFor(BLOCK, `${UUID_A}.pdf`);
const PNG_PATH = pathFor(BLOCK, `${UUID_A}.png`);
const OLD = `lessons/${COURSE}/${LESSON}/${UUID_B}.pdf`;
const UPLOAD_URL = `https://abc.supabase.co/storage/v1/object/upload/sign/lesson-files/${PATH}?token=u`;

const pdfBlock = (over = {}) => ({
  id: BLOCK, course_id: COURSE, lesson_id: LESSON, type: "pdf", alt: null,
  file_path: null as string | null, file_name: null as string | null, size_bytes: null as number | null, ...over,
});
const imageBlock = (over = {}) => pdfBlock({ type: "image", alt: "Rueda zodiacal", ...over });

beforeEach(() => {
  __resetRateLimiterForTests();
  rateLimitSubject.mockResolvedValue({ kind: "user", id: "u-test" });
  for (const fn of Object.values(lib)) fn.mockReset();
  lib.requireTeacher.mockResolvedValue(TEACHER);
  lib.assertOwnsCourse.mockResolvedValue(undefined);
  lib.getFileBlock.mockResolvedValue(pdfBlock());
  lib.createLessonUploadUrl.mockResolvedValue(UPLOAD_URL);
  lib.inspectLessonFile.mockResolvedValue({ ok: true, kind: "pdf", size: 4321 });
  lib.attachBlockFile.mockImplementation(async (a: { fileName: string | null; sizeBytes: number }) => ({ ok: true, fileName: a.fileName, sizeBytes: a.sizeBytes }));
  lib.removeLessonFiles.mockResolvedValue(1);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

const request = (over = {}) =>
  requestBlockUploadAction({ courseId: COURSE, blockId: BLOCK, contentType: "application/pdf", sizeBytes: 1000, ...over });
const finalize = (over = {}) =>
  finalizeBlockUploadAction({ courseId: COURSE, blockId: BLOCK, fileId: `${UUID_A}.pdf`, fileName: "Apunte de casas.pdf", ...over });

describe("requestBlockUploadAction", () => {
  it("dueña y bloque pdf: URL de subida para una ruta que elige el servidor en la carpeta de la leccion del bloque", async () => {
    const r = await request();
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(Object.keys(r).sort()).toEqual(["fileId", "ok", "uploadUrl"]);
    const parsed = parseFileId(r.fileId);
    expect(parsed?.kind).toBe("pdf");
    expect(lib.createLessonUploadUrl).toHaveBeenCalledWith(pathFor(BLOCK, r.fileId));
    expect(lib.assertOwnsCourse).toHaveBeenCalledWith(COURSE, TEACHER.id);
    expect(lib.getFileBlock).toHaveBeenCalledWith(COURSE, BLOCK);
    // Es una credencial de escritura de un objeto suyo; ninguna URL de lectura sale de la accion.
    expect(r.uploadUrl).toContain("/object/upload/sign/");
    expect(JSON.stringify(r)).not.toMatch(/\/object\/sign\//);
  });

  it("cada pedido elige un archivo nuevo", async () => {
    const a = await request();
    const b = await request();
    expect(a.ok && b.ok && a.fileId !== b.fileId).toBe(true);
  });

  it("imagen: la extension sale del tipo declarado", async () => {
    lib.getFileBlock.mockResolvedValue(imageBlock());
    const r = await request({ contentType: "image/webp", sizeBytes: 2000 });
    expect(r.ok && parseFileId(r.fileId)?.kind).toBe("webp");
  });

  it("no dueña: el mensaje de assertOwnsCourse y nada firmado", async () => {
    lib.assertOwnsCourse.mockRejectedValue(new UserFacingError("No autorizado: ese curso no te pertenece."));
    expect(await request()).toEqual({ ok: false, error: "No autorizado: ese curso no te pertenece." });
    expect(lib.getFileBlock).not.toHaveBeenCalled();
    expect(lib.createLessonUploadUrl).not.toHaveBeenCalled();
  });

  it("sin rol docente: rechazado dentro del try, nada firmado", async () => {
    lib.requireTeacher.mockRejectedValue(new UserFacingError("No autorizado: se requiere rol docente."));
    expect(await request()).toEqual({ ok: false, error: "No autorizado: se requiere rol docente." });
    expect(lib.createLessonUploadUrl).not.toHaveBeenCalled();
  });

  it("bloque inexistente o de otro curso (getFileBlock filtra por curso): rechazado", async () => {
    lib.getFileBlock.mockResolvedValue(null);
    const r = await request();
    expect(r.ok).toBe(false);
    expect(lib.createLessonUploadUrl).not.toHaveBeenCalled();
  });

  it.each([
    ["bloque de texto", pdfBlock({ type: "text" }), "application/pdf"],
    ["bloque de video", pdfBlock({ type: "video" }), "application/pdf"],
    ["pdf declarando una imagen", pdfBlock(), "image/png"],
    ["imagen declarando un pdf", imageBlock(), "application/pdf"],
    ["svg", imageBlock(), "image/svg+xml"],
    ["tipo vacio", pdfBlock(), ""],
  ])("tipo no admitido: %s", async (_n, block, contentType) => {
    lib.getFileBlock.mockResolvedValue(block);
    const r = await request({ contentType });
    expect(r).toEqual({ ok: false, error: expect.stringMatching(/tipo de archivo/i) });
    expect(lib.createLessonUploadUrl).not.toHaveBeenCalled();
  });

  it("topes: PDF de 25 MiB pasa y de 25 MiB + 1 no; imagen de 5 MiB + 1 no", async () => {
    expect((await request({ sizeBytes: MAX_LESSON_PDF_BYTES })).ok).toBe(true);
    expect(await request({ sizeBytes: MAX_LESSON_PDF_BYTES + 1 })).toEqual({ ok: false, error: expect.stringMatching(/25 MB/) });
    lib.getFileBlock.mockResolvedValue(imageBlock());
    expect(await request({ contentType: "image/png", sizeBytes: MAX_LESSON_IMAGE_BYTES + 1 })).toEqual({ ok: false, error: expect.stringMatching(/5 MB/) });
  });

  it("imagen sin descripcion: se pide antes (el CHECK de 0083 exige alt con archivo)", async () => {
    lib.getFileBlock.mockResolvedValue(imageBlock({ alt: "   " }));
    const r = await request({ contentType: "image/png" });
    expect(r).toEqual({ ok: false, error: expect.stringMatching(/descripción/) });
    expect(lib.createLessonUploadUrl).not.toHaveBeenCalled();
  });

  it.each([
    ["courseId no uuid", { courseId: "x" }],
    ["blockId no uuid", { blockId: `${BLOCK}' or 1=1` }],
    ["tamaño 0", { sizeBytes: 0 }],
    ["tamaño negativo", { sizeBytes: -5 }],
    ["tamaño fraccionario", { sizeBytes: 1.5 }],
    ["tamaño como texto", { sizeBytes: "1000" }],
  ])("entrada invalida (%s): rechazada sin tocar sesion ni base", async (_n, over) => {
    const r = await request(over);
    expect(r.ok).toBe(false);
    expect(lib.requireTeacher).not.toHaveBeenCalled();
  });

  it("un fallo inesperado (firmar) sale por actionError, sin el detalle", async () => {
    lib.createLessonUploadUrl.mockRejectedValue(new Error("No se pudo firmar la subida (bucket not found)"));
    const r = await request();
    expect(r).toEqual({ ok: false, error: "No se pudo preparar la subida." });
  });
});

describe("finalizeBlockUploadAction", () => {
  it("PDF valido: verifica en Storage y recien entonces escribe ruta, nombre saneado y tamaño real", async () => {
    const r = await finalize({ fileName: "C:\\Escritorio\\Curso_Astrologia_Nivel2.pdf" });
    expect(r).toEqual({ ok: true, fileName: "Curso Astrologia Nivel2.pdf", sizeBytes: 4321 });
    expect(lib.inspectLessonFile).toHaveBeenCalledWith(PATH, "pdf");
    expect(lib.attachBlockFile).toHaveBeenCalledWith({
      blockId: BLOCK, courseId: COURSE, previousPath: null, path: PATH,
      fileName: "Curso Astrologia Nivel2.pdf", sizeBytes: 4321,
    });
    expect(lib.removeLessonFiles).not.toHaveBeenCalled();
    expect(JSON.stringify(r)).not.toMatch(/lessons\/|https?:/);
  });

  it("reemplazo: pasa la ruta anterior para que attachBlockFile la borre despues de escribir", async () => {
    lib.getFileBlock.mockResolvedValue(pdfBlock({ file_path: OLD, file_name: "Viejo.pdf", size_bytes: 10 }));
    await finalize();
    expect(lib.attachBlockFile).toHaveBeenCalledWith(expect.objectContaining({ previousPath: OLD, path: PATH }));
  });

  it("imagen: sin nombre para mostrar", async () => {
    lib.getFileBlock.mockResolvedValue(imageBlock());
    lib.inspectLessonFile.mockResolvedValue({ ok: true, kind: "png", size: 900 });
    const r = await finalize({ fileId: `${UUID_A}.png`, fileName: "foto.png" });
    expect(r).toEqual({ ok: true, fileName: null, sizeBytes: 900 });
    expect(lib.attachBlockFile).toHaveBeenCalledWith(expect.objectContaining({ fileName: null, path: PNG_PATH }));
  });

  it("sin nombre o con un nombre que parece un localizador: generico, nunca falla", async () => {
    expect(await finalize({ fileName: undefined })).toEqual({ ok: true, fileName: GENERIC_PDF_NAME, sizeBytes: 4321 });
    expect(await finalize({ fileName: "1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlb.pdf" })).toEqual({ ok: true, fileName: GENERIC_PDF_NAME, sizeBytes: 4321 });
  });

  it.each([
    ["signature", /no es un PDF/],
    ["mime", /no es un PDF/],
    ["too_big", /25 MB/],
    ["empty", /vacío/],
  ])("verificacion fallida (%s): borra el objeto y el bloque queda como estaba", async (reason, msg) => {
    lib.inspectLessonFile.mockResolvedValue({ ok: false, reason });
    const r = await finalize();
    expect(r).toEqual({ ok: false, error: expect.stringMatching(msg) });
    expect(lib.removeLessonFiles).toHaveBeenCalledWith([PATH]);
    expect(lib.attachBlockFile).not.toHaveBeenCalled();
  });

  it("objeto que nunca se subio: mensaje para reintentar, nada que borrar ni escribir", async () => {
    lib.inspectLessonFile.mockResolvedValue({ ok: false, reason: "missing" });
    expect(await finalize()).toEqual({ ok: false, error: expect.stringMatching(/subido/) });
    expect(lib.removeLessonFiles).not.toHaveBeenCalled();
    expect(lib.attachBlockFile).not.toHaveBeenCalled();
  });

  it("confirmar dos veces el mismo archivo: idempotente, sin verificar ni borrar el archivo vigente", async () => {
    lib.getFileBlock.mockResolvedValue(pdfBlock({ file_path: PATH, file_name: "Apunte.pdf", size_bytes: 77 }));
    expect(await finalize()).toEqual({ ok: true, fileName: "Apunte.pdf", sizeBytes: 77 });
    expect(lib.inspectLessonFile).not.toHaveBeenCalled();
    expect(lib.removeLessonFiles).not.toHaveBeenCalled();
  });

  it("B1 · el fileId pedido para un bloque no alcanza el objeto de otro: cada bloque tiene su espacio de nombres", async () => {
    const pedido = await request();
    expect(pedido.ok).toBe(true);
    if (!pedido.ok) return;
    const subido = lib.createLessonUploadUrl.mock.calls[0][0] as string;
    lib.getFileBlock.mockResolvedValue(pdfBlock({ id: OTHER_BLOCK }));
    await finalize({ blockId: OTHER_BLOCK, fileId: pedido.fileId });
    const inspeccionado = lib.inspectLessonFile.mock.calls[0][0] as string;
    expect(inspeccionado).not.toBe(subido);
    expect(inspeccionado).toBe(pathFor(OTHER_BLOCK, pedido.fileId));
  });

  it("B1 · caso del verificador: confirmar F en un bloque sin alt no toca Storage (ni el objeto que otro bloque adjunta)", async () => {
    lib.getFileBlock.mockResolvedValue(imageBlock({ id: OTHER_BLOCK, alt: null }));
    const r = await finalize({ blockId: OTHER_BLOCK, fileId: `${UUID_A}.png` });
    expect(r).toEqual({ ok: false, error: expect.stringMatching(/descripción/) });
    expect(lib.removeLessonFiles).not.toHaveBeenCalled();
    expect(lib.inspectLessonFile).not.toHaveBeenCalled();
  });

  it("extension que no corresponde al bloque (png en un pdf): rechazado sin tocar Storage", async () => {
    const r = await finalize({ fileId: `${UUID_A}.png` });
    expect(r).toEqual({ ok: false, error: expect.stringMatching(/tipo de archivo/i) });
    expect(lib.inspectLessonFile).not.toHaveBeenCalled();
    expect(lib.removeLessonFiles).not.toHaveBeenCalled();
  });

  it("B1 · doble confirmacion del mismo bloque, la segunda falla por red al leer: no borra el objeto que la primera adjunto", async () => {
    lib.inspectLessonFile.mockRejectedValue(new Error("No se pudo leer el archivo subido (HTTP 503)"));
    expect(await finalize()).toEqual({ ok: false, error: "No se pudo guardar el archivo." });
    expect(lib.removeLessonFiles).not.toHaveBeenCalled();
  });

  it("B1 · carrera perdida (otra confirmacion cambio el bloque): avisa y no borra nada (el barrido de la carpeta lo recoge)", async () => {
    lib.attachBlockFile.mockResolvedValue({ ok: false, reason: "conflict" });
    expect(await finalize()).toEqual({ ok: false, error: expect.stringMatching(/cambió/) });
    expect(lib.removeLessonFiles).not.toHaveBeenCalled();
  });

  it("el indice unico gano (taken): no borra el objeto", async () => {
    lib.attachBlockFile.mockResolvedValue({ ok: false, reason: "taken" });
    expect((await finalize()).ok).toBe(false);
    expect(lib.removeLessonFiles).not.toHaveBeenCalled();
  });

  it("B1 · error de la base al escribir: actionError y no borra (pudo haber quedado escrito)", async () => {
    lib.attachBlockFile.mockRejectedValue(new Error("No se pudo guardar el archivo en el bloque (23514)"));
    expect(await finalize()).toEqual({ ok: false, error: "No se pudo guardar el archivo." });
    expect(lib.removeLessonFiles).not.toHaveBeenCalled();
  });

  // D4 (ronda 3). El cierre vive en la base (0084: una ruta retirada no vuelve a adjuntarse; rojo
  // reproducido en supabase/tests/lesson-file-retired.test.mjs). Aca, lo que la accion hace con eso.
  const T0 = pathFor(BLOCK, `${UUID_A}.pdf`);
  const T1 = pathFor(BLOCK, `${UUID_B}.pdf`);

  // T-121: la base rechaza con 55000 y attachBlockFile lo devuelve como `retired`; la docente lee que
  // tiene que volver a subir el archivo (antes leia el generico).
  it("D4 · reintento de F0 con el bloque ya en T1: verifica T0, la base rechaza (ruta retirada), pide volver a subir y no borra ni T0 ni T1", async () => {
    lib.getFileBlock.mockResolvedValue(pdfBlock({ file_path: T1, file_name: "Nuevo.pdf", size_bytes: 9 }));
    lib.attachBlockFile.mockResolvedValue({ ok: false, reason: "retired" });
    expect(await finalize({ fileId: `${UUID_A}.pdf` })).toEqual({ ok: false, error: RETIRED_MESSAGE });
    expect(lib.attachBlockFile).toHaveBeenCalledWith(expect.objectContaining({ previousPath: T1, path: T0 }));
    expect(lib.removeLessonFiles).not.toHaveBeenCalled();
  });

  it("D4 · continuacion: con el bloque en T1, volver a confirmar F0 no toma el atajo (inspecciona T0) y no queda ok", async () => {
    lib.getFileBlock.mockResolvedValue(pdfBlock({ file_path: T1, file_name: "Nuevo.pdf", size_bytes: 9 }));
    lib.inspectLessonFile.mockResolvedValue({ ok: true, kind: "pdf", size: 10 });
    lib.attachBlockFile.mockResolvedValue({ ok: false, reason: "retired" });
    const r = await finalize({ fileId: `${UUID_A}.pdf` });
    expect(lib.inspectLessonFile).toHaveBeenCalledWith(T0, "pdf");
    expect(r).toEqual({ ok: false, error: RETIRED_MESSAGE });
    expect(lib.removeLessonFiles).not.toHaveBeenCalled();
  });

  it("M1 · un nombre de mas de 1000 caracteres o que no es texto no hace fallar la confirmacion", async () => {
    expect(await finalize({ fileName: `${"Clase ".repeat(400)}.pdf` })).toEqual({ ok: true, fileName: expect.stringMatching(/^Clase .*\.pdf$/), sizeBytes: 4321 });
    expect(await finalize({ fileName: 42 })).toEqual({ ok: true, fileName: GENERIC_PDF_NAME, sizeBytes: 4321 });
    expect(await finalize({ fileName: { a: 1 } })).toEqual({ ok: true, fileName: GENERIC_PDF_NAME, sizeBytes: 4321 });
  });

  it("no dueña: rechazada antes de leer el bloque o Storage", async () => {
    lib.assertOwnsCourse.mockRejectedValue(new UserFacingError("No autorizado: ese curso no te pertenece."));
    expect(await finalize()).toEqual({ ok: false, error: "No autorizado: ese curso no te pertenece." });
    expect(lib.getFileBlock).not.toHaveBeenCalled();
    expect(lib.inspectLessonFile).not.toHaveBeenCalled();
    expect(lib.removeLessonFiles).not.toHaveBeenCalled();
  });

  it.each([
    ["fileId con ruta", { fileId: `../${UUID_A}.pdf` }],
    ["fileId que no es uuid", { fileId: "documento.pdf" }],
    ["fileId con extension no admitida", { fileId: `${UUID_A}.svg` }],
    ["blockId no uuid", { blockId: "x" }],
  ])("entrada invalida (%s): rechazada sin tocar nada", async (_n, over) => {
    expect((await finalize(over)).ok).toBe(false);
    expect(lib.requireTeacher).not.toHaveBeenCalled();
    expect(lib.removeLessonFiles).not.toHaveBeenCalled();
  });
});
