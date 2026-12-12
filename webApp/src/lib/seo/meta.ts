import type { Card } from "@/lib/tarot/cards";
import { CARD_IMAGE_SIZES } from "@/lib/tarot/image-sizes";
import { SITE_OG_IMAGE } from "@/lib/og/site";

export const SITE_NAME = "Humano Despierto";
export const SITE_LOCALE = "es_AR";
export const SITE_DEFAULT_TITLE = "Humano Despierto — Escuela online de astrología, tarot y autoconocimiento";
export const SITE_DEFAULT_DESCRIPTION =
  "Escuela online de astrología, tarot y autoconocimiento: cursos con docentes, tarot online gratis y carta natal para estudiar a tu ritmo.";

export const DESCRIPTION_MAX = 160;
export const DESCRIPTION_MIN = 70;
// 60 caracteres en la SERP contando el sufijo " — Humano Despierto" del template de la raíz.
export const TITLE_MAX = 60;
export const TITLE_SUFFIX = ` — ${SITE_NAME}`;
export const TITLE_PART_MAX = TITLE_MAX - TITLE_SUFFIX.length;

/** El primer candidato que entra en el template; si ninguno entra, el último (el más corto). */
export function fitTitle(...candidates: string[]): string {
  return candidates.find((c) => c.length <= TITLE_PART_MAX) ?? candidates[candidates.length - 1]!;
}

/** Corta en un límite de palabra, sin dejar puntuación colgando, y cierra con punto. */
export function trimAtWord(text: string, max: number): string {
  if (text.length <= max) return text;
  const room = text.slice(0, max - 1);
  const cut = room.lastIndexOf(" ");
  return `${room.slice(0, cut > 0 ? cut : room.length).replace(/[\s,;:.\-–—(]+$/, "")}.`;
}

type OpenGraphInput = {
  title: string;
  description?: string;
  url: string;
  type?: "website" | "article" | "profile";
  images?: readonly { url: string; width?: number; height?: number; alt?: string }[];
};

/** Un `openGraph` propio reemplaza entero el de la raíz: por eso siteName y locale van acá también. */
export function pageOpenGraph({ title, description, url, type = "website", images = [SITE_OG_IMAGE] }: OpenGraphInput) {
  return { title, description, url, type, siteName: SITE_NAME, locale: SITE_LOCALE, images: [...images] };
}

const KEYWORD_STEPS: readonly (readonly [number, number])[] = [[4, 3], [3, 3], [3, 2], [2, 2], [2, 1], [1, 1]];

export function cardTitle(card: Pick<Card, "nombre_es">): string {
  return fitTitle(`${card.nombre_es}: significado en el tarot`, `${card.nombre_es} en el tarot`, card.nombre_es);
}

export function cardDescription(card: Pick<Card, "nombre_es" | "nombre_en" | "palabras_clave_derecha" | "palabras_clave_invertida">): string {
  const build = (r: number, i: number) =>
    `${card.nombre_es} (${card.nombre_en}) al derecho: ${card.palabras_clave_derecha.slice(0, r).join(", ")}. Invertida: ${card.palabras_clave_invertida.slice(0, i).join(", ")}.`;
  for (const [r, i] of KEYWORD_STEPS) {
    const d = build(r, i);
    if (d.length <= DESCRIPTION_MAX) return d;
  }
  return trimAtWord(build(1, 1), DESCRIPTION_MAX);
}

export function cardImageAlt(card: Pick<Card, "nombre_es" | "arcano">): string {
  return `${card.nombre_es}, arcano ${card.arcano} del tarot`;
}

/** La imagen real de la carta, con su tamaño: la OG de cada ficha ya no es la genérica del sitio. */
export function cardOgImage(card: Pick<Card, "id" | "nombre_es" | "arcano">) {
  const size = CARD_IMAGE_SIZES[card.id];
  return { url: `/tarot/rws/${card.id}.webp`, ...(size ? { width: size[0], height: size[1] } : {}), alt: cardImageAlt(card) };
}

export function spreadTitle(nombre: string): string {
  return fitTitle(`${nombre}: tirada de tarot online`, `${nombre}: tarot online`, nombre);
}

export function fichaTitle(nombre: string): string {
  return fitTitle(`${nombre} en la carta natal: significado`, `${nombre} en la carta natal`, nombre);
}

const lista = (items: readonly string[]) => items.join(", ");

export function signDescription(nombre: string, palabras: readonly string[], elemento: string, modalidad: string): string {
  return trimAtWord(
    `Qué significa ${nombre} en la carta natal: ${lista(palabras)}. Signo de ${elemento}, ${modalidad}, y cómo se vive en cada casa.`,
    DESCRIPTION_MAX,
  );
}

export function bodyDescription(nombre: string, palabras: readonly string[]): string {
  return trimAtWord(`Qué significa ${nombre} en la carta natal: ${lista(palabras)}. Cómo se expresa en cada signo y en cada casa.`, DESCRIPTION_MAX);
}

export function houseDescription(nombre: string, palabras: readonly string[]): string {
  return trimAtWord(`Qué significa la ${nombre.toLowerCase()} en la carta natal: ${lista(palabras)}. Qué áreas de la vida ordena y cómo leerla.`, DESCRIPTION_MAX);
}

/** “carta natal” va siempre en el título: es la consulta; la variante larga solo entra con nombres cortos. */
export function posicionTitle(nombre: string): string {
  return fitTitle(`${nombre}: significado en la carta natal`, `${nombre}: carta natal`);
}

export const POSICION_DESCRIPTION_MIN = 120;
/** Piso de la descripción corta pero completa, cuando ninguna combinación entra en 120-160. */
export const POSICION_DESCRIPTION_FLOOR = 90;

const PALABRAS_SUELTAS = /\s+(y|o|e|u|de|del|que|no|la|el|en|con|un|una|a|se|su|sus|al|los|las|lo|por|para|como|es|te|tu|tus|me|mi|más|muy|cuando|si|ni|pero|sin|sobre|hacia|donde|este|esta|ese|esa)$/iu;

export const oraciones = (texto: string) => texto.match(/[^.!?]+[.!?]+(?=\s|$)/g)?.map((o) => o.trim()) ?? [texto.trim()];

/** Las cláusulas cerradas (cortadas en coma, punto y coma o dos puntos) que se leen como oración: sin palabra suelta al final. */
function cortesDeClausula(oracion: string): string[] {
  const cuerpo = oracion.replace(/[.!?]+$/, "");
  const cortes: string[] = [];
  for (let i = 0; i < cuerpo.length; i++) {
    if (!",;:".includes(cuerpo[i]!)) continue;
    const c = cuerpo.slice(0, i).trim();
    if (c.split(/\s+/).length >= 4 && !PALABRAS_SUELTAS.test(c)) cortes.push(`${c}.`);
  }
  return cortes;
}

/** Todas las combinaciones, en orden, de las oraciones del pool. El pool son unas 10 oraciones: 1024 subconjuntos. */
function subconjuntos(pool: readonly string[]): string[][] {
  const out: string[][] = [];
  for (let mask = 1; mask < 1 << pool.length; mask++) out.push(pool.filter((_, i) => mask & (1 << i)));
  return out;
}

// Nombres propios que abren oraciones de la fuente: conservan la mayúscula después de los dos puntos.
const PROPIOS = /^(?:El Sol|La Luna|Sol|Luna|Mercurio|Venus|Marte|J[uú]piter|Saturno|Urano|Neptuno|Plut[oó]n|Quir[oó]n|Aries|Tauro|G[eé]minis|C[aá]ncer|Leo|Virgo|Libra|Escorpio|Sagitario|Capricornio|Acuario|Piscis)(?![\p{L}\d])/u;
const sinMayuscula = (o: string) => (PROPIOS.test(o) ? o : `${o[0]!.toLowerCase()}${o.slice(1)}`);

// Oraciones que remiten a algo dicho antes: fuera de su lugar en el texto no tienen a qué apuntar.
const REMITE = /^(?:esto|esta|este|estos|estas|eso|ese|esa|esos|esas|en tu caso|aqu[ií]|ac[aá])(?![\p{L}\d])|(?<!\p{L})(?:aqu[ií]|ac[aá])(?!\p{L})/iu;
const plano = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const nombra = (t: string, w: string) => new RegExp(`(?<!\\p{L})${plano(w)}(?![\\p{L}\\d])`, "u").test(plano(t));

/**
 * Descripción de una posición: texto que termina donde termina una idea, sacado de su propio texto, luz y sombra,
 * y que nombra la posición (T-118). Si las oraciones ya nombran planeta y signo o casa van tal cual; si no, llevan
 * delante «Marte en Tauro: », y entonces la primera no repite ni el planeta ni el lugar. Nunca abre con una pregunta.
 * 1) oraciones completas que sumen 120-160 (prefiere abrir con la primera y usar menos oraciones);
 * 2) oraciones completas más una cláusula cerrada en coma, punto y coma o dos puntos;
 * 3) la combinación completa más larga de 90 a 119 (corta pero entera). Nunca “…” ni una frase cortada.
 */
export function posicionDescription(entrada: { texto: string; luz: string; sombra: string }, nombre: string): string {
  const pool = [...oraciones(entrada.texto), ...oraciones(entrada.luz), ...oraciones(entrada.sombra)].slice(0, 10);
  const [planetaConArticulo = nombre, lugarConArticulo = ""] = nombre.split(/ en (.+)/);
  const planeta = planetaConArticulo.replace(/^(?:El|La) /, "");
  const lugar = lugarConArticulo.replace(/^la /, "");
  /** La descripción que sale de estas oraciones, o null si no sirve. */
  const armar = (xs: readonly string[], sinDosPuntos: boolean): string | null => {
    if (xs.length === 0 || /^[¿¡]/.test(xs[0]!)) return null;
    // Solo la primera oración del texto puede remitir a lo de antes («esto», «aquí»): ahí remite a la posición.
    if (xs[0] !== pool[0] && REMITE.test(xs[0]!)) return null;
    const plain = xs.join(" ");
    if (nombra(plain, planeta) && nombra(plain, lugar)) return plain;
    // Tras «Marte en Tauro: » la primera oración no repite la posición, y si se puede no trae otros dos puntos.
    if (nombra(xs[0]!, planeta) || nombra(xs[0]!, lugar) || (sinDosPuntos && xs[0]!.includes(":"))) return null;
    return `${nombre}: ${sinMayuscula(plain)}`;
  };
  const ok = (n: number) => n >= POSICION_DESCRIPTION_MIN && n <= DESCRIPTION_MAX;

  // 1) Oraciones enteras siempre antes que una cláusula (T-118 ronda 2: con el orden al revés, 8 de 240 se cortaban).
  const completas = (sinDosPuntos: boolean) => {
    const cs = subconjuntos(pool).flatMap((c) => {
      const d = armar(c, sinDosPuntos);
      return d && ok(d.length) ? [{ c, d }] : [];
    });
    return cs.length === 0 ? null : cs.sort((a, b) => Number(b.c[0] === pool[0]) - Number(a.c[0] === pool[0]) || a.c.length - b.c.length || b.d.length - a.d.length)[0]!.d;
  };
  const conClausula = (sinDosPuntos: boolean) => {
    let cortada = "";
    for (const base of [[] as string[], ...subconjuntos(pool)]) {
      const desde = base.length ? pool.lastIndexOf(base.at(-1)!) + 1 : 0;
      for (const o of pool.slice(desde)) for (const c of cortesDeClausula(o)) {
        const d = armar([...base, c], sinDosPuntos);
        if (d && ok(d.length) && d.length > cortada.length) cortada = d;
      }
    }
    return cortada || null;
  };
  const cortas = (sinDosPuntos: boolean) => {
    const cs = subconjuntos(pool).flatMap((c) => {
      const d = armar(c, sinDosPuntos);
      return d && d.length >= POSICION_DESCRIPTION_FLOOR && d.length < POSICION_DESCRIPTION_MIN ? [d] : [];
    });
    return cs.length > 0 ? cs.sort((a, b) => b.length - a.length)[0]! : null;
  };

  const elegida = completas(true) ?? completas(false) ?? conClausula(true) ?? conClausula(false) ?? cortas(true) ?? cortas(false);
  if (elegida) return elegida;
  return trimAtWord(`${nombre}: ${sinMayuscula(pool.join(" "))}`, DESCRIPTION_MAX);
}
