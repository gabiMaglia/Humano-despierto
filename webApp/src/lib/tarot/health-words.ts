// T-108 · Tema salud: la regla amplia de siempre (la misma que tenía `classifyDomain` antes de T-108) más
// excepciones de prosa estrechas y probadas. Ante la duda se corta: una excepción solo quita la frase
// exacta que la justifica, y cualquier otra palabra de salud en la pregunta sigue cortando.
import { fold } from "./fold";

// Se lee sobre el texto plegado (sin tildes, minúscula).
const SALUD = /\b(salud|enferm|medic|cuerpo|energia|ansiedad|dolor|operacion|tratamiento|embarazo)/;

const EXCEPCIONES = [
  // medicina como carrera o estudio
  /\b(?:estudiar|estudio|estudie|estudiando|cursar|curso|cursando) medicina\b/g,
  /\b(?:la )?carrera de medicina\b/g,
  /\bfacultad de medicina\b/g,
  /\bmedicina como (?:carrera|profesion)\b/g,
  /\bestudiante de medicina\b/g,
  // dolor emocional con un marcador claro
  /\bdolor (?:de|por) (?:la |una |mi |esta |esa |nuestra )?(?:separacion|ruptura)\b/g,
  /\bme duele (?:que|lo que|cuando)\b/g,
];

export function maskProseExceptions(folded: string): string {
  return EXCEPCIONES.reduce((s, re) => s.replace(re, " "), folded);
}

/** La pregunta toca la salud, salvo por una frase de las excepciones. */
export function isHealthTopic(question: string | null | undefined): boolean {
  if (typeof question !== "string" || question.length === 0) return false;
  return SALUD.test(maskProseExceptions(fold(question)));
}
