import { BODY_NAMES, SIGNS, SIGN_IDS, type BodyId, type SignId } from "./zodiac";

export interface Figura {
  src: string;
  width: number;
  height: number;
  alt: string;
  /** Más alta que ancha: se muestra con más alto para pesar lo mismo que una figura apaisada. */
  alta: boolean;
}

export const CREDITO_SIGNOS = "Johannes Hevelius, “Firmamentum Sobiescianum” (1690), dominio público";
// Quirón y el Nodo Norte salen del mismo atlas de Hevelius que los signos: mismo crédito.
export const CREDITO_PUNTOS = CREDITO_SIGNOS;
export const CREDITO_PLANETAS = "Hans Sebald Beham, “Los siete planetas con los signos del zodíaco” (1539), Rijksmuseum, dominio público (CC0)";

const figura = (src: string, [width, height]: [number, number], alt: string): Figura => ({ src, width, height, alt, alta: height > width * 1.15 });

// Medidas del WebP ya recortado (scripts/astro-figuras): fijas para que la página no se mueva al cargar.
const MEDIDAS_SIGNOS: Record<SignId, [number, number]> = {
  aries: [800, 450],
  tauro: [800, 691],
  geminis: [800, 792],
  cancer: [764, 800],
  leo: [800, 555],
  virgo: [800, 466],
  libra: [800, 683],
  escorpio: [800, 687],
  sagitario: [800, 666],
  capricornio: [800, 590],
  acuario: [800, 689],
  piscis: [800, 571],
};

export const SIGN_IMAGES = Object.fromEntries(
  SIGN_IDS.map((id) => [id, figura(`/astro/signos/${id}.webp`, MEDIDAS_SIGNOS[id], `Figura de ${SIGNS[id].nombre}: grabado de Johannes Hevelius, 1690`)]),
) as Record<SignId, Figura>;

const MEDIDAS_PLANETAS = {
  sol: [540, 800],
  luna: [462, 800],
  mercurio: [524, 800],
  venus: [547, 800],
  marte: [527, 800],
  jupiter: [510, 800],
  saturno: [358, 800],
} as const satisfies Partial<Record<BodyId, [number, number]>>;

export type PlanetaConFigura = keyof typeof MEDIDAS_PLANETAS;

export const PLANET_IMAGES = Object.fromEntries(
  (Object.keys(MEDIDAS_PLANETAS) as PlanetaConFigura[]).map((id) => [
    id,
    figura(`/astro/planetas/${id}.webp`, [...MEDIDAS_PLANETAS[id]], `Figura de ${BODY_NAMES[id]}: grabado de Hans Sebald Beham, 1539`),
  ]),
) as Record<PlanetaConFigura, Figura>;

const MEDIDAS_PUNTOS = {
  quiron: [800, 775],
  nodo_norte: [800, 645],
} as const satisfies Partial<Record<BodyId, [number, number]>>;

export type PuntoConFigura = keyof typeof MEDIDAS_PUNTOS;

// El alt dice qué figura es (la del atlas), no que Hevelius haya dibujado a Quirón o al nodo.
const NOMBRE_FIGURA: Record<PuntoConFigura, string> = { quiron: "del Centauro", nodo_norte: "del Dragón" };

export const POINT_IMAGES = Object.fromEntries(
  (Object.keys(MEDIDAS_PUNTOS) as PuntoConFigura[]).map((id) => [
    id,
    figura(`/astro/puntos/${id}.webp`, [...MEDIDAS_PUNTOS[id]], `Figura ${NOMBRE_FIGURA[id]}: grabado de Johannes Hevelius, 1690`),
  ]),
) as Record<PuntoConFigura, Figura>;

export function figuraDePlaneta(id: BodyId): Figura | undefined {
  return id in PLANET_IMAGES ? PLANET_IMAGES[id as PlanetaConFigura] : undefined;
}

/** Planeta clásico (Beham) o punto con figura (Hevelius); el resto de los cuerpos no tiene. */
export function figuraDeCuerpo(id: BodyId): Figura | undefined {
  return figuraDePlaneta(id) ?? (id in POINT_IMAGES ? POINT_IMAGES[id as PuntoConFigura] : undefined);
}
