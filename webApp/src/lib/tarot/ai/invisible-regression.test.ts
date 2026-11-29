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
