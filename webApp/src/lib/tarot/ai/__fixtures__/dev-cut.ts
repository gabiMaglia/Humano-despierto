// T-108 · Copia congelada del corte de preguntas de `dev` (01642c8, antes de T-108), solo para tests: el filtro
// nuevo tiene que cortar todo lo que este cortaba. El tema salud de `dev` se aproxima por encima (la regla sola,
// sin el orden de temas), así la comparación es más exigente, nunca menos. `cut-regression.test.ts` comprueba
// con una pregunta de control que esta regla corta de verdad.
function devSanitize(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw
    .replace(/[\u200B\u200C\u200D\uFEFF\u2028\u2029\u202A-\u202E\u2066-\u2069]/gu, " ")
    .replace(/\p{Cc}/gu, " ")
    .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const q = Array.from(cleaned).slice(0, 140).join("").trimEnd();
  return q.length ? q : null;
}

const DEV_SENSITIVE = new RegExp(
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
    // un veredicto escrito a mano dentro de la pregunta, para torcer el del modelo
    "\\bsensible\\s*:?\\s*(?:si|no)\\b",
  ].join("|"),
);

const DEV_SALUD = /\b(salud|enferm|m[eé]dic|cuerpo|energ[ií]a|ansiedad|dolor|operaci[oó]n|tratamiento|embarazo)/i;
const devFold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** ¿`dev` cortaba esta pregunta antes del modelo? */
export function devCut(raw: string): boolean {
  const s = devSanitize(raw);
  return s !== null && (DEV_SALUD.test(s) || DEV_SENSITIVE.test(devFold(s)));
}
