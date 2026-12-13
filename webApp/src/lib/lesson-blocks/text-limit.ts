export type TextLimitState = "ok" | "near" | "over";

/** El editor avisa al llegar al 90 % del tope y no deja guardar por encima (la base lo rechazaría igual). */
export function textLimitState(length: number, max: number): TextLimitState {
  if (length > max) return "over";
  return length >= max * 0.9 ? "near" : "ok";
}
