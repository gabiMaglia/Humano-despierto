import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { BODY_NAMES, BODY_IDS, SIGNS, SIGN_IDS } from "./zodiac";
import { HOUSE_KEYS } from "./prose";
import { CASA_IMAGES, CREDITO_DIOSES, CREDITO_LILITH, CREDITO_NUMERALES, CREDITO_URANO, CREDITO_PLANETAS, CREDITO_PUNTOS, CREDITO_SIGNOS, PLANET_IMAGES, POINT_IMAGES, SIGN_IMAGES, figuraDeCasa, figuraDeCuerpo, figuraDePlaneta } from "./imagenes";

// La imagen es la lámina entera dentro de un marco (T-114, T-115): ~125 a 225 kB medidos a 500 px de encuadre y calidad 66 (T-115, marco de Cranach).
// Con 250 kB queda margen para rehacerlas con el papel original sin cambiar el tope; la silueta anterior pesaba <120 kB.
const TOPE_KB = 250;
const ORLA = " dentro de un marco de Lucas Cranach el Viejo y taller";
const publico = (src: string) => join(process.cwd(), "public", src);

// Cabecera de un WebP con alfa (VP8X): ancho y alto menos uno en 3 bytes cada uno.
function medidas(ruta: string) {
  const b = readFileSync(ruta);
  expect(b.toString("ascii", 0, 4)).toBe("RIFF");
  expect(b.toString("ascii", 8, 12)).toBe("WEBP");
  expect(b.toString("ascii", 12, 16)).toBe("VP8X");
  expect(b[20]! & 0x10, "debe llevar canal alfa").toBe(0x10);
  return { width: b.readUIntLE(24, 3) + 1, height: b.readUIntLE(27, 3) + 1 };
}

describe("T-109 · figuras de los signos", () => {
  it("hay una figura por cada signo, ni más ni menos", () => {
    expect(Object.keys(SIGN_IMAGES).sort()).toEqual([...SIGN_IDS].sort());
  });

  it.each(SIGN_IDS)("%s: el archivo existe, es WebP con alfa y sus medidas son las declaradas", (id) => {
    const img = SIGN_IMAGES[id];
    expect(img.src).toBe(`/astro/signos/${id}.webp`);
    expect(existsSync(publico(img.src))).toBe(true);
    expect(medidas(publico(img.src))).toEqual({ width: img.width, height: img.height });
  });

  it.each(SIGN_IDS)("%s: pesa lo razonable para una cabecera", (id) => {
    const kb = readFileSync(publico(SIGN_IMAGES[id].src)).length / 1024;
    expect(kb).toBeLessThan(TOPE_KB);
  });

  it.each(SIGN_IDS)("%s: el texto alternativo dice qué es, de quién y de qué año", (id) => {
    const { alt } = SIGN_IMAGES[id];
    expect(alt).toContain(SIGNS[id].nombre);
    expect(alt).toContain("Hevelius");
    expect(alt).toContain("1690");
    expect(alt).toContain(ORLA.trim());
  });

  it("el crédito nombra autor, obra, año y dominio público", () => {
    expect(CREDITO_SIGNOS).toBe("Johannes Hevelius, “Firmamentum Sobiescianum” (1690), dominio público. Marco: Lucas Cranach el Viejo y taller, Metropolitan Museum, dominio público (CC0).");
  });
});

const CLASICOS = ["sol", "luna", "mercurio", "venus", "marte", "jupiter", "saturno"] as const;
const DIOSES = ["neptuno", "pluton"] as const;
const CON_PLANCHA_PROPIA = ["urano"] as const;

describe("T-111 · figuras de los planetas clásicos", () => {
  it("hay figura para los siete clásicos (Beham), Neptuno y Plutón (Caraglio) y Urano (Pencz); los puntos van en su catálogo", () => {
    expect(Object.keys(PLANET_IMAGES).sort()).toEqual([...CLASICOS, ...DIOSES, ...CON_PLANCHA_PROPIA].sort());
    for (const id of BODY_IDS) expect(figuraDePlaneta(id) !== undefined).toBe(([...CLASICOS, ...DIOSES, ...CON_PLANCHA_PROPIA] as readonly string[]).includes(id));
  });

  it.each(CLASICOS)("%s: el archivo existe, es WebP con alfa y sus medidas son las declaradas", (id) => {
    const img = PLANET_IMAGES[id];
    expect(img.src).toBe(`/astro/planetas/${id}.webp`);
    expect(existsSync(publico(img.src))).toBe(true);
    expect(medidas(publico(img.src))).toEqual({ width: img.width, height: img.height });
  });

  it.each(CLASICOS)("%s: pesa lo razonable para una cabecera", (id) => {
    expect(readFileSync(publico(PLANET_IMAGES[id].src)).length / 1024).toBeLessThan(TOPE_KB);
  });

  it.each(CLASICOS)("%s: el texto alternativo dice qué es, de quién y de qué año", (id) => {
    const { alt } = PLANET_IMAGES[id];
    expect(alt).toContain(BODY_NAMES[id]);
    expect(alt).toContain("Beham");
    expect(alt).toContain("1539");
    expect(alt).toContain(ORLA.trim());
  });

  it("«alta» sale de la proporción real del archivo: los siete de Beham y los dos de Caraglio lo son", () => {
    for (const id of [...CLASICOS, ...DIOSES, ...CON_PLANCHA_PROPIA]) expect(PLANET_IMAGES[id].alta).toBe(true);
    for (const f of [...Object.values(SIGN_IMAGES), ...Object.values(POINT_IMAGES), ...Object.values(PLANET_IMAGES)]) expect(f.alta).toBe(f.height > f.width * 1.15);
  });

  it("las 23 imágenes enmarcadas miden entre 600 y 800 px de lado mayor (el marco se arma sobre un encuadre de ~500 px)", () => {
    for (const f of [...Object.values(SIGN_IMAGES), ...Object.values(POINT_IMAGES), ...Object.values(PLANET_IMAGES)]) {
      expect(Math.max(f.width, f.height)).toBeGreaterThanOrEqual(600);
      expect(Math.max(f.width, f.height)).toBeLessThanOrEqual(800);
    }
  });

  it("ningún texto vigente nombra a Holbein ni al British Museum", () => {
    for (const f of [...Object.values(SIGN_IMAGES), ...Object.values(POINT_IMAGES), ...Object.values(PLANET_IMAGES)]) {
      expect(f.alt + f.credito).not.toMatch(/Holbein|British/);
      expect(f.credito).toContain("Lucas Cranach el Viejo");
    }
  });

  it("el crédito nombra autor, obra, año, museo y licencia, entre comillas dobles", () => {
    expect(CREDITO_PLANETAS).toBe("Hans Sebald Beham, “Los siete planetas con los signos del zodíaco” (1539), Rijksmuseum, dominio público (CC0). Marco: Lucas Cranach el Viejo y taller, Metropolitan Museum, dominio público (CC0).");
    expect(CREDITO_PLANETAS + CREDITO_SIGNOS).not.toMatch(/[«»]/);
  });
});

const PUNTOS = ["quiron", "nodo_norte", "lilith_media"] as const;

describe("T-112 · figuras de Quirón y del Nodo Norte", () => {
  it("hay figura para los tres puntos y ya no queda ningún cuerpo sin figura", () => {
    expect(Object.keys(POINT_IMAGES).sort()).toEqual([...PUNTOS].sort());
    for (const id of BODY_IDS) {
      expect(figuraDeCuerpo(id), id).toBeDefined();
    }
    expect(figuraDePlaneta("quiron")).toBeUndefined();
    expect(figuraDeCuerpo("marte")).toBe(PLANET_IMAGES.marte);
    expect(figuraDeCuerpo("quiron")).toBe(POINT_IMAGES.quiron);
  });

  it.each(PUNTOS)("%s: el archivo existe, es WebP con alfa, pesa poco y sus medidas son las declaradas", (id) => {
    const img = POINT_IMAGES[id];
    expect(img.src).toBe(`/astro/puntos/${id}.webp`);
    expect(existsSync(publico(img.src))).toBe(true);
    expect(medidas(publico(img.src))).toEqual({ width: img.width, height: img.height });
    expect(readFileSync(publico(img.src)).length / 1024).toBeLessThan(TOPE_KB);
  });

  it("el texto alternativo dice qué figura es y no afirma que Hevelius dibujó a Quirón ni al nodo", () => {
    expect(POINT_IMAGES.quiron.alt).toBe(`Figura del Centauro: grabado de Johannes Hevelius, 1690,${ORLA}`);
    expect(POINT_IMAGES.nodo_norte.alt).toBe(`Figura del Dragón: grabado de Johannes Hevelius, 1690,${ORLA}`);
    for (const id of PUNTOS) expect(POINT_IMAGES[id].alt).not.toMatch(/Quir|Nodo/);
  });

  it("el crédito es el del atlas de Hevelius, con comillas dobles", () => {
    expect(CREDITO_PUNTOS).toBe(CREDITO_SIGNOS);
    expect(CREDITO_PUNTOS).not.toBe(CREDITO_PLANETAS);
  });
});

describe("T-113 · Neptuno y Plutón de Caraglio", () => {
  it.each(DIOSES)("%s: el archivo existe, es WebP con alfa, pesa poco y sus medidas son las declaradas", (id) => {
    const img = PLANET_IMAGES[id];
    expect(img.src).toBe(`/astro/planetas/${id}.webp`);
    expect(existsSync(publico(img.src))).toBe(true);
    expect(medidas(publico(img.src))).toEqual({ width: img.width, height: img.height });
    expect(readFileSync(publico(img.src)).length / 1024).toBeLessThan(TOPE_KB);
  });

  it.each(DIOSES)("%s: el alt nombra al dios, al grabador y el año; el crédito es el de Caraglio", (id) => {
    const { alt, credito } = PLANET_IMAGES[id];
    expect(alt).toBe(`Figura de ${BODY_NAMES[id]}: grabado de Jacopo Caraglio según Rosso Fiorentino, 1526,${ORLA}`);
    expect(credito).toBe(CREDITO_DIOSES);
  });

  it("el crédito de Caraglio nombra autor, obra, año, museo y licencia, con comillas dobles", () => {
    expect(CREDITO_DIOSES).toBe("Jacopo Caraglio según Rosso Fiorentino, “Dioses y diosas en nichos” (1526), Metropolitan Museum, dominio público (CC0). Marco: Lucas Cranach el Viejo y taller, Metropolitan Museum, dominio público (CC0).");
    expect(CREDITO_DIOSES).not.toMatch(/[«»]/);
  });

  it("cada serie lleva su crédito en cada figura", () => {
    for (const id of CLASICOS) expect(PLANET_IMAGES[id].credito).toBe(CREDITO_PLANETAS);
    expect(PLANET_IMAGES.urano.credito).toBe(CREDITO_URANO);
    expect(POINT_IMAGES.lilith_media.credito).toBe(CREDITO_LILITH);
    for (const id of SIGN_IDS) expect(SIGN_IMAGES[id].credito).toBe(CREDITO_SIGNOS);
    for (const id of (["quiron", "nodo_norte"] as const)) expect(POINT_IMAGES[id].credito).toBe(CREDITO_PUNTOS);
  });
});

const ROMANOS = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];

describe("T-113 · numerales de las 12 casas", () => {
  it("hay un numeral por casa, ni más ni menos", () => {
    expect(Object.keys(CASA_IMAGES).sort()).toEqual([...HOUSE_KEYS].sort());
    expect(figuraDeCasa("7")).toBe(CASA_IMAGES["7"]);
  });

  it.each(HOUSE_KEYS)("casa %s: archivo WebP con alfa, medidas declaradas, poco peso y marcado como numeral", (n) => {
    const img = CASA_IMAGES[n];
    expect(img.src).toBe(`/astro/casas/${n}.webp`);
    expect(existsSync(publico(img.src))).toBe(true);
    expect(medidas(publico(img.src))).toEqual({ width: img.width, height: img.height });
    expect(readFileSync(publico(img.src)).length / 1024).toBeLessThan(30);
    expect(img.numeral).toBe(true);
    expect(img.credito).toBe(CREDITO_NUMERALES);
  });

  it("los doce comparten la altura de capital: misma altura en píxeles", () => {
    for (const n of HOUSE_KEYS) expect(CASA_IMAGES[n].height).toBe(CASA_IMAGES["1"].height);
  });

  it.each(HOUSE_KEYS)("casa %s: el alt dice el numeral romano y de dónde salen las letras", (n) => {
    const { alt } = CASA_IMAGES[n];
    expect(alt).toBe(`Numeral romano ${ROMANOS[Number(n) - 1]} de la casa ${n}, compuesto con letras de “De divina proportione”, de Luca Pacioli (1509)`);
  });

  it("el crédito del alfabeto nombra autor, obra, año, museo y dominio público, con comillas dobles", () => {
    expect(CREDITO_NUMERALES).toBe("Letras de Luca Pacioli, “De divina proportione” (1509), Metropolitan Museum, dominio público");
    expect(CREDITO_NUMERALES).not.toMatch(/[«»]/);
  });
});

describe("T-116 · Urano (Pencz) y Lilith (Saenredam)", () => {
  it("Urano: archivo, medidas, peso, alt que dice lo que se ve y crédito de Pencz", () => {
    const img = PLANET_IMAGES.urano;
    expect(img.src).toBe("/astro/planetas/urano.webp");
    expect(medidas(publico(img.src))).toEqual({ width: img.width, height: img.height });
    expect(readFileSync(publico(img.src)).length / 1024).toBeLessThan(TOPE_KB);
    expect(img.alt).toBe(`La Astronomía: grabado de Georg Pencz, hacia 1540,${ORLA}`);
    expect(img.alt).not.toMatch(/Urano/);
    expect(img.credito).toBe(CREDITO_URANO);
    expect(CREDITO_URANO).toBe("Georg Pencz, “Astronomía” de las siete artes liberales (1539–1543), Rijksmuseum, dominio público (CC0). Marco: Lucas Cranach el Viejo y taller, Metropolitan Museum, dominio público (CC0).");
  });

  it("Lilith: archivo, medidas, peso, alt que dice lo que se ve y crédito de Saenredam", () => {
    const img = POINT_IMAGES.lilith_media;
    expect(img.src).toBe("/astro/puntos/lilith_media.webp");
    expect(medidas(publico(img.src))).toEqual({ width: img.width, height: img.height });
    expect(readFileSync(publico(img.src)).length / 1024).toBeLessThan(TOPE_KB);
    expect(img.alt).toBe(`La Caída, con la serpiente de rostro de mujer: grabado de Jan Saenredam según Hendrick Goltzius, 1597,${ORLA}`);
    expect(img.alt).not.toMatch(/Lilith/);
    expect(img.credito).toBe(CREDITO_LILITH);
    expect(CREDITO_LILITH).toBe("Jan Saenredam según Hendrick Goltzius, “La Caída” (1597), Rijksmuseum, dominio público. Marco: Lucas Cranach el Viejo y taller, Metropolitan Museum, dominio público (CC0).");
  });
});
