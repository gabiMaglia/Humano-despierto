import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { SIGNS, SIGN_IDS } from "./zodiac";
import { CREDITO_FIGURAS, SIGN_IMAGES } from "./imagenes";

const publico = (src: string) => join(process.cwd(), "public", src);

// Cabecera de un WebP con alfa (VP8X): ancho y alto menos uno en 3 bytes cada uno.
function medidas(ruta: string) {
  const b = readFileSync(ruta);
  expect(b.toString("ascii", 0, 4)).toBe("RIFF");
  expect(b.toString("ascii", 8, 12)).toBe("WEBP");
  expect(b.toString("ascii", 12, 16)).toBe("VP8X");
  expect(b[20]! & 0x10, "debe llevar canal alfa").toBe(0x10);
  return { width: b.readUIntLE(24, 3) + 1, height: b.readUIntLE(27, 3) + 1 };
}

describe("T-109 · figuras de los signos", () => {
  it("hay una figura por cada signo, ni más ni menos", () => {
    expect(Object.keys(SIGN_IMAGES).sort()).toEqual([...SIGN_IDS].sort());
  });

  it.each(SIGN_IDS)("%s: el archivo existe, es WebP con alfa y sus medidas son las declaradas", (id) => {
    const img = SIGN_IMAGES[id];
    expect(img.src).toBe(`/astro/signos/${id}.webp`);
    expect(existsSync(publico(img.src))).toBe(true);
    expect(medidas(publico(img.src))).toEqual({ width: img.width, height: img.height });
  });

  it.each(SIGN_IDS)("%s: pesa lo razonable para una cabecera", (id) => {
    const kb = readFileSync(publico(SIGN_IMAGES[id].src)).length / 1024;
    expect(kb).toBeLessThan(120);
  });

  it.each(SIGN_IDS)("%s: el texto alternativo dice qué es, de quién y de qué año", (id) => {
    const { alt } = SIGN_IMAGES[id];
    expect(alt).toContain(SIGNS[id].nombre);
    expect(alt).toContain("Hevelius");
    expect(alt).toContain("1690");
  });

  it("el crédito nombra autor, obra, año y dominio público", () => {
    expect(CREDITO_FIGURAS).toBe("Johannes Hevelius, “Firmamentum Sobiescianum” (1690), dominio público");
  });
});
