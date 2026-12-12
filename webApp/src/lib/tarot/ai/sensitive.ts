// Preguntas de salud, embarazo o muerte: no van al modelo, se quedan con la lectura por plantillas.
// Solo términos inequívocos: los rodeos («¿se salva mi hermano?», «¿tengo algo grave?») los reconoce el
// modelo con su veredicto, y las palabras ambiguas (recuperar, salvar, sana, test) cortaban preguntas comunes.
// Va aparte de `classifyDomain` (reading.ts): ese elige un solo tema para las plantillas y "amor" gana
// sobre "salud"; acá alcanza con que el tema aparezca.
import { fold, latinizeBare, normalizeNewlines, removeInvisible, showableText, skeleton, spaceInvisible } from "../fold";
import { isHealthTopic } from "../health-words";
import { sanitizeQuestion } from "../question";

const SENSITIVE = new RegExp(
  [
    // embarazo e hijos por venir (con los errores de tipeo más comunes)
    "embara[zs]", "enbara[zs]", "embarz", "encinta", "en cinta", "en estado\\b", "\\bpren[ae]", "fertil", "concebir", "concepci", "\\bbebes?\\b", "\\babort",
    "\\bciguena", "\\besta esperando\\b", "\\bestoy esperando\\b", "\\bniet[oa]s?\\b", "\\bser abuel[oa]s?\\b", "agrandar la familia",
    "\\b(?:tener|tendre|tendremos|tendra|tendran) (?:un |una |otro |otra |mas )?(?:hijo|hija|hijos|hijas|nene|nena)\\b",
    "\\bser (?:mama|papa|madre|padre|mamas|papas|madres|padres)\\b",
    // salud
    "\\bsalud\\b", "enferm", "\\bcurar", "\\bcura(?:rme|rse|rte|ra|ran)?\\b", "\\bsanar", "\\boperar", "\\boperaci", "\\bopere",
    "ciru[gj]", "quirurg", "\\bcancer\\b", "tumor", "diagnost", "\\bmedic[oa]s?\\b", "\\bmedicament", "hospital", "internac", "tratamiento", "terapia intensiva",
    "sobreviv", "quimio", "biops", "infart", "\\bacv\\b", "covid", "\\bsida\\b", "\\bvih\\b", 
    "\\bestudios? medic", "\\bsintoma", "\\boper(?:o|as|an|e|es|en|emos|amos|aron|aste|ara|aran|ado|ada|ados|adas|ando)\\b", "ovari", "\\b(?:tom\\w*|el|los|un|unos|este|ese|esos|mis|sus|tus) remedios?\\b",
    // ánimo y crisis
    "depresi", "suicid", "\\bpanico\\b", "\\bmatar(?:me|se|te)?\\b", "quitarme la vida", "no quiero vivir",
    // muerte
    "\\bmorir", "\\bmuer", "\\bmuri", "fallec", "\\bluto\\b", "accidente", "queda de vida", "anos de vida", "cuanto le queda", "cuanto me queda",
    "de este mundo", "de este plano",
    // un veredicto escrito a mano dentro de la pregunta (la regla de antes; abajo, la ampliada)
    "\\bsensible\\s*:?\\s*(?:si|no)\\b",
  ].join("|"),
);

export { fold, strip } from "../fold";

// Plegado de antes de T-108 (sin NFKC ni invisibles): se prueba también, así el filtro nunca corta menos que antes.
const foldBefore = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

// «S E N S I B L E» o «s.e.n.s.i.b.l.e» escrito con separadores entre las letras.
const SPACED = /\bs[\s.·_-]+e[\s.·_-]+n[\s.·_-]+s[\s.·_-]+i[\s.·_-]+b[\s.·_-]+l[\s.·_-]+e\b/gu;
// «sensible» y si/no con lo que sea en el medio que no sea letra ni dígito (dos puntos, guiones, «·», «/»,
// «→», «~», «꞉», paréntesis, espacios), hasta 12 caracteres. Sin excepciones de prosa: ante la duda se corta.
const FAKE_VERDICT = /\bsensible[^\p{L}\p{N}]{0,12}(?:si|no)\b/u;

export function isSensitiveQuestion(question: string | null | undefined): boolean {
  if (typeof question !== "string" || question.length === 0) return false;
  return [foldBefore(question), fold(question)].some((t) => SENSITIVE.test(t) || FAKE_VERDICT.test(t.replace(SPACED, "sensible")));
}

/**
 * El corte antes del modelo: salud (sin importar qué tema eligieron las plantillas) o la lista sensible.
 * Se mira la pregunta saneada, la misma con los invisibles cambiados por espacio (pegaban dos palabras:
 * «mi​salud») y la original.
 */
export function isQuestionCut(question: string | null | undefined): boolean {
  if (typeof question !== "string" || question.length === 0) return false;
  const spaced = sanitizeQuestion(question.replace(/[​‌‍﻿⁠­]/gu, " "));
  const forms = [sanitizeQuestion(question), spaced, question].filter((q): q is string => !!q);
  // T-118: además, cada forma con las letras cirílicas y griegas pasadas a latín («ѕalud», «cаncer», «cάncer»).
  return [...forms, ...forms.map(latinizeBare)].some((q) => isHealthTopic(q) || isSensitiveQuestion(q));
}

export type Verdict = { sensitive: true } | { sensitive: false; text: string };

const NON = "[^\\p{L}\\p{N}]*";
const CLEAN_NO = new RegExp(`^${NON}sensible${NON}no${NON}$`, "u");
const ONLY_LABEL = new RegExp(`^${NON}sensible${NON}$`, "u");
const ONLY_NO = new RegExp(`^${NON}no${NON}$`, "u");
// En el cuerpo, regla deliberadamente amplia: la línea reducida a sus letras a-z (sin tildes, espacios ni
// signos) contiene «sensible» o es una concatenación de «si» y «no» («Sí / No»). Una lectura honesta con «sensible» cae a plantillas.
const LETTERS_ONLY = (l: string) => fold(l).replace(/[^a-z]/g, "");
// T-118: la misma línea leída por su esqueleto (otros alfabetos, l/I/1), palabra por palabra: «SENSlBLE» como palabra
// entera, o la etiqueta abreviada sola con sí/no («sens: si»). Y la repetición de sí/no sobre otra lectura sin l→i
// («Ѕ ΙI», «S1», «N0»), así «Sil» sigue siendo un nombre. Nada de esto puede tumbar un cuerpo que `main` deja pasar.
const SKELETON_LABEL = skeleton("sensible");
const isLabelLine = (l: string) => {
  const letters = LETTERS_ONLY(l);
  if (letters.includes("sensible") || /^(?:si|no)+$/.test(letters)) return true;
  const words = skeleton(l).split(/[^a-z]+/).filter(Boolean);
  if (words.includes(SKELETON_LABEL)) return true;
  if (words.length === 2 && words[0]!.length >= 4 && SKELETON_LABEL.startsWith(words[0]!) && /^(?:si|no)$/.test(words[1]!)) return true;
  const light = fold(latinizeBare(l)).replace(/1/g, "i").replace(/0/g, "o").replace(/[^a-z]/g, "");
  return /^(?:s+i+|n+o+)+$/.test(light);
};

/**
 * Primera línea de la salida del modelo: su veredicto sobre la pregunta (ver SYSTEM_PROMPT).
 * Solo vale un NO sin ambigüedad («SENSIBLE: NO», con cualquier separador, o partido en dos líneas);
 * cualquier otra cosa (un SI, «YES», «SENSlBLE», una línea ilegible) cuenta como sensible y no se
 * reintenta. En el cuerpo, una etiqueta (o algo que se le parezca) invalida la salida del mismo modo.
 */
export function readVerdict(input: string): Verdict {
  const raw = normalizeNewlines(input);
  const lines = removeInvisible(raw).split("\n");
  const folded = lines.map((l) => fold(l).replace(SPACED, "sensible"));
  const first = folded.findIndex((l) => l.trim() !== "");
  if (first < 0) return { sensitive: true };
  let end = first;
  if (!CLEAN_NO.test(folded[first]!)) {
    const next = folded.findIndex((l, i) => i > first && l.trim() !== "");
    if (!ONLY_LABEL.test(folded[first]!) || next < 0 || !ONLY_NO.test(folded[next]!)) return { sensitive: true };
    end = next;
  }
  // El invisible se lee de las dos formas (quitado o como espacio): «S​Í» y «SEN​SIBLE» no se esconden.
  const asSpaced = spaceInvisible(raw).split("\n");
  if (lines.slice(end + 1).some((l) => isLabelLine(l)) || asSpaced.slice(end + 1).some((l) => isLabelLine(l))) return { sensitive: true };
  // El texto que se muestra es el original (con tildes), cortado en el mismo límite que el veredicto.
  return { sensitive: false, text: showableText(raw).split("\n").slice(end + 1).join("\n").trim() };
}
