import { ASPECTS, type Aspect, type AspectPoint, type Orbs, DEFAULT_ORBS, aspectPoints, findAspects } from "./aspects";

export { DEFAULT_ORBS, type Orbs };

export const ORB_MIN = 0;
// Más de 12° deja de ser un aspecto para casi cualquier escuela, y por encima de 15° el sextil y la
// cuadratura se pisarían (`findAspects` se queda con el primero que encaje).
export const ORB_MAX = 12;
export const ORB_PASO = 1;
export const ORBES_KEY = "hd.carta.orbes";

export interface OrbsStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** Los aspectos de una carta ya calculada con otros orbes: no hace falta volver a pedir posiciones. */
export function aspectsFor(facts: { bodies: readonly AspectPoint[]; angles: { asc: number; mc: number } | null }, orbs: Orbs): Aspect[] {
  return findAspects(aspectPoints(facts), orbs);
}

/** Al medio grado más cercano y dentro de los límites; null si no es un número. */
export function clampOrb(v: number): number | null {
  if (!Number.isFinite(v)) return null;
  return Math.min(ORB_MAX, Math.max(ORB_MIN, Math.round(v * 2) / 2));
}

export function esDeLosDelSitio(orbs: Orbs): boolean {
  return ASPECTS.every((a) => orbs[a.id] === DEFAULT_ORBS[a.id]);
}

/** Lo guardado se valida entero: un valor roto o a medias vuelve a los del sitio, no a una mezcla. */
export function parseOrbs(raw: string | null): Orbs | null {
  if (!raw) return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof data !== "object" || data === null || Array.isArray(data)) return null;
  const rec = data as Record<string, unknown>;
  const out = {} as Orbs;
  for (const { id } of ASPECTS) {
    const v = rec[id];
    if (typeof v !== "number" || !Number.isFinite(v) || v < ORB_MIN || v > ORB_MAX) return null;
    out[id] = clampOrb(v)!;
  }
  return out;
}

function defaultStorage(): OrbsStorage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

// En modo privado o con datos bloqueados el storage puede tirar: la carta sigue andando sin recordar.
export function readOrbs(storage: OrbsStorage | null = defaultStorage()): Orbs | null {
  try {
    return parseOrbs(storage?.getItem(ORBES_KEY) ?? null);
  } catch {
    return null;
  }
}

export function writeOrbs(orbs: Orbs, storage: OrbsStorage | null = defaultStorage()): boolean {
  try {
    if (!storage) return false;
    storage.setItem(ORBES_KEY, JSON.stringify(orbs));
    return true;
  } catch {
    return false;
  }
}
