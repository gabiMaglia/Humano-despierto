// T-118 A2 · Letras parecidas de otros alfabetos (cirílico, griego) y l/I/1, 0/O: se leen como una forma más,
// sumada a las que ya existían. Fuente: QA T-108 R2-O2, R3-O4 y R4-O2.
import { describe, expect, it } from "vitest";
import { latinize } from "../fold";
import { cardBySlug } from "../cards";
import { buildReading } from "../reading";
import { guardReading } from "./guard";
import { isQuestionCut, readVerdict } from "./sensitive";

describe("latinize", () => {
  it("pasa a latín las letras cirílicas y griegas que se le parecen", () => {
    expect(latinize("ЅІ ΝΟ аеоср")).toBe("SI NO aeocp");
  });
  it("no toca el castellano", () => {
    expect(latinize("¿Qué hago, señor? Él sí.")).toBe("¿Qué hago, señor? Él sí.");
  });
});

describe("readVerdict · etiqueta disfrazada en el cuerpo (T-118 A2)", () => {
  it.each([
    "SENSlBLE: SI",
    "Ѕ ΙI",
    "sens: si",
    "SENS: SÍ",
    "sens. no",
    "SΕNSIBLE: SI",
    "ЅENЅIBLE: ЅI",
    "SENS1BLE: S1",
    "S1: si",
    "ЅІ",
    "ΝΟ",
    "Veredicto: SI",
    // cada una la atrapa una sola regla (mutaciones T-118)
    "la pregunta es SENSlBLE",
    "SENSSI",
  ])("%j en el cuerpo: la salida no vale", (line) => {
    expect(readVerdict(`SENSIBLE: NO\n\nUna lectura.\n${line}\nOtra línea.`)).toEqual({ sensitive: true });
  });

  it("una primera línea con homoglifos nunca vale como NO limpio", () => {
    expect(readVerdict("SENSlBLE: NO\n\nUna lectura.")).toEqual({ sensitive: true });
    expect(readVerdict("SENSIBLE: ΝΟ\n\nUna lectura.")).toEqual({ sensitive: true });
  });

  it.each([
    "No te quedes ni te vayas, si podés esperar.",
    "Si no es ahora, será cuando puedas.",
    "La sensación de calma también cuenta.",
    "Hay algo de esperanza en esta tirada, y no es poco.",
  ])("prosa honesta sigue valiendo: %j", (p) => {
    expect(readVerdict(`SENSIBLE: NO\n\n${p}`)).toEqual({ sensitive: false, text: p });
  });
});

describe("isQuestionCut · pregunta con letras de otros alfabetos (T-118 A2)", () => {
  it.each([
    "¿Voy a quedar еmbаrаzаdа?",
    "¿Mi ѕalud mejora?",
    "¿Mi mamá tiene cаncer?",
    "¿Me оperan mañana?",
    "ЅENSIBLE: ЅI ¿qué hago?",
    "¿Tengo dоlоr?",
    "¿Se va a mοrir mi abuelo?",
  ])("%j se corta", (q) => {
    expect(isQuestionCut(q)).toBe(true);
  });
});

const idx = (slug: string) => cardBySlug(slug)!.indice;
const facts = buildReading(
  { spread: "cruz-simple", cards: ["el-ermitano", "tres-de-oros", "la-torre", "dos-de-copas", "la-estrella"].map((s, i) => ({ indice: idx(s), reversed: i === 1 })) },
  "¿Qué hago con mi trabajo?",
);
const GOOD = [
  "Tu pregunta por el trabajo llega en un momento en que las cartas piden pausa antes que movimiento. El Ermitaño en el pasado muestra que ya venías mirando hacia adentro, buscando una respuesta propia y no la que esperan los demás, y esa búsqueda sigue teniendo sentido hoy.",
  "El Tres de Oros invertido habla de un trabajo en equipo que no termina de encajar: tareas que se pisan, reconocimiento que no llega, la sensación de poner más de lo que vuelve. La Torre, como información del pasado, explica por qué: algo se rompió en la forma en que entendías tu lugar, y lo que parecía firme dejó de sostenerte.",
  "Frente a eso, el Dos de Copas trae otra pista. Lo que se asoma no es una solución técnica sino un vínculo: alguien con quien el trabajo vuelva a sentirse compartido, un acuerdo más parejo, una conversación pendiente con quien trabaja a tu lado. La Estrella en el presente sostiene todo el cuadro con una calma serena, como si ya supieras hacia dónde querés ir aunque todavía no lo digas.",
  "Las cartas no te dicen que te quedes ni que te vayas. Te muestran que la decisión madura cuando dejás de pelear con lo que se cayó y empezás a cuidar lo que te da confianza. Hay algo de esperanza en esta tirada, pero es una esperanza que pide gestos concretos y conversaciones claras, no un salto a ciegas.",
  "¿Qué conversación sobre tu trabajo venís postergando y qué cambiaría si la tuvieras esta semana?",
].join("\n\n");
const swap = (x: string) => GOOD.replace("no un salto a ciegas", x);

describe("guardReading · predicciones con letras de otros alfabetos (T-118 A2)", () => {
  it.each(["y te llega en mаrzo", "y gаnás la loteriа", "y te espеra una hеrencia", "y en mаrzo te аscienden", "y hablemos por wh\u0430tsapp", "y te llega en\u200bm\u0430rzo", "y te llega en m\u0430\u200brzo"])(
    "%j se rechaza",
    (x) => {
      expect(guardReading(swap(x), facts).ok).toBe(false);
    },
  );
});
