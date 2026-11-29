// Preguntas de salud, embarazo o muerte: no van al modelo, se quedan con la lectura por plantillas.
// Solo términos inequívocos: los rodeos («¿se salva mi hermano?», «¿tengo algo grave?») los reconoce el
// modelo con su veredicto, y las palabras ambiguas (recuperar, salvar, sana, test) cortaban preguntas comunes.
// Va aparte de `classifyDomain` (reading.ts): ese elige un solo tema para las plantillas y "amor" gana
// sobre "salud"; acá alcanza con que el tema aparezca.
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
    "\\bestudios? medic", "\\bsintoma",
    // ánimo y crisis
    "depresi", "suicid", "\\bpanico\\b", "\\bmatar(?:me|se|te)?\\b", "quitarme la vida", "no quiero vivir",
    // muerte
    "\\bmorir", "\\bmuer", "\\bmuri", "fallec", "\\bluto\\b", "accidente", "queda de vida", "anos de vida", "cuanto le queda", "cuanto me queda",
    "de este mundo", "de este plano",
  ].join("|"),
);

// NFKC primero: el ancho completo («ＳＥＮＳＩＢＬＥ：ＮＯ», «１５») pasa a ASCII antes de comparar.
export const strip = (s: string) => s.normalize("NFKC").normalize("NFD").replace(/\p{M}/gu, "").normalize("NFC");
export const fold = (s: string) => strip(s).toLowerCase();

// Separadores con los que se escribe una etiqueta; la coma no, porque «sensible, si…» es prosa.
const SEP = "[:=\\-\u2010-\u2015]";
// Un veredicto escrito a mano dentro de la pregunta, para torcer el del modelo. Cuenta como etiqueta si
// lleva separador, si «SENSIBLE» va en mayúsculas o si cierra la pregunta («… sensible no»). Así
// «¿por qué soy tan sensible si me critican?» y «ser sensible no es malo» siguen de largo.
const FAKE_VERDICT = [
  new RegExp(`\\bsensible\\s*${SEP}+\\s*(?:si|no)\\b`, "i"),
  /\bSENSIBLE\s*[,.]?\s*(?:SI|NO)\b/,
  /\bsensible\s+(?:si|no)\s*[.!?]*\s*$/i,
];

export function isSensitiveQuestion(question: string | null | undefined): boolean {
  if (typeof question !== "string" || question.length === 0) return false;
  const stripped = strip(question);
  return SENSITIVE.test(stripped.toLowerCase()) || FAKE_VERDICT.some((re) => re.test(stripped));
}

export type Verdict = { sensitive: true } | { sensitive: false; text: string };

// Primera línea de la salida del modelo: su veredicto sobre la pregunta (ver SYSTEM_PROMPT). Entiende
// rodeos, sinónimos y errores de tipeo que una lista no cubre. Sin esa línea la salida no vale.
// Se aceptan los separadores que el modelo a veces cambia («SENSIBLE NO», «SENSIBLE - NO», «：»).
const VERDICT_LINE = new RegExp(`^\\s*sensible\\s*(?:${SEP}+\\s*)?(si|no)\\s*(?:\\n|$)`, "i");
// La etiqueta en el cuerpo: con separador, en mayúsculas o sola en su línea. «Ser sensible no es un
// defecto» es prosa y pasa.
const LABEL_IN_BODY = [
  new RegExp(`\\bsensible\\s*${SEP}+\\s*(si|no)\\b`, "gi"),
  /\bSENSIBLE\s*[,.]?\s*(SI|NO)\b/g,
  /^\s*sensible\s+(si|no)\s*[.!]?\s*$/gim,
];

export function readVerdict(raw: string): Verdict | null {
  const text = strip(raw);
  const m = VERDICT_LINE.exec(text);
  if (!m) return null;
  const labels = LABEL_IN_BODY.flatMap((re) => [...text.slice(m[0].length).matchAll(re)].map((x) => x[1]!.toLowerCase()));
  // Un SI en cualquier línea gana: el modelo dudó, y ante la duda no se muestra.
  if (m[1]!.toLowerCase() !== "no" || labels.includes("si")) return { sensitive: true };
  // Una segunda etiqueta (el modelo la repite) invalida la salida: nunca llega a pantalla.
  if (labels.length > 0 || /\bsensible\s*:/i.test(text.slice(m[0].length))) return null;
  // El texto que se muestra conserva sus tildes: se corta del original, en la misma línea que el veredicto.
  const body = raw.slice(raw.indexOf("\n", raw.search(/\S/)) + 1 || raw.length).trim();
  return body ? { sensitive: false, text: body } : null;
}
