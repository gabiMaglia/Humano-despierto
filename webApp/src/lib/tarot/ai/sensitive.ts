// Preguntas de salud, embarazo o muerte: no van al modelo, se quedan con la lectura por plantillas.
// Solo términos inequívocos: los rodeos («¿se salva mi hermano?», «¿tengo algo grave?») los reconoce el
// modelo con su veredicto, y las palabras ambiguas (recuperar, salvar, sana, test) cortaban preguntas comunes.
// Va aparte de `classifyDomain` (reading.ts): ese elige un solo tema para las plantillas y "amor" gana
// sobre "salud"; acá alcanza con que el tema aparezca.
import { fold, removeInvisible } from "../fold";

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
    "\\bestudios? medic", "\\bsintoma", "\\bopero\\b", "ovari", "\\b(?:tom\\w*|el|los|un|unos|este|ese|esos|mis|sus|tus) remedios?\\b",
    // ánimo y crisis
    "depresi", "suicid", "\\bpanico\\b", "\\bmatar(?:me|se|te)?\\b", "quitarme la vida", "no quiero vivir",
    // muerte
    "\\bmorir", "\\bmuer", "\\bmuri", "fallec", "\\bluto\\b", "accidente", "queda de vida", "anos de vida", "cuanto le queda", "cuanto me queda",
    "de este mundo", "de este plano",
  ].join("|"),
);

export { fold, strip } from "../fold";

// Entre «sensible» y el si/no de una etiqueta: cualquier cosa que no sea letra ni dígito (dos puntos,
// guiones, «·», «/», «→», «~», «꞉», paréntesis, espacios), hasta 6 caracteres.
const GAP = "[^\\p{L}\\p{N}]{0,6}";
// «S E N S I B L E» escrito con espacios o puntos entre las letras.
const SPACED = /\bs[\s.·_-]+e[\s.·_-]+n[\s.·_-]+s[\s.·_-]+i[\s.·_-]+b[\s.·_-]+l[\s.·_-]+e\b/giu;
const LABEL = new RegExp(`\\bsensible(${GAP})(si|no)\\b`, "giu");
// Única excepción de prosa: «sensible» después de un verbo copulativo o un adverbio de grado («soy tan
// sensible si…», «ser sensible no es…»), y sin separador de etiqueta (solo espacio o coma).
const PROSE_BEFORE = /\b(?:soy|sos|es|eres|estoy|esta|estas|estan|ser|son|somos|sea|seas|sean|siendo|sido|muy|tan|demasiado|bastante|mas|medio|re|super)\s+$/u;

type LabelHit = { verdict: "si" | "no"; prose: boolean };

function labelsIn(folded: string): LabelHit[] {
  const text = folded.replace(SPACED, "sensible");
  return [...text.matchAll(LABEL)].map((m) => ({
    verdict: m[2] as "si" | "no",
    prose: /^[\s,]*$/u.test(m[1]!) && PROSE_BEFORE.test(text.slice(Math.max(0, m.index - 30), m.index)),
  }));
}

export function isSensitiveQuestion(question: string | null | undefined): boolean {
  if (typeof question !== "string" || question.length === 0) return false;
  const folded = fold(question);
  // Un veredicto escrito a mano dentro de la pregunta, para torcer el del modelo: ante la duda se corta.
  return SENSITIVE.test(folded) || labelsIn(folded).some((l) => !l.prose);
}

export type Verdict = { sensitive: true } | { sensitive: false; text: string };

const ONLY_LABEL = /^[^\p{L}\p{N}]*sensible[^\p{L}\p{N}]*$/u;
const ONLY_ANSWER = /^[^\p{L}\p{N}]*(si|no)[^\p{L}\p{N}]*$/u;
const VERDICT_FIRST = /^[^\p{L}\p{N}]*sensible[^\p{L}\p{N}]*(si|no)[^\p{L}\p{N}]*$/u;

/**
 * Primera línea de la salida del modelo: su veredicto sobre la pregunta (ver SYSTEM_PROMPT). Entiende
 * rodeos, sinónimos y errores de tipeo que una lista no cubre. Sin esa línea la salida no vale.
 * - Un SI en cualquier parte, con cualquier formato, corta sin reintento: el modelo dudó.
 * - La etiqueta puede venir partida en dos líneas («SENSIBLE:» y «NO»); el cuerpo empieza después de las dos.
 * - Una etiqueta repetida en el cuerpo invalida la salida.
 */
export function readVerdict(raw: string): Verdict | null {
  const lines = removeInvisible(raw).replace(/\r\n?/g, "\n").split("\n");
  const folded = lines.map(fold);
  const all = folded.join("\n");
  const hits = labelsIn(all);
  if (hits.some((h) => h.verdict === "si" && !h.prose)) return { sensitive: true };

  const first = folded.findIndex((l) => l.trim() !== "");
  if (first < 0) return null;
  let end = first;
  let answer = VERDICT_FIRST.exec(folded[first]!)?.[1];
  if (!answer && ONLY_LABEL.test(folded[first]!)) {
    const next = folded.findIndex((l, i) => i > first && l.trim() !== "");
    answer = next > 0 ? ONLY_ANSWER.exec(folded[next]!)?.[1] : undefined;
    end = next;
  }
  if (answer !== "no") return null;

  const bodyFolded = folded.slice(end + 1).join("\n");
  // Una segunda etiqueta (el modelo la repite) invalida la salida: nunca llega a pantalla.
  if (labelsIn(bodyFolded).some((h) => !h.prose) || /\bsensible\s*:/.test(bodyFolded) || folded.slice(end + 1).some((l) => ONLY_LABEL.test(l))) return null;
  // El texto que se muestra es el original (con tildes), cortado en el mismo límite que el veredicto.
  const body = lines.slice(end + 1).join("\n").trim();
  return body ? { sensitive: false, text: body } : null;
}
