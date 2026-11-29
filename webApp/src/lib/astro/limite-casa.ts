import type { ChartFacts } from "./chart";
import { norm360, type BodyId } from "./zodiac";

/** Convención habitual: un cuerpo a 5° o menos antes de la cúspide siguiente se lee también en esa casa.
 *  Pendiente de confirmar con la dueña (PREGUNTAS-DUENA.md). */
export const LIMITE_CASA_GRADOS = 5;

export type CercaDelLimite = { casa: number; siguiente: number; grados: number };

/** Cuerpos que están cerca de la cúspide de la casa que sigue. Solo con casas Placidus: en signo
 *  entero la cúspide cae siempre en 0° y la cercanía al borde no dice nada. */
export function cercaDelLimite(facts: ChartFacts): Map<BodyId, CercaDelLimite> {
  const out = new Map<BodyId, CercaDelLimite>();
  const houses = facts.houses;
  if (!houses || houses.system !== "placidus") return out;
  for (const b of facts.bodies) {
    if (b.house === null) continue;
    const siguiente = (b.house % 12) + 1;
    const grados = norm360(houses.cusps[siguiente - 1]! - b.lon);
    if (grados <= LIMITE_CASA_GRADOS) out.set(b.id, { casa: b.house, siguiente, grados });
  }
  return out;
}
