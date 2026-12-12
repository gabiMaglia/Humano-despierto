// T-108 · Una sola normalización para la pregunta y para la salida del modelo. NFKC primero (el ancho
// completo «ＳＥＮＳＩＢＬＥ：ＮＯ», «１５» pasa a ASCII), después sin caracteres invisibles (guion blando,
// espacios de ancho cero, marcas de dirección): esconden una etiqueta o parten una palabra sin verse.
const INVISIBLE = /[­͏؜ᅟᅠ឴឵᠎​-‏‪-‮⁠-⁤⁦-⁩⁪-⁯⠀︀-️﻿\u{E0000}-\u{E007F}]/gu;

export const removeInvisible = (s: string) => s.replace(INVISIBLE, "");

/** Cada invisible pasa a ser un espacio: así «en​marzo» se lee «en marzo» y no «enmarzo». */
export const spaceInvisible = (s: string) => s.replace(INVISIBLE, " ");

/**
 * El texto que se muestra: sin invisibles. Solo el espacio de ancho cero (U+200B) y WORD JOINER (U+2060)
 * entre dos letras o dígitos dejan un espacio (separaban palabras); el guion blando, ZWJ y ZWNJ forman
 * parte de la palabra y se quitan sin más.
 */
const BETWEEN_WORDS = /(?<=[\p{L}\p{N}])[\u200B\u2060]+(?=[\p{L}\p{N}])/gu;
export const showableText = (s: string) => removeInvisible(s.replace(BETWEEN_WORDS, " "));

/** Saltos de línea de todo tipo (CRLF, CR, VT, FF, NEL, LS, PS) pasan a `\n`. */
export const normalizeNewlines = (s: string) => s.replace(/\r\n|[\r\u000B\u000C\u0085\u2028\u2029]/g, "\n");

/** Cada carácter que NFKC transforma («²», «ª», «ⓐ», «２») queda entre espacios: no pega las palabras de al lado. */
export const spaceCompat = (s: string) => Array.from(s, (c) => (c.normalize("NFKC") === c ? c : ` ${c.normalize("NFKC")} `)).join("");

/** El plegado exacto que usaba `dev`: sin NFKC ni quitar invisibles. */
export const stripDev = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "");

/** Como `strip` pero deja los invisibles donde están (la forma que leía `dev`). */
export const stripKeepInvisible = (s: string) => s.normalize("NFKC").normalize("NFD").replace(/\p{M}/gu, "").normalize("NFC");

/** Sin tildes ni invisibles, conservando mayúsculas (la guarda distingue «la Fuerza» de «la fuerza»). */
export const strip = (s: string) => removeInvisible(s.normalize("NFKC")).normalize("NFD").replace(/\p{M}/gu, "").normalize("NFC");

/** `strip` y además en minúscula. */
export const fold = (s: string) => strip(s).toLowerCase();

// T-118 · Tabla acotada de letras cirílicas y griegas que se confunden con las latinas (NFKC no las toca:
// «Ѕ» U+0405 sigue siendo cirílica). Es una forma más de lectura que se suma a las otras, nunca la reemplaza.
const CONFUSABLES: Record<string, string> = {
  А: "A", В: "B", Е: "E", Ѕ: "S", І: "I", Ј: "J", К: "K", М: "M", Н: "H", О: "O", Р: "P", С: "C", Т: "T", Х: "X", У: "Y", Ү: "Y", Ԛ: "Q", Ԝ: "W", Ӏ: "I",
  а: "a", е: "e", ѕ: "s", і: "i", ј: "j", о: "o", р: "p", с: "c", х: "x", у: "y", ү: "y", ԁ: "d", ԛ: "q", ԝ: "w", һ: "h", ӏ: "l", ѵ: "v",
  Α: "A", Β: "B", Ε: "E", Ζ: "Z", Η: "H", Ι: "I", Κ: "K", Μ: "M", Ν: "N", Ο: "O", Ρ: "P", Τ: "T", Υ: "Y", Χ: "X", Ϲ: "C", Ϳ: "J",
  α: "a", ε: "e", ι: "i", κ: "k", ν: "v", ο: "o", ρ: "p", τ: "t", υ: "u", χ: "x", ϲ: "c", ϳ: "j",
  ı: "i", ȷ: "j",
};
/** Las letras de la tabla, para los tests. */
export const CONFUSABLE_LETTERS = Object.keys(CONFUSABLES);
const CONFUSABLE_RE = new RegExp(`[${CONFUSABLE_LETTERS.join("")}]`, "gu");

/** Las letras de otros alfabetos que se parecen a las latinas pasan a latín; el resto queda igual. */
export const latinize = (s: string) => s.replace(CONFUSABLE_RE, (c) => CONFUSABLES[c]!);

/**
 * Lo mismo después de descomponer y quitar marcas (NFKD): la tabla tiene letras sin tilde, así que «ά», «Ί», «ё» o el
 * griego matemático «𝛂» solo llegan a ella por acá. Incluye a `latinize`: cada letra de la tabla se lee igual
 * (lo fija un test), y además las que llegan con marcas.
 */
// `latinize` va antes también: NFKD cambia alguna letra de la tabla («Ϲ» pasa a «Σ»).
export const latinizeBare = (s: string) => latinize(latinize(s).normalize("NFKD").replace(/\p{M}/gu, ""));

/**
 * Esqueleto para reconocer «SENSlBLE» o «SENS1BLE»: latín, plegado, y l/1/| como «i». Se compara palabra por palabra,
 * nunca con las letras pegadas («en sí bien» pegado contiene el esqueleto de «sensible»). No se usa para las listas de
 * palabras (cambiaría «salud» por «saiud»).
 */
export const skeleton = (s: string) => fold(latinizeBare(s)).replace(/[l1|]/g, "i");
