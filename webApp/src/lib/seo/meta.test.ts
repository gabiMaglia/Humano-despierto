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
  DESCRIPTION_MAX, DESCRIPTION_MIN, POSICION_DESCRIPTION_MIN, TITLE_MAX, TITLE_SUFFIX, bodyDescription, oraciones, cardDescription, cardImageAlt, cardOgImage,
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

  // T-118 B1: la descripción nombra planeta y signo o casa. Si sus oraciones ya lo hacen («La Luna en Aries
  // reacciona…») va tal cual; si no, «<posición>: <oraciones>», con la primera sin su mayúscula salvo nombre propio.
  const plano = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const nombra = (t: string, w: string) => new RegExp(`(?<!\\p{L})${plano(w)}(?![\\p{L}\\d])`, "u").test(plano(t));
  const partes = (nombre: string) => {
    const [planeta, lugar] = nombre.split(/ en (.+)/);
    return [planeta!.replace(/^(?:El|La) /, ""), lugar!.replace(/^la /, "")] as const;
  };

  it("las 240 descripciones nombran planeta y signo o casa, miden 120-160 y son oraciones completas, sin “…” ni palabra cortada", () => {
    expect(todas).toHaveLength(240);
    let prefijadas = 0;
    for (const r of todas) {
      const nombre = tituloPosicion(r.planeta, r.tipo, r.clave);
      const [planeta, lugar] = partes(nombre);
      const d = posicionDescription(r.entrada, nombre);
      const id = `${r.planeta}/${r.clave}`;
      expect(nombra(d, planeta) && nombra(d, lugar), `${id}: ${d}`).toBe(true);
      expect(d.length, id).toBeGreaterThanOrEqual(POSICION_DESCRIPTION_MIN);
      expect(d.length, id).toBeLessThanOrEqual(DESCRIPTION_MAX);
      expect(d, id).not.toMatch(/…/);
      expect(d, id).toMatch(/[.!?]$/);
      expect(d, id).not.toMatch(/\s(y|o|de|del|que|no|la|el|en|con|un|una|a|e|u|se|su|al|los|las|por|para|como|es)\.$/i);
      let cuerpo = d;
      if (d.startsWith(`${nombre}: `)) {
        prefijadas++;
        const resto = d.slice(nombre.length + 2);
        cuerpo = `${resto[0]!.toUpperCase()}${resto.slice(1)}`;
        const primera = cuerpo.split(/(?<=[.!?])\s+/)[0]!;
        expect(nombra(primera, planeta) || nombra(primera, lugar), `${id}: repite la posición: ${d}`).toBe(false);
      }
      const fuente = [...oraciones(r.entrada.texto), ...oraciones(r.entrada.luz), ...oraciones(r.entrada.sombra)];
      const clausulas = fuente.flatMap((o) => [...o.replace(/[.!?]+$/, "").matchAll(/[,;:]/g)].map((m) => `${o.slice(0, m.index).trim()}.`));
      const segs = cuerpo.split(/(?<=[.!?])\s+/);
      expect(segs[0], id).not.toMatch(/^[¿¡]/);
      // Cada segmento es una oración completa de la fuente o una cláusula suya cerrada en , ; o :, nunca un fragmento cualquiera.
      for (const seg of segs) expect(fuente.includes(seg) || clausulas.includes(seg), `${id}: ${seg}`).toBe(true);
    }
    expect(prefijadas).toBeGreaterThan(0);
  });

  // Restaurado en la ronda 2 de T-118 (QA D4, P-18.5): con el prefijo quitado, cada segmento es una oración entera.
  it("hoy las 240 son oraciones completas de 120-160 (si T-104 cambia los textos, pueden pasar a cláusula o a 90-119)", () => {
    for (const r of todas) {
      const nombre = tituloPosicion(r.planeta, r.tipo, r.clave);
      const d = posicionDescription(r.entrada, nombre);
      const id = `${r.planeta}/${r.clave}`;
      const resto = d.startsWith(`${nombre}: `) ? d.slice(nombre.length + 2) : d;
      const cuerpo = `${resto[0]!.toUpperCase()}${resto.slice(1)}`;
      const fuente = [...oraciones(r.entrada.texto), ...oraciones(r.entrada.luz), ...oraciones(r.entrada.sombra)];
      expect(cuerpo.split(/(?<=[.!?])\s+/).every((o) => fuente.includes(o)), `${id}: ${d}`).toBe(true);
      expect(d.length).toBeGreaterThanOrEqual(POSICION_DESCRIPTION_MIN);
    }
  });

  // QA T-118 O4: tras los dos puntos (o abriendo sin ser la primera del texto) no va una oración que remite a algo de
  // antes («esto puede…», «ese rasgo…», «en tu caso…», «aquí…»): en la descripción no hay a qué apuntar.
  it("la primera oración no remite a algo que no está", () => {
    const remite = /^(?:esto|esta|este|estos|estas|eso|ese|esa|esos|esas|en tu caso|aqu[ií]|ac[aá])\b|\b(?:aqu[ií]|ac[aá])\b/i;
    const malas: string[] = [];
    for (const r of todas) {
      const nombre = tituloPosicion(r.planeta, r.tipo, r.clave);
      const d = posicionDescription(r.entrada, nombre);
      const resto = d.startsWith(`${nombre}: `) ? d.slice(nombre.length + 2) : d;
      const primera = resto.split(/(?<=[.!?])\s+/)[0]!;
      const abreElTexto = oraciones(r.entrada.texto)[0]!.toLowerCase() === primera.toLowerCase();
      if (!abreElTexto && remite.test(primera)) malas.push(`${r.planeta}/${r.clave}: ${d}`);
    }
    expect(malas).toEqual([]);
  });

  it("sin la posición en sus oraciones lleva el prefijo, y la primera pierde la mayúscula salvo nombre propio", () => {
    const sinNombre = { texto: "Tu energía se mueve despacio y con constancia, y lo que empezás tiende a durar porque le ponés el cuerpo.", luz: "Sabés sostener un esfuerzo largo.", sombra: "¿Cuándo la constancia se vuelve terquedad?" };
    expect(posicionDescription(sinNombre, "Marte en Tauro")).toBe("Marte en Tauro: tu energía se mueve despacio y con constancia, y lo que empezás tiende a durar porque le ponés el cuerpo.");
    const propio = { texto: "Saturno y vos se llevan mejor de lo que parece: la disciplina te sale natural y la usás para sostener lo que te importa.", luz: "x.", sombra: "y." };
    expect(posicionDescription(propio, "El Sol en Leo")).toMatch(/^El Sol en Leo: Saturno y vos/);
    // «Solés» no es «Sol»: la frontera de palabra tiene que entender las letras con tilde.
    const verbo = { texto: "Solés actuar con mayor comodidad en lugares discretos, en trabajos de indagación, de cuidado o de servicio sin exposición.", luz: "x.", sombra: "y." };
    expect(posicionDescription(verbo, "Marte en la casa 12")).toMatch(/^Marte en la casa 12: solés actuar/);
  });

  // Una oración entera vale más que evitar otros dos puntos (T-118 ronda 2): estas seis no tienen otra combinación entera
  // de 120-160 que nombre la posición, y el segundo «:» abre una enumeración. Medido.
  it("con prefijo, la primera oración no trae otros dos puntos (salvo seis, medidas)", () => {
    const con: string[] = [];
    for (const r of todas) {
      const nombre = tituloPosicion(r.planeta, r.tipo, r.clave);
      const d = posicionDescription(r.entrada, nombre);
      if (d.startsWith(`${nombre}: `) && d.slice(nombre.length + 2).split(/(?<=[.!?])\s+/)[0]!.includes(":")) con.push(`${r.planeta}/${r.clave}`);
    }
    expect(con).toEqual(["sol/3", "luna/tauro", "luna/9", "mercurio/5", "saturno/6", "pluton/escorpio"]);
  });

  it("con la posición ya nombrada va sin prefijo", () => {
    const e = { texto: "Marte en Tauro avanza despacio y con constancia, y lo que empieza tiende a durar porque le pone el cuerpo y la paciencia a cada paso.", luz: "x.", sombra: "y." };
    expect(posicionDescription(e, "Marte en Tauro")).toBe(e.texto);
  });

  it("el recorte por cláusula cierra en coma o dos puntos y nunca en palabra suelta", () => {
    const e = { texto: "Es una frase larga que no entra completa en el espacio de una descripción, y por eso necesita cortarse en una coma legible, sin dejar nada colgando al final de la oración que sigue hasta el final de todo.", luz: "Corta.", sombra: "También corta." };
    const d = posicionDescription(e, "Marte en Tauro");
    expect(d).toBe("Marte en Tauro: es una frase larga que no entra completa en el espacio de una descripción, y por eso necesita cortarse en una coma legible.");
    expect(d.length).toBeGreaterThanOrEqual(POSICION_DESCRIPTION_MIN);
    expect(d.length).toBeLessThanOrEqual(DESCRIPTION_MAX);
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
