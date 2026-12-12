// T-108 · Tema salud: la regla amplia de siempre (la que tenía `classifyDomain` antes de T-108), sin
// excepciones. Ante la duda se corta: una pregunta inocente que nombra «medicina» o «dolor» recibe la
// lectura por plantillas, y eso es aceptable. Una excepción de prosa resultó una puerta («facultad de
// medicina: ¿me operan mañana?»), por eso no hay ninguna.
import { fold } from "./fold";

// La regla de antes, tal cual, sobre el texto como llega.
const SALUD_ORIGINAL = /\b(salud|enferm|m[eé]dic|cuerpo|energ[ií]a|ansiedad|dolor|operaci[oó]n|tratamiento|embarazo)/i;
// La misma sobre el texto plegado: suma el ancho completo, las mayúsculas acentuadas y los invisibles.
const SALUD_PLEGADA = /\b(salud|enferm|medic|cuerpo|energia|ansiedad|dolor|operacion|tratamiento|embarazo)/;

// T-118 · Huecos que la regla de siempre no veía (QA T-108 O8): pastillas, y «duele» con una parte del cuerpo.
// «Corazón» no entra: «me duele el corazón» y «me va a romper el corazón» son preguntas de amor.
const CUERPO =
  "pecho|cabeza|panza|estomago|espalda|cintura|garganta|cuello|muela|muelas|diente|dientes|oido|oidos|ojo|ojos|rodilla|rodillas|pierna|piernas|brazo|brazos|hombro|hombros|pie|pies|mano|manos|ovario|ovarios|rinon|rinones|higado|columna|hueso|huesos|vientre|abdomen|pulmon|pulmones|cadera|tobillo|codo|muneca";
const SALUD_T118 = new RegExp(`\\bpastillas?\\b|\\bduel(?:e|en|a|an)\\b(?:\\s+\\S+){0,3}?\\s+(?:${CUERPO})\\b`);

export function isHealthTopic(question: string | null | undefined): boolean {
  if (typeof question !== "string" || question.length === 0) return false;
  const folded = fold(question);
  return SALUD_ORIGINAL.test(question) || SALUD_PLEGADA.test(folded) || SALUD_T118.test(folded);
}
