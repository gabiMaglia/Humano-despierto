// T-108 · Tema salud: la regla amplia de siempre (la que tenía `classifyDomain` antes de T-108), sin
// excepciones. Ante la duda se corta: una pregunta inocente que nombra «medicina» o «dolor» recibe la
// lectura por plantillas, y eso es aceptable. Una excepción de prosa resultó una puerta («facultad de
// medicina: ¿me operan mañana?»), por eso no hay ninguna.
import { fold } from "./fold";

// La regla de antes, tal cual, sobre el texto como llega.
const SALUD_ORIGINAL = /\b(salud|enferm|m[eé]dic|cuerpo|energ[ií]a|ansiedad|dolor|operaci[oó]n|tratamiento|embarazo)/i;
// La misma sobre el texto plegado: suma el ancho completo, las mayúsculas acentuadas y los invisibles.
const SALUD_PLEGADA = /\b(salud|enferm|medic|cuerpo|energia|ansiedad|dolor|operacion|tratamiento|embarazo)/;

export function isHealthTopic(question: string | null | undefined): boolean {
  if (typeof question !== "string" || question.length === 0) return false;
  return SALUD_ORIGINAL.test(question) || SALUD_PLEGADA.test(fold(question));
}
