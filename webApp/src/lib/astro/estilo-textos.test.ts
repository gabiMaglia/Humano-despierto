import { describe, expect, it } from "vitest";
import { ASPECTOS_PLUTON } from "./aspectos-pluton";
import { POSICIONES } from "./posiciones";
import { HOUSE_KEYS } from "./prose";
import { PLANET_IDS, SIGN_IDS } from "./zodiac";
import { arranques, oraciones } from "@/test/guardas-astro";

// T-104: el estilo de los textos por posición. Cada guarda sale de una observación de QA (T-101 R2-2/R2-3, T-102 1 a 5).

const TOPE_TOTAL = 12; // 10 % de las 120 sombras de planeta en signo
const TOPE_POR_CARTA = 2; // una carta toma un signo por planeta: cuenta los planetas que usan la fórmula

// Verbos de invitación («Mirá», «Fijate», «Preguntate», «Observá», «Conviene»…): la misma palabra no abre oración en más de 2 planetas.
const INVITACION = /^(?:\p{L}+[áéí]|fijate|preguntate|conviene|vale|ojo|atenci[oó]n|cuidado)$/iu;

const sombras = PLANET_IDS.flatMap((p) => SIGN_IDS.map((s) => ({ p, s, t: POSICIONES[p].en_signo[s]!.sombra })));
const luces = PLANET_IDS.flatMap((p) => SIGN_IDS.map((s) => ({ p, s, t: POSICIONES[p].en_signo[s]!.luz })));

describe("sombras de signo sin muletilla (T-104)", () => {
  it(`ninguna palabra de invitación abre oración en más de ${TOPE_POR_CARTA} planetas`, () => {
    const uso = new Map<string, Set<string>>();
    for (const { p, t } of sombras)
      for (const o of t.split(/(?<=[.!?])\s+/)) {
        const w = o.match(/\p{L}+/u)?.[0].toLowerCase();
        if (w && INVITACION.test(w)) uso.set(w, (uso.get(w) ?? new Set<string>()).add(p));
      }
    expect([...uso].filter(([, ps]) => ps.size > TOPE_POR_CARTA).map(([w, ps]) => `«${w}»: ${[...ps].join(", ")}`)).toEqual([]);
  });

  it("la palabra de invitación se reconoce", () => {
    for (const w of ["mirá", "observá", "fijate", "preguntate", "conviene", "vale"]) expect(INVITACION.test(w)).toBe(true);
    for (const w of ["soltar", "la", "cuando"]) expect(INVITACION.test(w)).toBe(false);
  });

  it("hay 120 sombras", () => {
    expect(sombras).toHaveLength(120);
  });

});

// T-104 la puso sobre las sombras; T-118 (C3, QA T-104 «Cuando fluye» abría 40 de 120 luces) la extiende a las luces.
describe.each([
  ["sombras", sombras],
  ["luces", luces],
] as const)("aperturas de las %s de signo (T-104, T-118)", (_, textos) => {
  it("hay 120 textos", () => {
    expect(textos).toHaveLength(120);
  });

  // Mira todas las oraciones, no solo la primera: la fórmula ya se había corrido a la segunda («Vale la pena observar»).
  it(`ninguna fórmula de arranque (dos palabras, cualquier oración) pasa de ${TOPE_TOTAL} textos ni de ${TOPE_POR_CARTA} planetas`, () => {
    const uso = new Map<string, { textos: number; planetas: Set<string> }>();
    for (const { p, t } of textos)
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

// Raíz de cinco letras de las palabras de cinco o más: «intimidad» e «íntimo» cuentan como la misma idea, y «celos» y «libre» también entran.
// Las palabras de relleno no cuentan: se repiten en cualquier texto sin que sea la misma idea.
const RELLENO = new Set(
  "perso tradi posic puede puedo puedes pueda cuand quien tiene tenes sabes desde donde entre sobre hasta cosas lugar forma tiemp otros otras otro otra estas estos esta este ellos aunqu porqu tambi siempre sient mucho mucha muchos muchas veces hacen hacer cada mismo misma algun alguna vos tuyo tuyas aquel aquella ahora entonces tanto tanta cuyo prime mejor vuelv suele haces quere".split(" "),
);
const raices = (t: string): Set<string> =>
  new Set(
    (t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().match(/\p{L}+/gu) ?? [])
      .filter((w) => w.length >= 5)
      .map((w) => w.slice(0, 5))
      .filter((r) => !RELLENO.has(r)),
  );
const TOPE_RAICES_COMPARTIDAS = 1;

// Tres palabras seguidas, al menos dos de cinco o más letras: «destacarte en tareas» sí, «a veces la» no.
const trigramas = (t: string): Set<string> => {
  const ps = t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().match(/\p{L}+/gu) ?? [];
  const out = new Set<string>();
  for (let i = 0; i + 2 < ps.length; i++) {
    const g = ps.slice(i, i + 3);
    if (g.filter((w) => w.length >= 5).length >= 2) out.add(g.join(" "));
  }
  return out;
};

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

  it("el texto de signo y el de su casa afín no comparten una secuencia de tres palabras con contenido", () => {
    const iguales = afines.flatMap(({ id, signo, casa }) => {
      const deCasa = trigramas(casa.texto);
      return [...trigramas(signo.texto)].filter((t) => deCasa.has(t)).map((t) => `${id}/texto: «${t}»`);
    });
    expect(iguales).toEqual([]);
  });

  it("los tres pares que originaron el ticket ya no se repiten", () => {
    const par = (p: (typeof PLANET_IDS)[number], s: (typeof SIGN_IDS)[number], h: (typeof HOUSE_KEYS)[number]) => ({
      signo: POSICIONES[p].en_signo[s]!,
      casa: POSICIONES[p].en_casa[h]!,
    });
    const v = par("venus", "escorpio", "8");
    for (const c of ["luz", "sombra"] as const) expect([...raices(v.signo[c])].filter((r) => raices(v.casa[c]).has(r)), `venus ${c}`).toEqual([]);
    const m = par("marte", "leo", "10");
    expect([...trigramas(m.signo.texto)].filter((t) => trigramas(m.casa.texto).has(t))).toEqual([]);
    const u = par("urano", "libra", "7");
    expect([...raices(u.signo.luz)].filter((r) => raices(u.casa.luz).has(r))).toEqual([]);
  });

  it("la medida de solapamiento ignora acentos, palabras cortas y de relleno", () => {
    expect([...raices("La Intimidad, íntimo y los celos de ella")].sort()).toEqual(["celos", "intim"]);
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

  it("no hay tercera persona impersonal", () => {
    const impersonal = /(?<!\p{L})(?:la persona|quien(?:es)? (?:nac|tiene|vive|sient|se )|se vive|vivirse|sentirse)/iu;
    const hits = pares.flatMap(({ p, e }) => Object.entries(e).filter(([, t]) => impersonal.test(t)).map(([c, t]) => `${p}/${c}: ${t.match(impersonal)![0]}`));
    expect(hits).toEqual([]);
  });

  it("no queda la frase del sacudón social", () => {
    const hits = pares.flatMap(({ p, e }) => Object.entries(e).filter(([, t]) => /sacud[oó]n/iu.test(t)).map(([c]) => `${p}/${c}`));
    expect(hits).toEqual([]);
  });
});
