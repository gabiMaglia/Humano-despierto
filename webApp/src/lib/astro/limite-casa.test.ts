import { describe, expect, it } from "vitest";
import { computeChart, type ChartFacts } from "./chart";
import { LIMITE_CASA_GRADOS, cercaDelLimite } from "./limite-casa";

const BA = { lat: -34.60372, lon: -58.38159 };
const base = computeChart({ utc: new Date("1990-03-15T17:30:00Z"), ...BA, houseSystem: "placidus", hasTime: true });

// Cúspides conocidas de signo entero y Sol en una longitud dada, para controlar la distancia al límite.
function conSol(lon: number, cusps: number[], system: "placidus" | "whole_sign" = "placidus"): ChartFacts {
  const house = cusps.findIndex((c, i) => ((lon - c + 360) % 360) < (((cusps[(i + 1) % 12]! - c) + 360) % 360)) + 1;
  return {
    ...base,
    houses: { system, cusps, fallback: false },
    bodies: [{ ...base.bodies[0]!, lon, house }],
  };
}
const CUSPS = Array.from({ length: 12 }, (_, i) => 10 + i * 30);

describe("cercaDelLimite", () => {
  it("el umbral es de 5 grados", () => expect(LIMITE_CASA_GRADOS).toBe(5));

  it("dentro del umbral: devuelve casa actual, siguiente y distancia", () => {
    const r = cercaDelLimite(conSol(37, CUSPS));
    expect(r.get("sol")).toEqual({ casa: 1, siguiente: 2, grados: 3 });
  });

  it("justo en el umbral cuenta; apenas más lejos no", () => {
    expect(cercaDelLimite(conSol(35, CUSPS)).get("sol")).toBeDefined();
    expect(cercaDelLimite(conSol(34.99, CUSPS)).get("sol")).toBeUndefined();
  });

  it("fuera del umbral no señala", () => {
    expect(cercaDelLimite(conSol(20, CUSPS)).size).toBe(0);
  });

  it("recién entrado a su casa (sobre la cúspide propia) no señala", () => {
    expect(cercaDelLimite(conSol(10, CUSPS)).size).toBe(0);
  });

  it("cruce de 360: la casa 12 con cúspide 1 en 2 grados de Aries", () => {
    const cusps = [2, ...Array.from({ length: 11 }, (_, i) => 32 + i * 30)];
    const r = cercaDelLimite(conSol(358, cusps));
    expect(r.get("sol")).toEqual({ casa: 12, siguiente: 1, grados: 4 });
  });

  it("signo entero: nunca señala, aunque esté a un grado de la cúspide", () => {
    expect(cercaDelLimite(conSol(39, CUSPS, "whole_sign")).size).toBe(0);
  });

  it("sin hora: no hay casas ni señal", () => {
    const sin = computeChart({ utc: new Date("1990-03-15T15:00:00Z"), ...BA, houseSystem: "placidus", hasTime: false });
    expect(cercaDelLimite(sin).size).toBe(0);
  });

  it("carta real: coincide con una cuenta a mano sobre las cúspides", () => {
    const r = cercaDelLimite(base);
    for (const b of base.bodies) {
      const d = (base.houses!.cusps[b.house! % 12]! - b.lon + 360) % 360;
      expect(r.has(b.id)).toBe(d <= 5);
    }
  });
});
