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
