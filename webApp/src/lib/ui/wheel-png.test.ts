import { describe, expect, it } from "vitest";
import { NOMBRE_ARCHIVO_RUEDA, tamanioPng } from "./wheel-png";

describe("descarga de la rueda", () => {
  it("el nombre del archivo es fijo y no lleva datos de la persona", () => {
    expect(NOMBRE_ARCHIVO_RUEDA).toBe("carta-natal.png");
    expect(NOMBRE_ARCHIVO_RUEDA).not.toMatch(/\d/);
  });

  it("el PNG sale al doble de la rueda, con tope para pantallas enormes", () => {
    expect(tamanioPng(600, 2)).toBe(1200);
    expect(tamanioPng(600, 10)).toBe(2400);
  });
});
