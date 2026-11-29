import templates from "./data/templates.json";
import { activeSpreads, type Spread } from "./spreads";

export type PosicionTexto = { cartas: number[]; nombre: string; significado: string };
export type GrupoTexto = { titulo: string | null; items: PosicionTexto[] };

/**
 * El texto largo de una página de tirada (SEO-07). Todo sale de spreads.json, de las plantillas de lectura que ya
 * existen y de la regla del sí o no de yes-no.ts: acá no se escribe doctrina nueva.
 */
export type TiradaTexto = {
  resumen: string;
  posiciones: GrupoTexto[];
  lectura: string[];
  decision: string[] | null;
  otras: { href: string; label: string }[];
};

function cantidad(cartas: readonly number[]): string {
  if (cartas.length === 1) return cartas[0] === 1 ? "1 carta" : `${cartas[0]} cartas`;
  return `${cartas.slice(0, -1).join(", ")} o ${cartas.at(-1)} cartas`;
}

function agrupar(spread: Spread): GrupoTexto[] {
  const grupos: GrupoTexto[] = [];
  for (const p of spread.posiciones) {
    const titulo = p.grupo ? (spread.grupos.find((g) => g.clave === p.grupo)?.nombre ?? null) : null;
    let g = grupos.find((x) => x.titulo === titulo);
    if (!g) grupos.push((g = { titulo, items: [] }));
    // Las cartas que repiten posición (Persona A en una tirada de seis) se cuentan una vez.
    const igual = g.items.find((i) => i.nombre === p.nombre && i.significado === p.significado);
    if (igual) igual.cartas.push(p.n);
    else g.items.push({ cartas: [p.n], nombre: p.nombre, significado: p.significado });
  }
  return grupos;
}

const DECISION = [
  "Cada carta del mazo tiene su propia inclinación: sí, no o depende.",
  "Si la carta sale invertida, el sí pasa a depende y el depende pasa a no.",
  "Con tres cartas gana la respuesta que se repite; si las tres difieren, desempata la del centro.",
];

export function tiradaTexto(spread: Spread): TiradaTexto {
  const apertura = templates.apertura as string[];
  const invertidas = spread.allowReversed
    ? "con cartas invertidas, que podés desactivar antes de mezclar"
    : "sin cartas invertidas: todas se leen al derecho";
  return {
    resumen: `${spread.nombre} usa ${cantidad(spread.cartas)} del mazo Rider-Waite de 78 cartas y se lee ${invertidas}.`,
    posiciones: agrupar(spread),
    lectura: [
      "Cada carta se lee según la posición que ocupa: el mismo arcano dice cosas distintas en lugares distintos.",
      apertura[1]!,
      apertura[2]!,
    ],
    decision: spread.slug === "si-o-no" ? DECISION : null,
    otras: activeSpreads().filter((s) => s.slug !== spread.slug).map((s) => ({ href: `/tarot/${s.slug}`, label: s.nombre })),
  };
}
