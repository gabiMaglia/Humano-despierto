// T-108 · Una sola normalización para la pregunta y para la salida del modelo. NFKC primero (el ancho
// completo «ＳＥＮＳＩＢＬＥ：ＮＯ», «１５» pasa a ASCII), después sin caracteres invisibles (guion blando,
// espacios de ancho cero, marcas de dirección): esconden una etiqueta o parten una palabra sin verse.
const INVISIBLE = /[­͏؜ᅟᅠ឴឵᠎​-‏‪-‮⁠-⁤⁪-⁯﻿]/g;

export const removeInvisible = (s: string) => s.replace(INVISIBLE, "");

/** Cada invisible pasa a ser un espacio: así «en​marzo» se lee «en marzo» y no «enmarzo». */
export const spaceInvisible = (s: string) => s.replace(INVISIBLE, " ");

/**
 * El texto que se muestra: sin invisibles, pero con un espacio donde separaban dos letras o dígitos
 * (nunca palabras pegadas).
 */
const BETWEEN_WORDS = new RegExp(`(?<=[\\p{L}\\p{N}])${INVISIBLE.source}+(?=[\\p{L}\\p{N}])`, "gu");
export const showableText = (s: string) => removeInvisible(s.replace(BETWEEN_WORDS, " "));

/** Como `strip` pero deja los invisibles donde están (la forma que leía `dev`). */
export const stripKeepInvisible = (s: string) => s.normalize("NFKC").normalize("NFD").replace(/\p{M}/gu, "").normalize("NFC");

/** Sin tildes ni invisibles, conservando mayúsculas (la guarda distingue «la Fuerza» de «la fuerza»). */
export const strip = (s: string) => removeInvisible(s.normalize("NFKC")).normalize("NFD").replace(/\p{M}/gu, "").normalize("NFC");

/** `strip` y además en minúscula. */
export const fold = (s: string) => strip(s).toLowerCase();
