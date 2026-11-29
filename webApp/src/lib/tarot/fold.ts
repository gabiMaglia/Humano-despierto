// T-108 · Una sola normalización para la pregunta y para la salida del modelo. NFKC primero (el ancho
// completo «ＳＥＮＳＩＢＬＥ：ＮＯ», «１５» pasa a ASCII), después sin caracteres invisibles (guion blando,
// espacios de ancho cero, marcas de dirección): esconden una etiqueta o parten una palabra sin verse.
const INVISIBLE = /[­͏؜ᅟᅠ឴឵᠎​-‏‪-‮⁠-⁤⁪-⁯﻿]/g;

export const removeInvisible = (s: string) => s.replace(INVISIBLE, "");

/** Sin tildes ni invisibles, conservando mayúsculas (la guarda distingue «la Fuerza» de «la fuerza»). */
export const strip = (s: string) => removeInvisible(s.normalize("NFKC")).normalize("NFD").replace(/\p{M}/gu, "").normalize("NFC");

/** `strip` y además en minúscula. */
export const fold = (s: string) => strip(s).toLowerCase();
