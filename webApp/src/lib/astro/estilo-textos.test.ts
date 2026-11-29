import { describe, expect, it } from "vitest";
import { ASPECTOS_PLUTON } from "./aspectos-pluton";
import { POSICIONES } from "./posiciones";
import { HOUSE_KEYS } from "./prose";
import { PLANET_IDS, SIGN_IDS } from "./zodiac";
import { arranques, oraciones } from "@/test/guardas-astro";

// T-104: el estilo de los textos por posición. Cada guarda sale de una observación de QA (T-101 R2-2/R2-3, T-102 1 a 5).

const TOPE_TOTAL = 12; // 10 % de las 120 sombras de planeta en signo
const TOPE_POR_CARTA = 2; // una carta toma un signo por planeta: cuenta los planetas que usan la fórmula

const sombras = PLANET_IDS.flatMap((p) => SIGN_IDS.map((s) => ({ p, s, t: POSICIONES[p].en_signo[s]!.sombra })));

describe("sombras de signo sin muletilla (T-104)", () => {
  it("hay 120 sombras", () => {
    expect(sombras).toHaveLength(120);
  });

  // Mira todas las oraciones, no solo la primera: la fórmula ya se había corrido a la segunda («Vale la pena observar»).
  it(`ninguna fórmula de arranque (dos palabras, cualquier oración) pasa de ${TOPE_TOTAL} textos ni de ${TOPE_POR_CARTA} planetas`, () => {
    const uso = new Map<string, { textos: number; planetas: Set<string> }>();
    for (const { p, t } of sombras)
      for (const a of new Set(arranques(t, 2))) {
        const u = uso.get(a) ?? { textos: 0, planetas: new Set<string>() };
        u.textos += 1;
        u.planetas.add(p);
        uso.set(a, u);
      }
    const excesos = [...uso]
      .filter(([, u]) => u.textos > TOPE_TOTAL || u.planetas.size > TOPE_POR_CARTA)
      .map(([a, u]) => `«${a}»: ${u.textos} textos, ${u.planetas.size} planetas`);
    expect(excesos).toEqual([]);
  });
});

// Raíz de seis letras de las palabras de siete o más: «intimidad» e «íntimo» cuentan como la misma idea.
const GENERICAS = new Set(["person", "tradic", "posici"]);
const raices = (t: string): Set<string> =>
  new Set(
    (t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().match(/\p{L}+/gu) ?? [])
      .filter((w) => w.length >= 7)
      .map((w) => w.slice(0, 6))
      .filter((r) => !GENERICAS.has(r)),
  );
const TOPE_RAICES_COMPARTIDAS = 1;

const afines = PLANET_IDS.flatMap((p) =>
  SIGN_IDS.map((s, i) => ({ id: `${p}/${s}+casa ${i + 1}`, signo: POSICIONES[p].en_signo[s]!, casa: POSICIONES[p].en_casa[HOUSE_KEYS[i]!]! })),
);

describe("signo y casa afín no se repiten (T-104)", () => {
  it("hay 120 pares signo/casa afín", () => {
    expect(afines).toHaveLength(120);
  });

  it("no comparten ninguna oración, en ningún campo", () => {
    const iguales = afines.flatMap(({ id, signo, casa }) =>
      (["texto", "luz", "sombra"] as const).flatMap((c) => {
        const deCasa = new Set(oraciones(casa[c]));
        return oraciones(signo[c]).filter((o) => deCasa.has(o)).map((o) => `${id}/${c}: «${o}»`);
      }),
    );
    expect(iguales).toEqual([]);
  });

  it(`luz y sombra no comparten más de ${TOPE_RAICES_COMPARTIDAS} palabra de contenido`, () => {
    const solapes = afines.flatMap(({ id, signo, casa }) =>
      (["luz", "sombra"] as const).flatMap((c) => {
        const comunes = [...raices(signo[c])].filter((r) => raices(casa[c]).has(r));
        return comunes.length > TOPE_RAICES_COMPARTIDAS ? [`${id}/${c}: ${comunes.join(", ")}`] : [];
      }),
    );
    expect(solapes).toEqual([]);
  });

  it("la medida de solapamiento ignora acentos y palabras cortas", () => {
    expect([...raices("La Intimidad, íntimo y lo de ella")]).toEqual(["intimi"]);
  });
});

describe("aspectos de Plutón con Urano y Neptuno (T-104)", () => {
  const pares = (["urano", "neptuno"] as const).map((p) => ({ p, e: ASPECTOS_PLUTON[p]! }));
  const segundaPersona = /(?<!\p{L})(?:vos|tu|tus|te|ti|tuy[oa]s?|sos|ten[eé]s|pod[eé]s|sent[ií]s|viv[ií]s|hac[eé]s|ves|mir[aá]|fijate|record[aá]|cre[eé]s)(?!\p{L})/iu;

  it("Neptuno no nombra el sextil en el texto ni en la conjunción", () => {
    const e = ASPECTOS_PLUTON.neptuno!;
    expect([e.texto, e.conjuncion].filter((t) => /sextil/iu.test(t))).toEqual([]);
  });

  it("Urano y Neptuno le hablan a vos en el texto y en cada familia", () => {
    const sin = pares.flatMap(({ p, e }) =>
      (["texto", "conjuncion", "fluido", "tenso"] as const).filter((c) => !segundaPersona.test(e[c])).map((c) => `${p}/${c}`),
    );
    expect(sin).toEqual([]);
  });

  it("no queda la frase del sacudón social", () => {
    const hits = pares.flatMap(({ p, e }) => Object.entries(e).filter(([, t]) => /sacud[oó]n/iu.test(t)).map(([c]) => `${p}/${c}`));
    expect(hits).toEqual([]);
  });
});
