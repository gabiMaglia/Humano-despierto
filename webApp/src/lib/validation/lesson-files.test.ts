import { describe, expect, it } from "vitest";
import { hasLocator } from "@/lib/validation/locator.mjs";
import {
  GENERIC_PDF_NAME,
  LESSON_FILES_BUCKET,
  MAX_LESSON_IMAGE_BYTES,
  MAX_LESSON_PDF_BYTES,
  buildLessonFilePath,
  detectLessonFileKind,
  isLessonFilePath,
  kindForUpload,
  maxBytesFor,
  newFileId,
  parseFileId,
  sanitizePdfFileName,
} from "./lesson-files";

const COURSE = "40000000-0000-4000-8000-00000000000a";
const LESSON = "60000000-0000-4000-8000-00000000000a";
const OTHER = "60000000-0000-4000-8000-00000000000b";
const UUID = "a1b2c3d4-0000-4000-8000-00000000000a";

const bytes = (...b: number[]) => new Uint8Array(b);
const ascii = (s: string) => new TextEncoder().encode(s);

describe("topes y bucket (diseño §8; plan gratuito: 50 MB por archivo)", () => {
  it("PDF 25 MiB, imagen 5 MiB, bucket lesson-files", () => {
    expect(MAX_LESSON_PDF_BYTES).toBe(25 * 1024 * 1024);
    expect(MAX_LESSON_IMAGE_BYTES).toBe(5 * 1024 * 1024);
    expect(LESSON_FILES_BUCKET).toBe("lesson-files");
    expect(maxBytesFor("pdf")).toBe(MAX_LESSON_PDF_BYTES);
    for (const k of ["jpg", "png", "webp"] as const) expect(maxBytesFor(k)).toBe(MAX_LESSON_IMAGE_BYTES);
  });
});

describe("kindForUpload: el tipo declarado tiene que corresponder al bloque", () => {
  it("pdf solo acepta application/pdf", () => {
    expect(kindForUpload("pdf", "application/pdf")).toBe("pdf");
    expect(kindForUpload("pdf", "image/png")).toBeNull();
  });
  it("image acepta jpeg, png y webp; no pdf ni svg", () => {
    expect(kindForUpload("image", "image/jpeg")).toBe("jpg");
    expect(kindForUpload("image", "image/png")).toBe("png");
    expect(kindForUpload("image", "image/webp")).toBe("webp");
    expect(kindForUpload("image", "application/pdf")).toBeNull();
    expect(kindForUpload("image", "image/svg+xml")).toBeNull();
  });
  it("texto y video no suben archivo; un tipo vacio o inventado no pasa", () => {
    expect(kindForUpload("text", "application/pdf")).toBeNull();
    expect(kindForUpload("video", "image/png")).toBeNull();
    expect(kindForUpload("pdf", "")).toBeNull();
    expect(kindForUpload("pdf", "application/pdf; charset=binary")).toBeNull();
    expect(kindForUpload("pdf", "text/html")).toBeNull();
  });
});

describe("detectLessonFileKind: por los bytes, nunca por lo declarado", () => {
  it("%PDF- al comienzo es pdf", () => {
    expect(detectLessonFileKind(ascii("%PDF-1.7\n"))).toBe("pdf");
  });
  it("imagenes por su firma", () => {
    expect(detectLessonFileKind(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe("jpg");
    expect(detectLessonFileKind(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe("png");
    expect(detectLessonFileKind(ascii("RIFF\0\0\0\0WEBPVP8 "))).toBe("webp");
  });
  it("HTML, un PDF corrido de lugar, %PDF sin guion, vacio: null", () => {
    expect(detectLessonFileKind(ascii("<html><script>"))).toBeNull();
    expect(detectLessonFileKind(ascii(" %PDF-1.7"))).toBeNull();
    expect(detectLessonFileKind(ascii("%PDF1.7"))).toBeNull();
    expect(detectLessonFileKind(new Uint8Array())).toBeNull();
  });
});

describe("fileId y ruta", () => {
  it("newFileId arma <uuid>.<ext> y parseFileId lo desarma", () => {
    expect(newFileId("pdf", UUID)).toBe(`${UUID}.pdf`);
    expect(parseFileId(`${UUID}.webp`)).toEqual({ uuid: UUID, kind: "webp" });
  });
  it("newFileId sin uuid usa uno aleatorio con forma valida", () => {
    expect(parseFileId(newFileId("png"))).not.toBeNull();
  });
  it("parseFileId rechaza todo lo que no sea exactamente <uuid>.<ext admitida>", () => {
    for (const bad of [
      `${UUID}.svg`,
      `${UUID}.PDF`,
      `${UUID.toUpperCase()}.pdf`,
      `../${UUID}.pdf`,
      `x/${UUID}.pdf`,
      `${UUID}.pdf\n`,
      `${UUID}`,
      "documento.pdf",
      "",
    ]) {
      expect(parseFileId(bad), bad).toBeNull();
    }
  });
  it("buildLessonFilePath espeja el CHECK de 0084", () => {
    const path = buildLessonFilePath(COURSE, LESSON, `${UUID}.pdf`);
    expect(path).toBe(`lessons/${COURSE}/${LESSON}/${UUID}.pdf`);
    expect(isLessonFilePath(path)).toBe(true);
    expect(isLessonFilePath(path, COURSE, LESSON)).toBe(true);
    expect(isLessonFilePath(path, COURSE, OTHER)).toBe(false);
  });
  it("isLessonFilePath rechaza rutas fuera de lessons/ o con forma rara", () => {
    expect(isLessonFilePath(`covers/${COURSE}/${UUID}.png`)).toBe(false);
    expect(isLessonFilePath(`lessons/${COURSE}/${LESSON}/x/${UUID}.pdf`)).toBe(false);
    expect(isLessonFilePath(`lessons/${COURSE}/${LESSON}/${UUID}.exe`)).toBe(false);
    expect(isLessonFilePath(null)).toBe(false);
  });
});

describe("sanitizePdfFileName: nunca falla, y lo que devuelve pasa el CHECK de localizadores", () => {
  const casos: [string, unknown, string][] = [
    ["nombre comun", "Apunte de casas.pdf", "Apunte de casas.pdf"],
    ["acentos y eñe se conservan", "Año 1 · Lección única.PDF", "Año 1 · Lección única.pdf"],
    ["sin extension: se agrega .pdf", "Tarot mayor", "Tarot mayor.pdf"],
    ["guiones bajos pasan a espacios (y el token largo desaparece)", "Curso_Astrologia_Nivel2_Final.pdf", "Curso Astrologia Nivel2 Final.pdf"],
    ["ruta de Windows: queda el nombre", "C:\\Users\\duena\\Escritorio\\Clase 3.pdf", "Clase 3.pdf"],
    ["ruta Unix: queda el nombre", "/home/duena/Clase 4.pdf", "Clase 4.pdf"],
    ["espacios repetidos y en los bordes", "   Clase    5   .pdf  ", "Clase 5.pdf"],
    ["control, cero ancho y bidi se van", "Cla\u0000se\u200b 6\u202e.pdf", "Clase 6.pdf"],
    ["token opaco de 25+ con las tres clases: generico", "1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlb.pdf", GENERIC_PDF_NAME],
    ["un host con www: generico", "www.ejemplo.pdf", GENERIC_PDF_NAME],
    ["vacio", "", GENERIC_PDF_NAME],
    ["solo la extension", ".pdf", GENERIC_PDF_NAME],
    ["solo puntos y espacios", " . . ", GENERIC_PDF_NAME],
    ["no es texto", 42, GENERIC_PDF_NAME],
    ["undefined", undefined, GENERIC_PDF_NAME],
    ["M2 · surrogate suelto: se quita", "\uD800Clase 7\uDC00.pdf", "Clase 7.pdf"],
    ["M2 · solo marcas combinantes: generico", "\u0301\u0301.pdf", GENERIC_PDF_NAME],
    ["M2 · solo signos, sin letra ni numero: generico", "— · —.pdf", GENERIC_PDF_NAME],
    ["M2 · una letra con su acento combinante se conserva", "Lecci\u006F\u0301n.pdf", "Lección.pdf"],
    ["M1 · nombre de mas de 1000 caracteres: se corta", `${"Tarot ".repeat(300)}.pdf`, `${"Tarot ".repeat(20).trim()}.pdf`],
  ];
  it.each(casos)("%s", (_n, raw, esperado) => {
    expect(sanitizePdfFileName(raw)).toBe(esperado);
  });

  it("un nombre larguisimo se corta y entra en los 200 caracteres de la columna", () => {
    const out = sanitizePdfFileName(`${"Clase de astrologia ".repeat(40)}.pdf`);
    expect(Array.from(out).length).toBeLessThanOrEqual(200);
    expect(out.endsWith(".pdf")).toBe(true);
    expect(out).not.toMatch(/ \.pdf$/);
  });

  it("ninguna salida tiene forma de localizador ni barras", () => {
    for (const [, raw] of casos) {
      const out = sanitizePdfFileName(raw);
      expect(hasLocator(out), out).toBe(false);
      expect(out).not.toMatch(/[\\/]/);
    }
  });
});
