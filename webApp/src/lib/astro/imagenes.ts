import { HOUSE_KEYS, type HouseKey } from "./prose";
import { BODY_NAMES, SIGNS, SIGN_IDS, type BodyId, type SignId } from "./zodiac";

export interface Figura {
  src: string;
  width: number;
  height: number;
  alt: string;
  /** Línea de crédito de la serie a la que pertenece (se muestra en la ficha, no en las páginas chicas). */
  credito: string;
  /** Más alta que ancha: se muestra con más alto para pesar lo mismo que una figura apaisada. */
  alta: boolean;
  /** Numeral romano: todos con la misma altura de letra, el ancho lo da el número. */
  numeral?: boolean;
}

// Toda figura es la lámina entera dentro de un marco xilográfico: portada de Lucas Cranach el Viejo y taller (Metropolitan Museum, CC0).
const CREDITO_ORLA = "Marco: Lucas Cranach el Viejo y taller, Metropolitan Museum, dominio público (CC0).";
const ALT_ORLA = ", dentro de un marco de Lucas Cranach el Viejo y taller";

export const CREDITO_SIGNOS = `Johannes Hevelius, “Firmamentum Sobiescianum” (1690), dominio público. ${CREDITO_ORLA}`;
// Quirón y el Nodo Norte salen del mismo atlas de Hevelius que los signos: mismo crédito.
export const CREDITO_PUNTOS = CREDITO_SIGNOS;
export const CREDITO_PLANETAS = `Hans Sebald Beham, “Los siete planetas con los signos del zodíaco” (1539), Rijksmuseum, dominio público (CC0). ${CREDITO_ORLA}`;
export const CREDITO_DIOSES = `Jacopo Caraglio según Rosso Fiorentino, “Dioses y diosas en nichos” (1526), Metropolitan Museum, dominio público (CC0). ${CREDITO_ORLA}`;
export const CREDITO_URANO = `Georg Pencz, “Astronomía” de las siete artes liberales (1539–1543), Rijksmuseum, dominio público (CC0). ${CREDITO_ORLA}`;
export const CREDITO_LILITH = `Jan Saenredam según Hendrick Goltzius, “La Caída” (1597), Rijksmuseum, dominio público. ${CREDITO_ORLA}`;
export const CREDITO_NUMERALES = "Letras de Luca Pacioli, “De divina proportione” (1509), Metropolitan Museum, dominio público";

const figura = (src: string, [width, height]: [number, number], alt: string, credito: string): Figura => ({
  src, width, height, alt, credito, alta: height > width * 1.15,
});

// Medidas del WebP ya recortado (scripts/astro-figuras): fijas para que la página no se mueva al cargar.
const MEDIDAS_SIGNOS: Record<SignId, [number, number]> = {
  aries: [604, 540],
  tauro: [632, 637],
  geminis: [662, 737],
  cancer: [650, 747],
  leo: [613, 572],
  virgo: [603, 538],
  libra: [645, 682],
  escorpio: [635, 648],
  sagitario: [637, 652],
  capricornio: [628, 624],
  acuario: [637, 653],
  piscis: [604, 543],
};

export const SIGN_IMAGES = Object.fromEntries(
  SIGN_IDS.map((id) => [id, figura(`/astro/signos/${id}.webp`, MEDIDAS_SIGNOS[id], `Figura de ${SIGNS[id].nombre}: grabado de Johannes Hevelius, 1690${ALT_ORLA}`, CREDITO_SIGNOS)]),
) as Record<SignId, Figura>;

// Los siete planetas clásicos son de Beham; Neptuno y Plutón, de Caraglio; Urano, la Astronomía de Pencz (no hay iconografía de época de Urano).
const MEDIDAS_PLANETAS = {
  sol: [463, 676],
  luna: [457, 674],
  mercurio: [467, 678],
  venus: [460, 674],
  marte: [462, 676],
  jupiter: [460, 674],
  saturno: [457, 674],
  neptuno: [350, 633],
  pluton: [360, 637],
  urano: [460, 674],
} as const satisfies Partial<Record<BodyId, [number, number]>>;

export type PlanetaConFigura = keyof typeof MEDIDAS_PLANETAS;
const DE_CARAGLIO: readonly PlanetaConFigura[] = ["neptuno", "pluton"];

export const PLANET_IMAGES = Object.fromEntries(
  (Object.keys(MEDIDAS_PLANETAS) as PlanetaConFigura[]).map((id) => {
    const caraglio = DE_CARAGLIO.includes(id);
    if (id === "urano") return [id, figura("/astro/planetas/urano.webp", [...MEDIDAS_PLANETAS.urano], `La Astronomía: grabado de Georg Pencz, hacia 1540${ALT_ORLA}`, CREDITO_URANO)];
    return [
      id,
      figura(
        `/astro/planetas/${id}.webp`,
        [...MEDIDAS_PLANETAS[id]],
        caraglio ? `Figura de ${BODY_NAMES[id]}: grabado de Jacopo Caraglio según Rosso Fiorentino, 1526${ALT_ORLA}` : `Figura de ${BODY_NAMES[id]}: grabado de Hans Sebald Beham, 1539${ALT_ORLA}`,
        caraglio ? CREDITO_DIOSES : CREDITO_PLANETAS,
      ),
    ];
  }),
) as Record<PlanetaConFigura, Figura>;

const MEDIDAS_PUNTOS = {
  quiron: [659, 726],
  nodo_norte: [603, 729],
  lilith_media: [425, 662],
} as const satisfies Partial<Record<BodyId, [number, number]>>;

export type PuntoConFigura = keyof typeof MEDIDAS_PUNTOS;

// El alt dice qué figura es (la del atlas), no que Hevelius haya dibujado a Quirón o al nodo.
const NOMBRE_FIGURA: Record<PuntoConFigura, string> = { quiron: "del Centauro", nodo_norte: "del Dragón", lilith_media: "" };

export const POINT_IMAGES = Object.fromEntries(
  (Object.keys(MEDIDAS_PUNTOS) as PuntoConFigura[]).map((id) => id === "lilith_media"
    ? [id, figura("/astro/puntos/lilith_media.webp", [...MEDIDAS_PUNTOS.lilith_media], `La Caída, con la serpiente de rostro de mujer: grabado de Jan Saenredam según Hendrick Goltzius, 1597${ALT_ORLA}`, CREDITO_LILITH)]
    : [
    id,
    figura(`/astro/puntos/${id}.webp`, [...MEDIDAS_PUNTOS[id]], `Figura ${NOMBRE_FIGURA[id]}: grabado de Johannes Hevelius, 1690${ALT_ORLA}`, CREDITO_PUNTOS),
  ]),
) as Record<PuntoConFigura, Figura>;

export function figuraDePlaneta(id: BodyId): Figura | undefined {
  return id in PLANET_IMAGES ? PLANET_IMAGES[id as PlanetaConFigura] : undefined;
}

/** Todo planeta y todo punto tiene figura (Beham, Caraglio, Pencz, Hevelius, Saenredam). */
export function figuraDeCuerpo(id: BodyId): Figura | undefined {
  return figuraDePlaneta(id) ?? (id in POINT_IMAGES ? POINT_IMAGES[id as PuntoConFigura] : undefined);
}

// Numerales I a XII compuestos con las letras I, V y X de Pacioli (scripts/astro-figuras/numerales.mjs): 300 px de alto.
const ANCHOS_NUMERALES = [67, 155, 243, 401, 313, 401, 489, 577, 370, 282, 370, 458];
const ROMANOS = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];

export const CASA_IMAGES = Object.fromEntries(
  HOUSE_KEYS.map((n, i) => [
    n,
    {
      ...figura(`/astro/casas/${n}.webp`, [ANCHOS_NUMERALES[i]!, 300], `Numeral romano ${ROMANOS[i]} de la casa ${n}, compuesto con letras de “De divina proportione”, de Luca Pacioli (1509)`, CREDITO_NUMERALES),
      numeral: true,
    },
  ]),
) as Record<HouseKey, Figura>;

export function figuraDeCasa(n: HouseKey): Figura {
  return CASA_IMAGES[n];
}
