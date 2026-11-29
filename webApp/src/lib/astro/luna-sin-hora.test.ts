import { describe, expect, it } from "vitest";
import { computeChart } from "./chart";
import { FRANJAS, FRANJA_IDS, describirLuna, lunaDelDia, signosEntre } from "./luna-sin-hora";
import { signOf } from "./zodiac";

const BA = { lat: -34.60372, lon: -58.38159 };
// Una Luna de juguete que avanza 0,5° por hora desde 20° de Aries a medianoche.
const lineal = (hora: number) => 20 + hora * 0.5;

describe("Luna sin hora: margen del día y franjas (T-117)", () => {
  it("las franjas cubren el día sin huecos, en orden", () => {
    expect(FRANJA_IDS).toEqual(["dia", "madrugada", "manana", "tarde", "noche"]);
    const partes = FRANJA_IDS.filter((f) => f !== "dia").map((f) => FRANJAS[f]);
    expect(partes[0]!.desde).toBe(0);
    for (let i = 1; i < partes.length; i++) expect(partes[i]!.desde).toBe(partes[i - 1]!.hasta);
    expect(partes.at(-1)!.hasta).toBe(24);
    expect(FRANJAS.dia).toMatchObject({ desde: 0, hasta: 24 });
  });

  it("lunaDelDia toma la longitud al principio y al final de cada franja", () => {
    const d = lunaDelDia(lineal);
    expect(d.dia).toEqual({ desde: 20, hasta: 32 });
    expect(d.madrugada).toEqual({ desde: 20, hasta: 23 });
    expect(d.manana).toEqual({ desde: 23, hasta: 26 });
    expect(d.tarde).toEqual({ desde: 26, hasta: 29 });
    expect(d.noche).toEqual({ desde: 29, hasta: 32 });
  });

  it("signosEntre recorre el cambio de signo, también por 0° de Aries", () => {
    expect(signosEntre(20, 29)).toEqual(["aries"]);
    expect(signosEntre(20, 32)).toEqual(["aries", "tauro"]);
    expect(signosEntre(355, 8)).toEqual(["piscis", "aries"]);
  });

  it("describirLuna dice desde dónde hasta dónde y si cambia de signo", () => {
    expect(describirLuna({ desde: 20, hasta: 29 })).toEqual({ desde: "20°00′ de Aries", hasta: "29°00′ de Aries", signos: ["aries"], cambiaDeSigno: false });
    expect(describirLuna({ desde: 20, hasta: 32 })).toMatchObject({ hasta: "2°00′ de Tauro", cambiaDeSigno: true });
  });

  it("computeChart: sin hora trae el margen de la Luna; con hora no", () => {
    const conHora = computeChart({ utc: new Date("1990-03-15T17:30:00Z"), ...BA, houseSystem: "placidus", hasTime: true });
    expect(conHora.moonDay).toBeNull();
    const sinHora = computeChart({ utc: new Date("1990-03-15T15:00:00Z"), ...BA, houseSystem: "placidus", hasTime: false });
    const m = sinHora.moonDay!;
    const luna = sinHora.bodies.find((b) => b.id === "luna")!.lon;
    // El mediodía (la Luna que muestra la carta) cae en el borde entre mañana y tarde.
    expect(m.manana.hasta).toBeCloseTo(luna, 6);
    expect(m.tarde.desde).toBeCloseTo(luna, 6);
    const avance = ((m.dia.hasta - m.dia.desde) % 360 + 360) % 360;
    expect(avance).toBeGreaterThan(11);
    expect(avance).toBeLessThan(16);
  });

  it("el margen coincide con el aviso de cambio de signo que ya existía", () => {
    for (let d = 0; d < 30; d++) {
      const f = computeChart({ utc: new Date(Date.UTC(1990, 5, 1 + d, 15)), ...BA, houseSystem: "placidus", hasTime: false });
      expect(signOf(f.moonDay!.dia.desde) !== signOf(f.moonDay!.dia.hasta)).toBe(f.flags.moonSignUncertain);
    }
  });
});
