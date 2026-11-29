import { describe, expect, it } from "vitest";
import fixture from "@/components/carta-natal/__fixtures__/carta-1990-03-15.json";
import { ASPECTS, findAspects } from "./aspects";
import { computeChart } from "./chart";
import {
  DEFAULT_ORBS, ORB_MAX, ORB_MIN, ORBES_KEY, aspectsFor, clampOrb, esDeLosDelSitio, parseOrbs, readOrbs, writeOrbs,
  type Orbs,
} from "./orbes";

// Carta de prueba del proyecto (T-110): 15/03/1990 14:30 en Buenos Aires (UTC−3).
const carta = computeChart({ utc: new Date("1990-03-15T17:30:00Z"), lat: -34.60372, lon: -58.38159, houseSystem: "placidus", hasTime: true });
const sinHora = computeChart({ utc: new Date("1990-03-15T15:00:00Z"), lat: -34.60372, lon: -58.38159, houseSystem: "placidus", hasTime: false });

function memoria(inicial: Record<string, string> = {}) {
  const datos = { ...inicial };
  return { getItem: (k: string) => datos[k] ?? null, setItem: (k: string, v: string) => { datos[k] = v; }, datos };
}
const rota = { getItem: () => { throw new Error("bloqueado"); }, setItem: () => { throw new Error("bloqueado"); } };

describe("orbes editables (T-117)", () => {
  it("los valores del sitio son los de hoy y quedan dentro de los límites", () => {
    expect(DEFAULT_ORBS).toEqual({ conjuncion: 8, sextil: 4, cuadratura: 5, trigono: 5, oposicion: 8 });
    expect(DEFAULT_ORBS).toEqual(Object.fromEntries(ASPECTS.map((a) => [a.id, a.orb])));
    expect([ORB_MIN, ORB_MAX]).toEqual([0, 12]);
  });

  it("no regresión: con los valores del sitio la carta conocida tiene exactamente los aspectos de antes", () => {
    expect(carta.aspects).toEqual(fixture.aspects);
    expect(aspectsFor(carta, DEFAULT_ORBS)).toEqual(fixture.aspects);
    expect(aspectsFor(sinHora, DEFAULT_ORBS)).toEqual(sinHora.aspects);
  });

  it("findAspects sin orbes usa los del sitio", () => {
    const pts = [{ id: "sol", lon: 10, speed: 1 }, { id: "marte", lon: 18, speed: 0.5 }] as const;
    expect(findAspects(pts)).toEqual(findAspects(pts, DEFAULT_ORBS));
  });

  it("abrir un orbe suma aspectos y cerrarlo a 0 deja solo los exactos", () => {
    const amplio: Orbs = { conjuncion: 12, sextil: 12, cuadratura: 12, trigono: 12, oposicion: 12 };
    const mas = aspectsFor(carta, amplio);
    expect(mas.length).toBeGreaterThan(fixture.aspects.length);
    for (const a of mas) expect(a.orb).toBeLessThanOrEqual(12);
    const cero: Orbs = { conjuncion: 0, sextil: 0, cuadratura: 0, trigono: 0, oposicion: 0 };
    expect(aspectsFor(carta, cero)).toEqual([]);
    const pts = [{ id: "sol", lon: 10, speed: 1 }, { id: "marte", lon: 70.5, speed: 0.5 }] as const;
    expect(findAspects(pts, { ...DEFAULT_ORBS, sextil: 0.5 }).map((a) => a.type)).toEqual(["sextil"]);
    expect(findAspects(pts, { ...DEFAULT_ORBS, sextil: 0.4 })).toEqual([]);
  });

  it("solo cambia el tipo tocado", () => {
    const soloTrigono = aspectsFor(carta, { ...DEFAULT_ORBS, trigono: 0 });
    expect(soloTrigono.some((a) => a.type === "trigono")).toBe(false);
    expect(soloTrigono).toEqual(fixture.aspects.filter((a) => a.type !== "trigono"));
  });

  it("clampOrb respeta 0 a 12 y descarta lo que no es número", () => {
    expect(clampOrb(-1)).toBe(0);
    expect(clampOrb(13)).toBe(12);
    expect(clampOrb(7.3)).toBe(7.5);
    expect(clampOrb(Number.NaN)).toBeNull();
  });

  it("esDeLosDelSitio", () => {
    expect(esDeLosDelSitio(DEFAULT_ORBS)).toBe(true);
    expect(esDeLosDelSitio({ ...DEFAULT_ORBS, sextil: 6 })).toBe(false);
  });

  it("parseOrbs: solo acepta un objeto completo y en rango", () => {
    expect(parseOrbs(JSON.stringify({ ...DEFAULT_ORBS, sextil: 6 }))).toEqual({ ...DEFAULT_ORBS, sextil: 6 });
    expect(parseOrbs(null)).toBeNull();
    expect(parseOrbs("no es json")).toBeNull();
    expect(parseOrbs(JSON.stringify({ sextil: 6 }))).toBeNull();
    expect(parseOrbs(JSON.stringify({ ...DEFAULT_ORBS, sextil: 40 }))).toBeNull();
    expect(parseOrbs(JSON.stringify({ ...DEFAULT_ORBS, sextil: "6" }))).toBeNull();
    expect(parseOrbs(JSON.stringify([1, 2]))).toBeNull();
  });

  it("se recuerda en el navegador y sobrevive a un storage bloqueado", () => {
    const s = memoria();
    expect(readOrbs(s)).toBeNull();
    expect(writeOrbs({ ...DEFAULT_ORBS, oposicion: 10 }, s)).toBe(true);
    expect(s.datos[ORBES_KEY]).toBeDefined();
    expect(readOrbs(s)).toEqual({ ...DEFAULT_ORBS, oposicion: 10 });
    expect(readOrbs(rota)).toBeNull();
    expect(writeOrbs(DEFAULT_ORBS, rota)).toBe(false);
    expect(readOrbs(null)).toBeNull();
  });
});
