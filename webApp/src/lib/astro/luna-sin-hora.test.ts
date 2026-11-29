import { describe, expect, it } from "vitest";
import { computeChart } from "./chart";
import { FRANJAS, FRANJA_IDS, describirLuna, lunaDelDia, signosEntre } from "./luna-sin-hora";
import { MakeTime } from "astronomy-engine";
import { apparentLongitude } from "./ephemeris";
import { localDayHours, utcFromOffset } from "./time";
import { formatDegree, signOf } from "./zodiac";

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

  // Referencia independiente del motor: la Luna de astronomy-engine en las medianoches locales reales,
  // escritas a mano (no derivadas de la misma función que se prueba).
  const lunaEn = (iso: string) => apparentLongitude("luna", MakeTime(new Date(iso)));
  const sinHoraEn = (date: string, tz: string, noonOffset: number, lat: number, lon: number) =>
    computeChart({ utc: utcFromOffset(date, "12:00", noonOffset), lat, lon, houseSystem: "placidus", hasTime: false, localHours: localDayHours(date, tz, noonOffset) });

  it("Madrid 31/10/1999 (25 h): a las 00:00 la Luna estaba en Cáncer, así que ese día cambió de signo", () => {
    expect(signOf(lunaEn("1999-10-30T22:00:00Z"))).toBe("cancer");
    expect(formatDegree(lunaEn("1999-10-30T22:00:00Z"))).toBe("29°32′");
    const f = sinHoraEn("1999-10-31", "Europe/Madrid", 3600, 40.4168, -3.7038);
    expect(f.moonDay!.dia.desde).toBeCloseTo(lunaEn("1999-10-30T22:00:00Z"), 6);
    expect(f.moonDay!.dia.hasta).toBeCloseTo(lunaEn("1999-10-31T23:00:00Z"), 6);
    expect(describirLuna(f.moonDay!.dia).signos).toEqual(["cancer", "leo"]);
    expect(describirLuna(f.moonDay!.madrugada).cambiaDeSigno).toBe(true);
    expect(f.flags.moonSignUncertain).toBe(true);
  });

  it("Nueva York 01/11/2026 (25 h): el día va de la medianoche de verano a la de invierno", () => {
    const f = sinHoraEn("2026-11-01", "America/New_York", -18000, 40.7128, -74.006);
    expect(f.moonDay!.dia.desde).toBeCloseTo(lunaEn("2026-11-01T04:00:00Z"), 6);
    expect(f.moonDay!.dia.hasta).toBeCloseTo(lunaEn("2026-11-02T05:00:00Z"), 6);
    const cambia = signOf(lunaEn("2026-11-01T04:00:00Z")) !== signOf(lunaEn("2026-11-02T05:00:00Z"));
    expect(f.flags.moonSignUncertain).toBe(cambia);
    expect(describirLuna(f.moonDay!.dia).cambiaDeSigno).toBe(cambia);
  });

  it("Madrid 01/04/1979 (23 h): no dice que la Luna cambió de signo", () => {
    expect(signOf(lunaEn("1979-03-31T23:00:00Z"))).toBe(signOf(lunaEn("1979-04-01T22:00:00Z")));
    const f = sinHoraEn("1979-04-01", "Europe/Madrid", 7200, 40.4168, -3.7038);
    expect(f.moonDay!.dia.hasta).toBeCloseTo(lunaEn("1979-04-01T22:00:00Z"), 6);
    expect(describirLuna(f.moonDay!.dia).cambiaDeSigno).toBe(false);
    expect(f.flags.moonSignUncertain).toBe(false);
  });

  it("el aviso y el margen se calculan con la misma referencia (30 días normales en Buenos Aires)", () => {
    for (let d = 1; d <= 30; d++) {
      const date = `1990-06-${String(d).padStart(2, "0")}`;
      const f = sinHoraEn(date, "America/Argentina/Buenos_Aires", -10800, BA.lat, BA.lon);
      const ref = signOf(lunaEn(`${date}T03:00:00Z`)) !== signOf(lunaEn(new Date(Date.parse(`${date}T03:00:00Z`) + 86_400_000).toISOString()));
      expect(f.flags.moonSignUncertain).toBe(ref);
      expect(signOf(f.moonDay!.dia.desde) !== signOf(f.moonDay!.dia.hasta)).toBe(ref);
    }
  });
});
