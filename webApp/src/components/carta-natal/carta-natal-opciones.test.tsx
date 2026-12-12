import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { computeChart } from "@/lib/astro/chart";
import { renderChart } from "@/lib/astro/prose";
import { DEFAULT_ORBS, aspectsFor, type Orbs } from "@/lib/astro/orbes";
import { pointName } from "@/lib/astro/zodiac";
import fixture from "./__fixtures__/carta-1990-03-15.json";
import AspectGrid from "./AspectGrid";
import AspectsTable from "./AspectsTable";
import ChartResult from "./ChartResult";
import ChartWheel from "./ChartWheel";
import { FiguraCarta } from "./ChartFigure";
import LunaSinHora from "./LunaSinHora";
import OrbControls from "./OrbControls";
import { OrbesEtiqueta } from "./OrbesEtiqueta";

const BA = { lat: -34.60372, lon: -58.38159 };
const carta = computeChart({ utc: new Date("1990-03-15T17:30:00Z"), ...BA, houseSystem: "placidus", hasTime: true });
const sinHora = computeChart({ utc: new Date("1990-03-15T15:00:00Z"), ...BA, houseSystem: "placidus", hasTime: false });
const vista = (facts: typeof carta) => ({ facts, text: renderChart(facts), placeLabel: "Buenos Aires, Argentina", zoneLabel: "UTC−3" });
const count = (html: string, re: RegExp) => (html.match(re) ?? []).length;
const nada = () => {};
const figura = (orbs: Orbs, facts = carta) => renderToStaticMarkup(<FiguraCarta facts={facts} orbs={orbs} onOrbs={nada} onReset={nada} />);

describe("no regresión con los valores por defecto (T-117)", () => {
  it("la rueda y la tabla de aspectos de la carta conocida son idénticas a las de antes", () => {
    expect(renderToStaticMarkup(<ChartWheel facts={carta} />)).toBe(fixture.wheel);
    expect(renderToStaticMarkup(<AspectsTable aspects={carta.aspects} />)).toBe(fixture.table);
  });

  it("la figura con los orbes del sitio dibuja la misma rueda y la misma tabla", () => {
    const html = figura(DEFAULT_ORBS);
    expect(html).toContain(fixture.wheel);
    expect(html).toContain(fixture.table);
    expect(html).not.toContain('data-nota="orbes-propios"');
  });
});

describe("grilla de aspectos", () => {
  const html = renderToStaticMarkup(<AspectGrid facts={carta} aspects={carta.aspects} />);
  const puntos = carta.bodies.length + 2;

  it("es triangular: una fila por punto menos el primero y celdas solo debajo de la diagonal", () => {
    expect(count(html, /<th scope="row"/g)).toBe(puntos - 1);
    expect(count(html, /<th scope="col"/g)).toBe(puntos - 1);
    expect(count(html, /<td/g)).toBe((puntos * (puntos - 1)) / 2);
  });

  it("cada aspecto tiene su celda con glifo, orbe y nombre accesible", () => {
    expect(count(html, /data-celda-aspecto=/g)).toBe(carta.aspects.length);
    for (const a of carta.aspects) {
      const orbe = a.orb.toFixed(1).replace(".", ",");
      expect(html).toContain(`${pointName(a.a)} y ${pointName(a.b)}: `);
      expect(html).toContain(`${orbe}°`);
    }
    expect(html).toMatch(/Sol y Saturno: sextil, orbe 1,5°/);
  });

  it("en 390 px se desplaza dentro de su región, no la página", () => {
    expect(html).toMatch(/<div[^>]*role="region"[^>]*aria-label="Grilla de aspectos[^"]*"[^>]*tabindex="0"[^>]*class="[^"]*overflow-x-auto/);
    // Sin `relative`, los sr-only de las celdas (absolutos) escapan del marco y estiran la página a 671 px.
    expect(html).toMatch(/aria-label="Grilla de aspectos[^"]*"[^>]*class="relative /);
  });

  it("sin hora no hay filas para Ascendente ni Medio Cielo", () => {
    const sin = renderToStaticMarkup(<AspectGrid facts={sinHora} aspects={sinHora.aspects} />);
    expect(count(sin, /<th scope="row"/g)).toBe(sinHora.bodies.length - 1);
    expect(sin).not.toContain("Ascendente");
  });

  it("la lista y las cúspides también se desplazan dentro de su marco", () => {
    const res = renderToStaticMarkup(<ChartResult view={vista(carta)} />);
    expect(res).toMatch(/aria-label="Tabla de aspectos" tabindex="0" class="overflow-x-auto/);
    expect(res).toMatch(/aria-label="Tabla de cúspides" tabindex="0" class="overflow-x-auto/);
  });

  it("el resultado la muestra junto a la lista", () => {
    const res = renderToStaticMarkup(<ChartResult view={vista(carta)} />);
    expect(res).toContain('data-grilla="aspectos"');
    expect(res).toContain("<caption class=\"pb-2 text-left text-lg font-bold text-bosque\">Aspectos</caption>");
  });
});

describe("orbes editables", () => {
  it("hay un control por tipo con sus límites y el botón para volver a los del sitio", () => {
    const html = renderToStaticMarkup(<OrbControls orbs={DEFAULT_ORBS} onOrbs={nada} onReset={nada} />);
    for (const n of ["Conjunción", "Sextil", "Cuadratura", "Trígono", "Oposición"]) {
      expect(html).toContain(`aria-label="Achicar el orbe de ${n.toLowerCase()}"`);
      expect(html).toContain(`aria-label="Agrandar el orbe de ${n.toLowerCase()}"`);
    }
    expect(html).toContain("Volver a los valores del sitio");
    expect(html).toMatch(/de 0° a 12°/);
    expect(count(html, /<input/g)).toBe(0);
    expect(html).toContain("print:hidden");
  });

  it("en los límites el botón correspondiente se deshabilita; con los del sitio no se puede volver", () => {
    const html = renderToStaticMarkup(<OrbControls orbs={{ ...DEFAULT_ORBS, sextil: 0, oposicion: 12 }} onOrbs={nada} onReset={nada} />);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*aria-label="Achicar el orbe de sextil"|<button[^>]*aria-label="Achicar el orbe de sextil"[^>]*disabled=""/);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*aria-label="Agrandar el orbe de oposición"|<button[^>]*aria-label="Agrandar el orbe de oposición"[^>]*disabled=""/);
    const def = renderToStaticMarkup(<OrbControls orbs={DEFAULT_ORBS} onOrbs={nada} onReset={nada} />);
    expect(def).toMatch(/<button[^>]*disabled=""[^>]*>Volver a los valores del sitio/);
  });

  it("la cabecera dice los orbes del sitio por defecto y orbes personalizados si no", () => {
    expect(renderToStaticMarkup(<OrbesEtiqueta orbs={DEFAULT_ORBS} />)).toBe("orbes Urania Trust");
    expect(renderToStaticMarkup(<OrbesEtiqueta orbs={{ ...DEFAULT_ORBS, sextil: 5 }} />)).toBe("orbes personalizados");
    expect(renderToStaticMarkup(<ChartResult view={vista(carta)} />)).toMatch(/Lilith \(Luna Negra media\) · (<!-- -->)?orbes Urania Trust<\/p>/);
  });

  it("en la hoja corta la nota de orbes propios es una línea con texto propio", () => {
    const html = figura({ ...DEFAULT_ORBS, sextil: 5 });
    const nota = html.match(/<p data-nota="orbes-propios"[\s\S]*?<\/p>/)![0];
    expect(nota).toMatch(/<span data-print-largo="true">[^<]*interpretación de más abajo[^<]*<\/span>/);
    expect(nota).toMatch(/<span data-solo-corta="true" class="hidden">Orbes personalizados: conjunción 8°, sextil 5°, cuadratura 5°, trígono 5°, oposición 8°\.<\/span>/);
  });

  it("con orbes propios la lista, la grilla y la rueda cambian juntas y se avisa", () => {
    const amplio: Orbs = { conjuncion: 12, sextil: 12, cuadratura: 12, trigono: 12, oposicion: 12 };
    const esperados = aspectsFor(carta, amplio);
    const html = figura(amplio);
    expect(esperados.length).toBeGreaterThan(carta.aspects.length);
    expect(count(html, /data-celda-aspecto=/g)).toBe(esperados.length);
    expect(count(html, /data-aspecto=/g)).toBe(esperados.filter((a) => a.type !== "conjuncion").length);
    const lista = html.match(/<table class="w-full border-collapse"><caption[^>]*>Aspectos<\/caption>[\s\S]*?<\/table>/)![0];
    expect(count(lista, /<th scope="row"/g)).toBe(esperados.length);
    expect(html).toContain('data-nota="orbes-propios"');
    expect(html).toMatch(/La interpretación de más abajo usa los orbes del sitio/);
  });
});

describe("hora desconocida", () => {
  it("sin hora: dice qué no es confiable, el margen de la Luna y ofrece franjas", () => {
    const html = renderToStaticMarkup(<ChartResult view={vista(sinHora)} />);
    expect(html).toContain('data-luna-sin-hora');
    expect(html).toMatch(/calcula al mediodía/);
    expect(html).toMatch(/Ascendente, Medio Cielo ni casas/);
    for (const f of ["Todo el día", "Madrugada", "Mañana", "Tarde", "Noche"]) expect(html).toContain(f);
    expect(html).toMatch(/la Luna fue de \d+°\d\d′ de \S+ a \d+°\d\d′ de/);
  });

  it("con una franja elegida muestra el margen de esa franja", () => {
    const m = sinHora.moonDay!;
    const html = renderToStaticMarkup(<LunaSinHora moonDay={m} inicial="tarde" />);
    expect(html).toMatch(/aria-pressed="true"[^>]*>Tarde/);
    expect(html).toMatch(/de 12 a 18/);
  });

  it("con hora no aparece", () => {
    expect(renderToStaticMarkup(<ChartResult view={vista(carta)} />)).not.toContain("data-luna-sin-hora");
  });
});

describe("PDF corto", () => {
  const html = renderToStaticMarkup(<ChartResult view={vista(carta)} />);

  it("cada parte de la hoja corta tiene su zona", () => {
    for (const z of ["cab", "rueda", "pos", "grilla", "ley", "marco"]) expect(html).toContain(`data-zona="${z}"`);
    expect(figura({ ...DEFAULT_ORBS, sextil: 5 })).toContain('data-zona="nota"');
  });

  // T-118 C2: en la hoja corta la tabla de posiciones está al lado de la rueda, no abajo (QA T-117 R2-O2).
  it("la leyenda dice dónde está la tabla en cada hoja", () => {
    const ley = html.match(/<figcaption[\s\S]*?<\/figcaption>/)![0];
    expect(ley).toMatch(/<span data-print-largo="true">Las tablas de abajo muestran lo mismo en texto\.<\/span>/);
    expect(ley).toMatch(/<span data-solo-corta="true" class="hidden">La tabla de posiciones, al lado de la rueda, muestra lo mismo en texto\.<\/span>/);
    expect(ley.replace(/<span data-print-largo="true">[^<]*<\/span>/g, "")).not.toMatch(/de abajo/);
  });

  it("hay dos botones de PDF y el de imagen sigue", () => {
    expect(html).toContain("Guardar como PDF");
    expect(html).toContain("Guardar PDF corto");
    expect(html).toContain("Descargar imagen");
  });

  it("la interpretación, la lista de aspectos y las cúspides se marcan como largas; rueda, posiciones y grilla no", () => {
    expect(html).toMatch(/<div data-print-largo="true" class="space-y-8"><h3[^>]*>Interpretación/);
    expect(html).toMatch(/<div data-print-largo="true"[^>]*><table class="w-full border-collapse"><caption[^>]*>Aspectos/);
    expect(html).toMatch(/<div data-print-largo="true"[^>]*><table data-tabla="cuspides"/);
    expect(html).not.toMatch(/data-print-largo="true"[^>]*>\s*<svg data-rueda/);
    expect(html).not.toMatch(/data-print-largo="true"[^>]*><div[^>]*data-grilla/);
  });
});
