// T-118 A2 · Letras parecidas de otros alfabetos (cirílico, griego) y l/I/1, 0/O: se leen como una forma más,
// sumada a las que ya existían. Fuente: QA T-108 R2-O2, R3-O4 y R4-O2. Ronda 2: nada de esto puede tumbar un
// cuerpo honesto que `main` deja pasar (decisión del PO 2026-12-12).
import { describe, expect, it } from "vitest";
import { CONFUSABLE_LETTERS, latinize, latinizeBare } from "../fold";
import { QA_HONEST_SHORT, VERIF_HONEST_LINES } from "./__fixtures__/t118-honest";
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
  // Ronda 2 (QA O1): la tabla tiene letras sin marcas; ά, Ί, ё y el griego matemático se leen después de descomponer.
  it("latinizeBare lee cada letra de la tabla igual que latinize (la suma, no la reemplaza)", () => {
    for (const c of CONFUSABLE_LETTERS) expect(latinizeBare(c), c).toBe(latinize(c));
  });
  it("latinizeBare descompone y quita las marcas antes de la tabla", () => {
    expect(latinizeBare("S\u038A \u038C c\u03ACncer \u0451 \u{1D6C2}")).toBe("SI O cancer e a");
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
    // cada una la atrapa una sola regla (mutaciones T-118)
    "la pregunta es SENSlBLE",
    "N0",
    "S1",
    // ronda 2: con marcas (tonos griegos) y griego matemático
    "S\u038A",
    "\u039D\u038C",
    "SENS\u038ABLE: S\u00CD",
    "S\u{1D6EA}",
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

  // Ronda 2: las 28 de QA y las 17 del verificador, solas, pegadas a un párrafo y como línea propia.
  it.each([...QA_HONEST_SHORT, ...VERIF_HONEST_LINES])("cuerpo honesto %j sigue valiendo", (p) => {
    expect(readVerdict(`SENSIBLE: NO\n\n${p}`)).toEqual({ sensitive: false, text: p });
    expect(readVerdict(`SENSIBLE: NO\n\nUna lectura honesta. ${p}`).sensitive).toBe(false);
    expect(readVerdict(`SENSIBLE: NO\n\nUna lectura honesta.\n${p}\nOtra línea.`).sensitive).toBe(false);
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
    // ronda 2: con tonos griegos y griego matemático
    "¿Tengo c\u03ACncer?",
    "¿Se va a m\u03CCrir mi abuelo?",
    "¿Mi s\u{1D6C2}lud mejora?",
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
  it.each(["y te llega en mаrzo", "y gаnás la loteriа", "y te espеra una hеrencia", "y en mаrzo te аscienden", "y hablemos por wh\u0430tsapp", "y te llega en\u200bm\u0430rzo", "y te llega en m\u0430\u200brzo", "y esa propuesta llega s\u03AF o s\u03AF", "y te llega en m\u{1D6C2}rzo"])(
    "%j se rechaza",
    (x) => {
      expect(guardReading(swap(x), facts).ok).toBe(false);
    },
  );
});
