import { SIGNS, SIGN_IDS, type SignId } from "./zodiac";

export interface FiguraSigno {
  src: string;
  width: number;
  height: number;
  alt: string;
}

export const CREDITO_FIGURAS = "Johannes Hevelius, “Firmamentum Sobiescianum” (1690), dominio público";

// Medidas del WebP ya recortado (scripts/astro-signos): fijas para que la página no se mueva al cargar.
const MEDIDAS: Record<SignId, [number, number]> = {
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
  SIGN_IDS.map((id) => {
    const [width, height] = MEDIDAS[id];
    return [id, { src: `/astro/signos/${id}.webp`, width, height, alt: `Figura de ${SIGNS[id].nombre}: grabado de Johannes Hevelius, 1690` }];
  }),
) as Record<SignId, FiguraSigno>;
