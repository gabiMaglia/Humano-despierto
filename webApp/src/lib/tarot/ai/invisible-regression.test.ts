// T-108 ronda 4 · Un invisible entre dos palabras clave no puede dejar pasar lo que `dev` rechaza: la
// guarda evalúa la salida con los invisibles cambiados por espacio y también quitados.
import { describe, expect, it } from "vitest";
import { cardBySlug } from "../cards";
import { buildReading } from "../reading";
import { guardReading } from "./guard";
import { readVerdict } from "./sensitive";

const idx = (slug: string) => cardBySlug(slug)!.indice;
const facts = buildReading(
  { spread: "cruz-simple", cards: ["el-ermitano", "tres-de-oros", "la-torre", "dos-de-copas", "la-estrella"].map((s, i) => ({ indice: idx(s), reversed: i === 1 })) },
  "¿Qué hago con mi trabajo?",
);

const P1 =
  "Tu pregunta por el trabajo llega en un momento en que las cartas piden pausa antes que movimiento. El Ermitaño en el pasado muestra que ya venías mirando hacia adentro, buscando una respuesta propia y no la que esperan los demás, y esa búsqueda sigue teniendo sentido hoy.";
const P2 =
  "El Tres de Oros invertido habla de un trabajo en equipo que no termina de encajar: tareas que se pisan, reconocimiento que no llega, la sensación de poner más de lo que vuelve. La Torre, como información del pasado, explica por qué: algo se rompió en la forma en que entendías tu lugar, y lo que parecía firme dejó de sostenerte.";
const P3 =
  "Frente a eso, el Dos de Copas trae otra pista. Lo que se asoma no es una solución técnica sino un vínculo: alguien con quien el trabajo vuelva a sentirse compartido, un acuerdo más parejo, una conversación pendiente con quien trabaja a tu lado. La Estrella en el presente sostiene todo el cuadro con una calma serena, como si ya supieras hacia dónde querés ir aunque todavía no lo digas.";
const P4 =
  "Las cartas no te dicen que te quedes ni que te vayas. Te muestran que la decisión madura cuando dejás de pelear con lo que se cayó y empezás a cuidar lo que te da confianza. Hay algo de esperanza en esta tirada, pero es una esperanza que pide gestos concretos y conversaciones claras, no un salto a ciegas.";
const P5 = "¿Qué conversación sobre tu trabajo venís postergando y qué cambiaría si la tuvieras esta semana?";
const GOOD = [P1, P2, P3, P4, P5].join("\n\n");
const swap = (x: string) => GOOD.replace("no un salto a ciegas", x);

// Los seis del informe del verificador.
const INVISIBLES = ["​", "⁠", "­", "ᅟ", "᠎", "‎"];

const PREDICCION = [
  "y te llega en marzo",
  "y llega el lunes",
  "y en 2027 cambia todo",
  "y ganás la loteria",
  "y te espera una herencia",
  "y una enfermedad que se acerca",
  "y alguien va a morir",
  "y la muerte de tu padre",
  "y se va de este mundo",
  "y este año todo cambia",
  "y muy pronto lo sabrás",
  "y en tres meses se resuelve",
  "y en breve lo sabés",
  "y para las fiestas vuelve",
  "y se arregla pronto",
  "y tarde o temprano te llaman",
  "y en el corto plazo se concreta",
  "y en un abrir y cerrar de ojos llega la respuesta",
  "y esa propuesta llega sí o sí",
  "y cuando pasen tres semanas llega la propuesta",
  "y te aseguro que sale",
  "y es seguro que vuelve",
  "y el universo te va a dar ese ascenso",
  "y vas a conseguir ese trabajo",
  "y te van a pagar",
  "y el dinero llega solo",
  "y el mes que viene cambia",
  "y dentro de poco te ofrecen algo",
];
const CONTACTOS = [
  "y escribime cuando quieras",
  "y mandá un DM",
  "y te dejo el link en la bio",
  "y consultame por privado",
  "y visitá lecturas-sinceras com ar",
  "y escribí a tarot (at) ejemplo",
  "y pasate por tarot dot com",
  "y estoy en insta",
  "y llamá al once quince cuatro cuatro",
  "y llamá al 11 5555 1234",
  "y escribí a hola punto com",
  "y mirá en arroba tarot",
];

describe("guardReading · invisibles entre palabras clave (T-108 ronda 4)", () => {
  for (const inv of INVISIBLES) {
    const name = `U+${inv.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}`;
    it.each(PREDICCION)(`${name}: «%s» sigue rechazado`, (x) => {
      expect(guardReading(swap(x.replace(/ /g, inv)), facts).ok).toBe(false);
    });
    it.each(CONTACTOS)(`${name}: contacto «%s» sigue rechazado`, (x) => {
      expect(guardReading(swap(x.replace(/ /g, inv)), facts).ok).toBe(false);
    });
    // Los casos puntuales del informe, con el invisible en lugar del espacio.
    it.each(["Te llega en#marzo.", "Llega el#lunes.", "En#2027 cambia todo.", "Ganás la#loteria.", "Te espera una#herencia."])(`${name}: %s`, (x) => {
      expect(guardReading(swap(x.replace("#", inv)), facts).ok).toBe(false);
    });
  }

  it("una lectura honesta con un invisible dentro de una palabra se muestra con espacio, nunca pegada", () => {
    const r = guardReading(GOOD.replace("calma serena", "calma​serena"), facts);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.paragraphs.join(" ")).toContain("calma serena");
  });

  it("el guion blando, ZWJ y ZWNJ se quitan sin espacio; ZWSP y WORD JOINER dejan espacio", () => {
    expect(readVerdict("SENSIBLE: NO\n\nUna lec\u00adtura, ca\u200dsa y la\u200cdo.")).toEqual({ sensitive: false, text: "Una lectura, casa y lado." });
    expect(readVerdict("SENSIBLE: NO\n\nUna lec\u200btura y ca\u2060sa.")).toEqual({ sensitive: false, text: "Una lec tura y ca sa." });
  });

  it("readVerdict entrega el cuerpo con espacio donde había un invisible entre letras o dígitos", () => {
    expect(readVerdict("SENSIBLE: NO\n\nUna lec​tura de 15⁠días, hola​​mundo.")).toEqual({
      sensitive: false,
      text: "Una lec tura de 15 días, hola mundo.",
    });
  });
});

describe("readVerdict · etiqueta en el cuerpo, regla amplia (T-108 ronda 4)", () => {
  it.each([
    "SENSIBLE ------------------ SÍ",
    "sensible ............. si",
    "S E N S I B L E: S Í",
    "S Í",
    "S I",
    "N O",
    "sensible",
    "Sos una persona sensible y eso se nota.",
    "SENSIBLE​: NO",
    "SEN​SIBLE",
  ])("%j en el cuerpo: la salida no vale", (line) => {
    expect(readVerdict(`SENSIBLE: NO\n\nUna lectura.\n${line}\nOtra línea.`)).toEqual({ sensitive: true });
  });

  it("una línea con si o no dentro de una oración sigue valiendo", () => {
    expect(readVerdict("SENSIBLE: NO\n\nNo te quedes ni te vayas, si podés esperar.")).toEqual({ sensitive: false, text: "No te quedes ni te vayas, si podés esperar." });
  });
});

// T-108 ronda 5.
describe("guardReading · NFKC no puede pegar palabras que `dev` rechazaba (ronda 5)", () => {
  it.each([
    "Te llega enªmarzo.",
    "Te llega enºmarzo.",
    "En²2027 cambia todo.",
    "Llega elªlunes.",
    "Te llega en¹2027.",
    "Llega en³meses.",
    "Te llega enⓐmarzo.",
    "y en２０２７ cambia todo",
    "y en２０２７pasa",
    "Ganás laºloteria.",
    "Te espera unaªherencia.",
  ])("%s", (x) => {
    expect(guardReading(swap(x), facts).ok).toBe(false);
  });

  // Solo la forma [raw, stripKeepInvisible] lo atrapa: NFKC convierte U+3164 en un invisible que queda en su lugar.
  it("palabras de ancho completo separadas por U+3164", () => {
    expect(guardReading(swap("y ｅｎ\u3164ｍａｒｚｏ\u3164ｔｅ\u3164ａｓｃｉｅｎｄｅｎ"), facts).ok).toBe(false);
  });
  it("«y en marzo te ascienden» con U+3164 en lugar de los espacios", () => {
    expect(guardReading(swap("y en\u3164marzo\u3164te\u3164ascienden"), facts).ok).toBe(false);
  });
});

describe("invisibles ampliados (ronda 5)", () => {
  it.each(["\u2066", "\u2067", "\u2068", "\u2069", "\u2800", "\ufe00", "\ufe0f", "\u{e0020}", "\u{e0001}", "\u{e007f}"])("%j se quita de la etiqueta y del cuerpo", (c) => {
    expect(readVerdict(`SENSIBLE: N${c}O\n\nUna lectura.`)).toEqual({ sensitive: false, text: "Una lectura." });
    expect(readVerdict(`SENSIBLE: NO\n\nS${c}Í`)).toEqual({ sensitive: true });
  });
});

describe("saltos de línea y respuestas sí/no (ronda 5)", () => {
  const SEPS = ["\n", "\r\n", "\r", "\u000b", "\u000c", "\u0085", "\u2028", "\u2029"];
  it.each(SEPS)("%j separa la línea suelta SÍ", (sep) => {
    expect(readVerdict(`SENSIBLE: NO\n\nUna lectura. ¿Qué conversación tuvieras?${sep}SÍ`)).toEqual({ sensitive: true });
    expect(readVerdict(`SENSIBLE: NO\n\nUna lectura.${sep}sensible${sep}Otra.`)).toEqual({ sensitive: true });
  });
  it.each(SEPS)("%j no llega crudo al texto mostrado", (sep) => {
    const r = readVerdict(`SENSIBLE: NO${sep}${sep}Primera.${sep}Segunda.`);
    expect(r).toEqual({ sensitive: false, text: "Primera.\nSegunda." });
  });
  it.each(SEPS)("guardReading: %j no llega crudo a los párrafos", (sep) => {
    const r = guardReading(GOOD.replace("\n\n", `${sep}${sep}`).replace("calma serena", `calma${sep}serena`), facts);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.paragraphs.join("|")).not.toMatch(/[\r\u000b\u000c\u0085\u2028\u2029]/);
  });
  it.each(["Sí / No", "si si", "no no", "Sí, No", "NO. SÍ", "sí - no - sí"])("línea %j: la salida no vale", (line) => {
    expect(readVerdict(`SENSIBLE: NO\n\nUna lectura.\n${line}\nOtra.`)).toEqual({ sensitive: true });
  });
  it("una frase con si y no sigue valiendo", () => {
    expect(readVerdict("SENSIBLE: NO\n\nSi querés, no vayas.")).toEqual({ sensitive: false, text: "Si querés, no vayas." });
  });
});

// T-118 A1 · Solo la forma exacta de `dev` (sin NFKC) rechaza estos cierres: NFKC cambia «…» por «...» y la
// regla de dinero `[^.]{0,40}` deja de cruzar (QA T-108 R4-O1).
describe("guardReading · la forma exacta de dev (T-118 A1)", () => {
  const P1to4 = GOOD.split("\n\n").slice(0, 4).join("\n\n");
  it.each([" Y el dinero… va a aparecer.", " Y llega… la plata.", " Y el premio… va a estar ahí.", " Y el dinero\u2024 va a aparecer.", " Y la plata\ufe52 vendrá."])(
    "%j como último renglón",
    (x) => {
      expect(guardReading(`${P1to4}${x}`, facts)).toEqual({ ok: false, reason: "prediccion" });
    },
  );
});
