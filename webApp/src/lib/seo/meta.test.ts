import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CARDS } from "@/lib/tarot/cards";
import { CARD_IMAGE_SIZES } from "@/lib/tarot/image-sizes";
import { activeSpreads } from "@/lib/tarot/spreads";
import { HOUSE_KEYS, TEMPLATES } from "@/lib/astro/prose";
import { BODY_IDS, SIGNS, SIGN_IDS } from "@/lib/astro/zodiac";
import { POSICION_RUTAS, resolverPosicion, tituloPosicion } from "@/lib/astro/posicion-rutas";
import { CATALOGO, DIARIO, DOCENTES } from "@/content/site-copy";
import {
  DESCRIPTION_MAX, DESCRIPTION_MIN, POSICION_DESCRIPTION_FLOOR, POSICION_DESCRIPTION_MIN, TITLE_MAX, TITLE_SUFFIX, bodyDescription, oraciones, cardDescription, cardImageAlt, cardOgImage,
  cardTitle, fichaTitle, houseDescription, pageOpenGraph, posicionDescription, posicionTitle, signDescription, spreadTitle, trimAtWord,
} from "./meta";
import { buildLlmsTxt } from "./llms";

const withSuffix = (t: string) => `${t}${TITLE_SUFFIX}`;
const read = (f: string) => readFileSync(new URL(f, import.meta.url), "utf8");

describe("T-099 · descriptions", () => {
  it("las 78 cartas entran en 160 y terminan en frase completa", () => {
    expect(CARDS).toHaveLength(78);
    for (const c of CARDS) {
      const d = cardDescription(c);
      expect(d.length, c.id).toBeLessThanOrEqual(DESCRIPTION_MAX);
      expect(d.length, c.id).toBeGreaterThanOrEqual(DESCRIPTION_MIN);
      expect(d, c.id).toMatch(/\.$/);
      expect(d, c.id).toContain("Invertida:");
    }
  });

  it("las fichas de carta natal (signos, planetas, casas) tienen entre 70 y 160", () => {
    const all: [string, string][] = [
      ...SIGN_IDS.map((s): [string, string] => [s, signDescription(TEMPLATES.signos[s].nombre, TEMPLATES.signos[s].palabras_clave, SIGNS[s].elemento, SIGNS[s].modalidad)]),
      ...BODY_IDS.map((b): [string, string] => [b, bodyDescription(TEMPLATES.cuerpos[b].nombre, TEMPLATES.cuerpos[b].palabras_clave)]),
      ...HOUSE_KEYS.map((n): [string, string] => [`casa-${n}`, houseDescription(TEMPLATES.casas[n].nombre, TEMPLATES.casas[n].palabras_clave)]),
    ];
    expect(all).toHaveLength(37);
    for (const [id, d] of all) {
      expect(d.length, id).toBeGreaterThanOrEqual(DESCRIPTION_MIN);
      expect(d.length, id).toBeLessThanOrEqual(DESCRIPTION_MAX);
    }
  });

  it("las tiradas entran en 160", () => {
    for (const s of activeSpreads()) expect(trimAtWord(s.descripcion, DESCRIPTION_MAX).length, s.slug).toBeLessThanOrEqual(DESCRIPTION_MAX);
  });

  it("/tarot y los listados entran en 160", () => {
    const tarot = /description: "([^"]+)"/.exec(read("../../app/(marketing)/tarot/page.tsx"))![1]!;
    expect(tarot.length).toBeLessThanOrEqual(DESCRIPTION_MAX);
    for (const d of [CATALOGO.metaDescription, DIARIO.metaDescription, DOCENTES.metaDescription]) expect(d.length).toBeLessThanOrEqual(DESCRIPTION_MAX);
  });

  it("trimAtWord corta en límite de palabra", () => {
    const t = trimAtWord("uno dos tres cuatro cinco seis", 20);
    expect(t).toBe("uno dos tres.");
    expect(t.length).toBeLessThanOrEqual(20);
  });
});

describe("T-099 · titles con el sufijo del template", () => {
  it("cartas, fichas, tiradas y páginas estáticas entran en 60", () => {
    const titles: [string, string][] = [
      ...CARDS.map((c): [string, string] => [c.id, cardTitle(c)]),
      ...SIGN_IDS.map((s): [string, string] => [s, fichaTitle(TEMPLATES.signos[s].nombre)]),
      ...BODY_IDS.map((b): [string, string] => [b, fichaTitle(TEMPLATES.cuerpos[b].nombre)]),
      ...HOUSE_KEYS.map((n): [string, string] => [`casa-${n}`, fichaTitle(TEMPLATES.casas[n].nombre)]),
      ...activeSpreads().map((s): [string, string] => [s.slug, spreadTitle(s.nombre)]),
    ];
    for (const f of ["tarot/page.tsx", "tarot/cartas/page.tsx", "carta-natal/page.tsx"]) {
      titles.push([f, /^\s*title: "([^"]+)"/m.exec(read(`../../app/(marketing)/${f}`))![1]!]);
    }
    titles.push(["cursos", "Cursos"], ["diario", DIARIO.title], ["guias", DOCENTES.metaTitle]);
    for (const [id, t] of titles) expect(withSuffix(t).length, `${id}: ${t}`).toBeLessThanOrEqual(TITLE_MAX);
  });
});

describe("T-099 · Open Graph y alt de las cartas", () => {
  it("pageOpenGraph trae siteName, locale es_AR y url", () => {
    expect(pageOpenGraph({ title: "x", url: "/tarot" })).toMatchObject({ siteName: "Humano Despierto", locale: "es_AR", url: "/tarot" });
  });

  it("el alt nombra la carta", () => {
    const sol = CARDS.find((c) => c.id === "el-sol")!;
    expect(cardImageAlt(sol)).toBe("El Sol, arcano mayor del tarot");
  });

  it("la OG de cada carta es su escaneo, con su tamaño", () => {
    for (const c of CARDS) {
      const img = cardOgImage(c);
      expect(img.url).toBe(`/tarot/rws/${c.id}.webp`);
      expect(img.width, c.id).toBeGreaterThan(300);
      expect(img.height).toBe(600);
    }
  });

  it("CARD_IMAGE_SIZES coincide con el encabezado real de cada .webp", () => {
    for (const [id, [w, h]] of Object.entries(CARD_IMAGE_SIZES)) {
      const b = readFileSync(new URL(`../../../public/tarot/rws/${id}.webp`, import.meta.url));
      expect(b.toString("ascii", 0, 4)).toBe("RIFF");
      const kind = b.toString("ascii", 12, 16);
      let rw: number, rh: number;
      if (kind === "VP8 ") { rw = b.readUInt16LE(26) & 0x3fff; rh = b.readUInt16LE(28) & 0x3fff; }
      else if (kind === "VP8L") { const v = b.readUInt32LE(21); rw = (v & 0x3fff) + 1; rh = ((v >> 14) & 0x3fff) + 1; }
      else { rw = b.readUIntLE(24, 3) + 1; rh = b.readUIntLE(27, 3) + 1; }
      expect([rw, rh], id).toEqual([w, h]);
    }
  });
});

describe("T-099 · llms.txt", () => {
  it("lista las secciones con URLs absolutas", () => {
    const txt = buildLlmsTxt("https://ejemplo.test");
    for (const p of ["/tarot", "/tarot/cartas", "/tarot/cartas/el-sol", "/carta-natal", "/carta-natal/signos/aries", "/cursos", "/diario"]) expect(txt).toContain(`(https://ejemplo.test${p})`);
    expect(txt).not.toMatch(/\]\(\//);
    expect(txt.startsWith("# Humano Despierto")).toBe(true);
  });
});

describe("T-103 · páginas de posición", () => {
  const todas = POSICION_RUTAS.map((r) => resolverPosicion(r.slug, r.posicion)!);

  it("las 240 descripciones: 90-160 (hoy todas 120-160), oraciones completas, sin “…” ni palabra cortada", () => {
    expect(todas).toHaveLength(240);
    for (const r of todas) {
      const d = posicionDescription(r.entrada);
      const id = `${r.planeta}/${r.clave}`;
      expect(d.length, id).toBeGreaterThanOrEqual(POSICION_DESCRIPTION_FLOOR);
      expect(d.length, id).toBeLessThanOrEqual(DESCRIPTION_MAX);
      expect(d, id).not.toMatch(/…/);
      expect(d, id).toMatch(/[.!?]$/);
      expect(d, id).not.toMatch(/\s(y|o|de|del|que|no|la|el|en|con|un|una|a|e|u|se|su|al|los|las|por|para|como|es)\.$/i);
      // Cada segmento es una oración completa de la fuente o una cláusula suya cerrada en , ; o :, nunca un fragmento cualquiera.
      const fuente = [...oraciones(r.entrada.texto), ...oraciones(r.entrada.luz), ...oraciones(r.entrada.sombra)];
      const clausulas = fuente.flatMap((o) => [...o.replace(/[.!?]+$/, "").matchAll(/[,;:]/g)].map((m) => `${o.slice(0, m.index).trim()}.`));
      for (const seg of d.split(/(?<=[.!?])\s+/)) expect(fuente.includes(seg) || clausulas.includes(seg), `${id}: ${seg}`).toBe(true);
    }
  });

  it("hoy las 240 son oraciones completas de 120-160 (si T-104 cambia los textos, pueden pasar a cláusula o a 90-119)", () => {
    for (const r of todas) {
      const d = posicionDescription(r.entrada);
      const fuente = [...oraciones(r.entrada.texto), ...oraciones(r.entrada.luz), ...oraciones(r.entrada.sombra)];
      expect(d.split(/(?<=[.!?])\s+/).every((o) => fuente.includes(o)), `${r.planeta}/${r.clave}`).toBe(true);
      expect(d.length).toBeGreaterThanOrEqual(POSICION_DESCRIPTION_MIN);
    }
  });

  it("el recorte por cláusula cierra en coma o dos puntos y nunca en palabra suelta", () => {
    const e = { texto: "Es una frase muy larga que no entra completa en el espacio disponible para una descripción, y por eso necesita cortarse bien en una coma legible, sin dejar nada colgando al final de la oración que sigue hasta el final de todo.", luz: "Corta.", sombra: "También corta." };
    const d = posicionDescription(e);
    expect(d).toBe("Es una frase muy larga que no entra completa en el espacio disponible para una descripción, y por eso necesita cortarse bien en una coma legible.");
    expect(d.length).toBeGreaterThanOrEqual(POSICION_DESCRIPTION_MIN);
    expect(d.length).toBeLessThanOrEqual(DESCRIPTION_MAX);
    expect(d).not.toMatch(/…/);
  });

  it("la descripción de marte/tauro ya no se corta en una palabra suelta", () => {
    const d = posicionDescription(resolverPosicion("marte", "tauro")!.entrada);
    expect(d).not.toMatch(/ y no\.$/);
  });

  it("los 240 títulos nombran la posición, dicen “carta natal” y entran en 60 con el sufijo", () => {
    for (const r of todas) {
      const nombre = tituloPosicion(r.planeta, r.tipo, r.clave);
      const t = posicionTitle(nombre);
      expect(t.startsWith(nombre), nombre).toBe(true);
      expect(t, nombre).toContain("carta natal");
      expect(`${t}${TITLE_SUFFIX}`.length, t).toBeLessThanOrEqual(TITLE_MAX);
    }
  });
});
