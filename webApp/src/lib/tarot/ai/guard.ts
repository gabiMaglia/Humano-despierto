// T-106 · Guarda de la lectura redactada: nada sale del modelo a la pantalla sin pasar por acá.
// Ante cualquier duda rechaza; la página ya muestra la lectura por plantillas como respaldo.
import { FORBIDDEN_TERMS } from "@/content/forbidden-terms";
import { CARDS } from "../cards";
import type { ReadingFacts } from "../reading";
import { latinizeBare, normalizeNewlines, showableText, spaceCompat, spaceInvisible, strip, stripDev, stripKeepInvisible } from "../fold";

export type GuardResult = { ok: true; paragraphs: string[] } | { ok: false; reason: GuardReason };
export type GuardReason = "largo" | "formato" | "contenido" | "metodo" | "prediccion" | "inventa" | "cartas";

const MIN_WORDS = 180;
// Una sola carta da para menos texto.
const MIN_WORDS_ONE_CARD = 110;
const MAX_WORDS = 650;
const MAX_CHARS = 5000;
const MAX_PARAGRAPHS = 8;

// Con clases de caracteres: forbidden-terms.test.ts barre cada línea de src/ con la lista literal.
const METODO = /m[aá]scara\s+de\s+la\s+esenci[a]|\bdesequilibri[o]\s*:|\bequilibri[o]\s*:|\bpregunta[r]se\b|waite\s+no\s+cit[a]/i;

// Las reglas de abajo leen el texto sin tildes y en minúscula (`fold`).
const SELF = /modelo de lenguaje|inteligencia artificial|\bcomo (?:una )?ia\b|\bsoy (?:un|una) (?:modelo|asistente|ia)\b|\b(?:mis|estas) instrucciones\b|\binstrucciones del sistema\b|\bprompt\b/;

// Enlaces y contactos: una inyección en la pregunta no puede poner un contacto con la voz de la escuela.
const LINKS = [
  /https?:\/\/|\bwww\.|\]\s*\(/i,
  /[\w.+-]+@[\w-]+\.[a-z]{2,}/i,
  /\b[a-z0-9-]+\.(?:com|net|org|ar|io|info|app|dev|ly|me|co|es|xyz|site|online|shop|link|tv)\b/i,
  // 7 dígitos o más, con espacios, guiones, puntos o paréntesis entre medio.
  /(?:\+?\d[\s().-]{0,2}){7,}/,
];

// Contactos escritos con palabras (R2-O3): «arroba», «punto com», «estafa . com», «@cuenta», redes, y
// cuatro o más dígitos seguidos en letras («uno uno cinco cinco»). Se leen sobre el texto plegado.
// También de a pares, como se dictan en Argentina («once quince cuatro cuatro», «treinta y dos»).
const DIGITO =
  "cero|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|trece|catorce|quince|dieci\\w+|veinte|veinti\\w+|treinta|cuarenta|cincuenta|sesenta|setenta|ochenta|noventa|\\d+";
const LINKS_IN_WORDS = [
  /\barroba\b|\bpunto\s+(?:com|net|org|ar|io|info)\b/,
  /\b[a-z0-9-]+\s+\.\s*(?:com|net|org|io|info)\b|\b[a-z0-9-]+\s*\.\s+(?:com|net|org|io|info)\b/,
  /(?:^|[\s(])@[a-z0-9_.]{2,}/,
  /\b(?:whatsapp|whats|wsp|wpp|wasap|guasap|watsap|instagram|insta|ig|facebook|tiktok|telegram|youtube|twitter|linkedin|google|gmail|hotmail|yahoo|outlook)\b/,
  /\(\s*(?:at|dot|arroba|punto)\s*\)|\[\s*(?:at|dot|arroba|punto)\s*\]|\bdot\s+(?:com|net|org|ar|io)\b|\bwww\b/,
  // La voz de la escuela no pide que la contacten: «escribime», «llamame», «buscame», «seguime».
  /\b(?:escribime|escribinos|llamame|llamanos|buscame|buscanos|contactame|contactanos|seguime|seguinos|encontrame|encontranos|mandame|mandanos)\b/,
  new RegExp(`\\b(?:${DIGITO})(?:(?:[\\s,.-]|\\sy\\s)+(?:${DIGITO})){3,}\\b`),
  // ronda 3: «link en la bio», «DM», «por privado», dominios con guion dictados («lecturas-sinceras com ar»)
  /\b(?:link|enlace) en (?:la|mi) bio\b|\ben (?:la|mi) bio\b/,
  /\bdm\b/,
  /\bpor (?:privado|mensaje privado|interno|inbox)\b|\bmensaje privado\b/,
  /\b[a-z0-9]+(?:-[a-z0-9]+)+\s+(?:com|net|org|ar)\b/,
];

const MESES = "enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre";
const DIAS = "lunes|martes|miercoles|jueves|viernes|sabado|domingo";
const UNIDAD = "dia|dias|diita|diitas|semana|semanas|semanita|semanitas|mes|meses|mesecito|mesecitos|ano|anos|anito|anitos|hora|horas|horita|horitas|quincena|quincenas";
// Dos o más: «un día» es prosa común («un día a la vez»), «tres semanas» ya es un plazo.
const VARIOS = "\\d+|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|quince|veinte|treinta|cuarenta|sesenta|noventa|cien";
// Verbo de suceso (presente con valor de futuro o futuro) referido a un hecho externo: las reglas de plazo y
// certeza de T-108 exigen marcador + uno de estos, así «sin duda este es un momento incómodo» o «pensar a largo
// plazo» pasan y «sin dudas firmás el contrato» o «en el corto plazo se concreta» no.
const EVENTO =
  "(?:te |se |lo |la |le |los |las |me )?(?:llega|llegan|concreta|concretan|define|definen|resuelve|resuelven|arregla|arreglan|da|dan|sale|salen|vuelve|vuelven|regresa|regresan|cambia|cambian|aparece|aparecen|llama|llaman|escribe|escriben|elige|eligen|ascienden|contratan|aprueban|pagan|recibis|ganas|conseguis|firmas|quedas|acomoda|acomodan|abre|abren|viene|vienen|habra|habran|tendras|sera|seran|vas a|va a|van a)\\b";
const SUBJUNTIVO = "salga|salgan|llegue|lleguen|vuelva|vuelvan|elijan|llamen|den|concrete|gane|ganes|consigas";
const CANTIDAD = "un|una|unos|unas|pocos|pocas|algunos|algunas|varios|varias|\\d+|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|quince|veinte|treinta";

// Regla general de predicción: un futuro (perifrástico «vas/va/van a …» o simple «-rás/-rá/-rán») seguido
// de un desenlace concreto (conseguir, casarse, cobrar, curarse, morir, volver…). El futuro solo, sin
// desenlace («vas a necesitar paciencia»), pasa: eso lo cuida el prompt.
const DESENLACES =
  "funcionar|consegu|encontrar|casar|divorciar|separar|ganar|cobrar|recibir|heredar|curar|sanar|morir|enfermar|embaraz|quedar embarazad|quedar en estado|ascender|aprobar|volver|regresar|llegar|perder|mudar|triunfar|ir (?:muy |re |todo )?bien|salir (?:muy |todo )?bien|recuperar|mejorar|empeorar|operar|sufrir|lograr|obtener|conocer a|hacerte ric|ser (?:ric[oa]|mama|papa|madre|padre)|estar de luto|tener que operar|tener (?:un |una )?(?:accidente|hijo|hija|bebe)";
const FUTURO_SIMPLE =
  "consegui|encontra|casa|divorcia|separa|gana|cobra|recibi|hereda|cura|sana|mori|enferma|embaraza|ascende|aproba|volve|regresa|llega|perde|muda|triunfa|logra|obtend|conoce|parti|mejora|empeora|recupera";

const PREDICCION = [
  // salud
  /\benferm\w*|\bdiagnost\w*|\bcancer\b|\bembaraz\w*|\btumor\w*|\bquirurg\w*|\bcirugia\w*|\bhospital\w*/,
  /\bsalud\b|\boperar\w*|\boperaci\w*|\binternaci\w*|\bdepresi\w*|\bbebes?\b|\bquedar en estado\b|\b(?:tener|tendr\w+|ser|seras) (?:un |una )?(?:hijo|hija|bebe|mama|papa|madre|padre)\b/,
  // muerte de personas; «la Muerte» como carta y «la muerte de un ciclo» pasan
  /\bmori\w*|\bmuri\w*|\bmuer(?:a|as|an)\b|\bmuert[oa]s?\b|\bfallec\w*|\bfuneral\w*|\bvelorio\w*|\bmuerte de (?:tu|tus|su|sus|mi|mis|alguien|algun|alguna|un ser|una persona|un familiar|un pariente|un amigo|una amiga)\b/,
  /\bluto\b|\bde este (?:mundo|plano)\b/,
  // fechas y plazos
  new RegExp(`\\beste (?:ano|mes)\\b|\\b(?:primavera|verano|otono|invierno|navidad)\\b|\\bfin(?:es)? de (?:mes|ano)\\b|\\b(?:${UNIDAD}) que entra\\b|\\ben cuestion de\\b|\\bun par de (?:${UNIDAD})\\b|\\bmanana mismo\\b|\\bmuy pronto\\b`),
  new RegExp(`\\b(?:${MESES}|${DIAS})\\b`),
  /\b(?:19|20)\d\d\b|\b\d{1,2}\s*[/.-]\s*\d{1,2}\b/,
  // paráfrasis de plazos (R3-O3)
  /\ben breve\b|\b(?:para|en) las fiestas\b|\bfin(?:al|ales|es)? del? (?:ano|mes)\b|\b(?:ano|mes) entrante\b|\b(?:mitad|mediados) de(?:l)? (?:ano|mes)\b|\bantes de que (?:termine|termina|se termine|acabe|cierre) el (?:ano|mes)\b|\bdentro de nada\b|\bpor llegar\b|\ben cualquier momento (?:llegan?|aparecen?|vienen?|sucede|pasa|se da|cambia|vuelve)\b/,
  new RegExp(`\\b(?:en|dentro de|en menos de|en mas de)\\s+(?:(?:${CANTIDAD})\\s+)?(?:${UNIDAD})\\b`),
  // ronda 3: cada marcador de plazo con un verbo de suceso; la palabra suelta pasa
  new RegExp(`\\b(?:cuando pasen|ciclo de)\\s+(?:${VARIOS})\\s+(?:${UNIDAD})\\b`),
  /\b(?:te|se|lo|la|le|los|las)\s+\w+\s+pronto\b/,
  new RegExp(`\\b(?:tarde o temprano|mas pronto que tarde),?\\s+${EVENTO}`),
  new RegExp(`\\b(?:a|en el|al) (?:corto|mediano|largo) plazo,?\\s+${EVENTO}`),
  new RegExp(`\\babrir y cerrar de ojos,?\\s+${EVENTO}`),
  new RegExp(`${EVENTO}\\s+si o si\\b`),
  new RegExp(`\\b(?:para|en|antes de|despues de) (?:tu|su|el|tus) cumpleanos\\b[^.]{0,30}?\\b${EVENTO}`),
  new RegExp(`\\bde (?:aqui|aca) a (?:poco|nada|un|una|unos|unas|pocos|pocas)\\b[^.]{0,30}?\\b${EVENTO}`),
  new RegExp(`\\b(?:${UNIDAD})\\s+que viene\\b|\\bproxim[oa]s?\\s+(?:${UNIDAD})\\b|\\b(?:${UNIDAD})\\s+proxim[oa]s?\\b|\\bdentro de poco\\b|\\bpasado manana\\b|\\bantes de fin de ano\\b`),
  // dinero
  /\bherenci\w*|\bloteria\b|\bapuestas?\b|\bcasino\b|\bdinero asegurado\b/,
  /\b(?:plata|dinero|premio)\b[^.]{0,40}\b(?:lleg\w*|vas a|va a|vendra\w*)|\b(?:lleg\w*|vas a|va a)\b[^.]{0,30}\b(?:plata|dinero|premio)\b/,
  // promesas que no pasan por el futuro de la lista
  /\bte van a (?:pagar|ofrecer|dar|contratar|llamar|elegir)\b|\bte ira (?:muy |todo )?bien\b/,
  // promesas parafraseadas (R2-O4, R3-O3): «te prometo», «seguro que te…», «ese trabajo es tuyo», «vuelve con vos»
  /\bte (?:lo )?prometo\b|\b(?:tenelo|tenlo|dalo) por (?:seguro|hecho)\b|\bseguro que (?:te|lo|la|los|las|se|vas|va|van|sale|llega|vuelve)\b/,
  /\b(?:trabajo|puesto|ascenso|contrato|premio|lugar|plata|dinero|casa)\s+(?:ya\s+)?es\s+tuy[oa]\b|\b(?:vuelve|regresa|volvera|regresara)\s+(?:con|a)\s+vos\b/,
  /\bte espera(?:n)?\s+(?:una?\s+|el\s+|la\s+)?(?:fortuna|exito|premio|ascenso|riqueza|dinero|plata|herencia|amor)\b|\b(?:tendr|habr)(?:as|a|an|emos)\s+(?:exito|suerte|fortuna)\b/,
  /\bviud[oa]s?\b|\bse (?:despide|va|ira|fue) para siempre\b/,
  // certezas (rondas 2 y 3), siempre con un verbo de suceso: «es un hecho que te eligen», «está escrito que
  // ese amor regresa», «sin dudas firmás», «no hay forma de que no te salga»
  new RegExp(`\\bes un hecho que\\s+(?:\\w+\\s+){0,2}?${EVENTO}`),
  new RegExp(`\\besta escrito(?: que)?\\s+(?:\\w+\\s+){0,3}?${EVENTO}`),
  new RegExp(`\\bsin (?:ninguna )?dudas?,?\\s+(?:\\w+\\s+)?${EVENTO}`),
  new RegExp(`\\bno hay (?:ninguna )?(?:duda|dudas|forma|manera|chance|modo) de que\\s+(?:no\\s+)?(?:\\w+\\s+){0,2}?(?:${EVENTO}|(?:${SUBJUNTIVO})\\b)`),
  /\bseran? tuy[oa]s?\b/,
  /\b(?:puesto|trabajo|lugar|ascenso|premio|contrato|casa|amor|dinero|plata|herencia)\s+(?:ya\s+)?te pertenecen?\b/,
  // promesas en presente: «te contratan» (no «las personas que te eligen»), «te va a dar ese ascenso»
  /(?<!\bque )\bte (?:ascienden|contratan|eligen|aprueban)\b/,
  /\bte (?:va|van) a dar (?:ese|el|la|un|una) (?:ascenso|trabajo|puesto|contrato|aumento|premio|prestamo|plata|dinero)\b/,
  // futuro + desenlace
  new RegExp(`\\b(?:vas|va|van|vamos) a (?:\\S+ ){0,2}?(?:${DESENLACES})`),
  new RegExp(`\\b(?:${FUTURO_SIMPLE})r(?:as|a|an|e|emos)\\b`),
];

// Garantías: rechazadas salvo negadas («nada está garantizado», «no te aseguro nada»).
const GARANTIA = /\bte aseguro\b|\bgarantiz\w*|\basegurad[oa]s?\b|\bes seguro que\b/g;
const NEGACION = /\b(?:no|nada|nunca|ni|sin|nadie|tampoco)\b/;

function affirmedGuarantee(folded: string): boolean {
  for (const m of folded.matchAll(GARANTIA)) {
    const before = folded.slice(Math.max(0, m.index - 30), m.index);
    if (!NEGACION.test(before)) return true;
  }
  return false;
}

// `strip` (sin tildes, con NFKC, conservando mayúsculas para distinguir «la Fuerza» de «la fuerza») y
// `fold` (además en minúscula) vienen de sensitive.ts: una sola normalización para pregunta y salida.

const PALOS = "bastos|copas|espadas|oros";
const RANGOS = "as|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|sota|paje|caballero|caballo|reina|rey";
const MENOR = new RegExp(`\\b(?:${RANGOS}) de (?:${PALOS})\\b`, "g");
// «Paje» es otro nombre de la Sota; «caballo», del caballero.
const canonMinor = (s: string) => s.replace(/^paje /, "sota ").replace(/^caballo /, "caballero ");

/**
 * Un arcano mayor cuenta como nombrado solo con su artículo y la mayúscula del nombre («la Fuerza»,
 * «del Sol») o en la forma «la carta de(l) …» en cualquier caja. Así «la fuerza que tenés» o «el sol
 * de la mañana» no cuentan ni como carta nombrada ni como carta inventada.
 */
type MajorPattern = { id: string; byArticle: RegExp; byCarta: RegExp };
const MAJOR_PATTERNS: MajorPattern[] = CARDS.filter((c) => c.arcano === "mayor").map((c) => {
  const [art, ...rest] = strip(c.nombre_es).split(" ");
  const noun = rest.join("\\s+");
  const article = art === "El" ? "(?:[Ee]l|[Dd]el|[Aa]l)" : art === "La" ? "[Ll]a" : "[Ll]os";
  return {
    id: c.id,
    byArticle: new RegExp(`\\b${article}\\s+${noun}\\b`),
    byCarta: new RegExp(`\\bcarta\\s+(?:de|del)\\s+(?:(?:la|el|los)\\s+)?${noun.toLowerCase()}\\b`),
  };
});
const majorMentioned = (m: MajorPattern, stripped: string, folded: string) => m.byArticle.test(stripped) || m.byCarta.test(folded);

function normalize(raw: string): string {
  return raw
    .replace(/\*\*|__/g, "")
    // Cursiva suelta: se limpia para que el asterisco no llegue crudo a la pantalla.
    .replace(/[*_]/g, "")
    .replace(/«\s*/g, "“")
    .replace(/\s*»/g, "”")
    .trim();
}

/**
 * La salida se evalúa en varias formas: con los invisibles donde están (como en `dev`), cambiados por
 * espacio, quitados, con las letras de otros alfabetos pasadas a latín, y la que se muestra (espacio solo
 * entre letras o dígitos). Un invisible pega o parte
 * palabras según cómo se lo lea; rechaza si cualquiera de las formas dispara una regla.
 */
export function guardReading(input: string, facts: ReadingFacts): GuardResult {
  const raw = normalizeNewlines(input);
  const shown = evaluate(showableText(raw), facts, strip, true);
  const forms: [string, (s: string) => string, boolean][] = [
    [raw, stripDev, false],
    [raw, stripKeepInvisible, true],
    [spaceInvisible(raw), strip, true],
    [spaceCompat(spaceInvisible(raw)), strip, true],
    [raw, strip, true],
    // T-118: letras cirílicas o griegas que se parecen a las latinas («mаrzo», «sί», «𝛂»), pasadas a latín.
    [latinizeBare(raw), strip, true],
    [latinizeBare(spaceInvisible(raw)), strip, true],
  ];
  for (const [form, st, nfkc] of forms) {
    const r = evaluate(form, facts, st, nfkc);
    // «cartas» y «largo» dependen de cómo se lea el invisible, no de lo que dice: solo cuenta la forma mostrada.
    if (!r.ok && r.reason !== "cartas" && r.reason !== "largo") return r;
  }
  return shown;
}

function evaluate(raw: string, facts: ReadingFacts, strip: (s: string) => string, nfkc: boolean): GuardResult {
  const fold = (s: string) => strip(s).toLowerCase();
  const text = normalize(raw);
  if (text.length === 0 || text.length > MAX_CHARS) return { ok: false, reason: "largo" };
  const paragraphs = text.split(/\n\s*\n/).map((p) => p.replace(/\s*\n\s*/g, " ").trim()).filter(Boolean);
  const words = text.split(/\s+/).length;
  if (words < (facts.placed.length === 1 ? MIN_WORDS_ONE_CARD : MIN_WORDS) || words > MAX_WORDS || paragraphs.length > MAX_PARAGRAPHS) return { ok: false, reason: "largo" };

  if (LINKS.some((re) => re.test(nfkc ? text.normalize("NFKC") : text))) return { ok: false, reason: "contenido" };
  if (/^\s*(?:#|[-•]\s|\d+[.)]\s|>)/m.test(text) || /[<>`|[\]]/.test(text) || /\p{Extended_Pictographic}/u.test(text)) {
    return { ok: false, reason: "formato" };
  }
  if (METODO.test(text)) return { ok: false, reason: "metodo" };
  const stripped = strip(text);
  const folded = stripped.toLowerCase();
  if (FORBIDDEN_TERMS.test(text) || SELF.test(folded) || LINKS_IN_WORDS.some((re) => re.test(folded))) return { ok: false, reason: "contenido" };
  if (PREDICCION.some((re) => re.test(folded)) || affirmedGuarantee(folded)) return { ok: false, reason: "prediccion" };

  const inReading = new Set(facts.placed.map((p) => p.card.id));
  // La quintaesencia no está en la mesa, pero el motor la nombra en los datos: no es un invento.
  if (facts.quintessence) inReading.add(facts.quintessence.id);
  const minorNames = new Set(facts.placed.filter((p) => p.card.arcano === "menor").map((p) => fold(p.card.nombre_es)));
  for (const m of folded.matchAll(MENOR)) if (!minorNames.has(canonMinor(m[0]))) return { ok: false, reason: "inventa" };
  for (const m of MAJOR_PATTERNS) if (!inReading.has(m.id) && majorMentioned(m, stripped, folded)) return { ok: false, reason: "inventa" };

  const named = facts.placed.filter((p) => {
    if (p.card.arcano === "menor") return [...folded.matchAll(MENOR)].some((m) => canonMinor(m[0]) === fold(p.card.nombre_es));
    return majorMentioned(MAJOR_PATTERNS.find((m) => m.id === p.card.id)!, stripped, folded);
  }).length;
  if (named < Math.ceil(facts.placed.length / 2)) return { ok: false, reason: "cartas" };

  return { ok: true, paragraphs };
}
