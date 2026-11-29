import { describe, expect, it } from "vitest";
import { CARDS } from "./cards";
import { cardVerdict, yesNoVerdict } from "./yes-no";
import { activeSpreads, spreadBySlug } from "./spreads";
import { tiradaTexto } from "./tirada-texto";

const t = (slug: string) => tiradaTexto(spreadBySlug(slug)!);

describe("T-100 · texto de las tiradas (SEO-07), armado con los datos de la tirada", () => {
  it("cada tirada activa lista todas sus posiciones con el significado de spreads.json", () => {
    for (const s of activeSpreads()) {
      const texto = tiradaTexto(s);
      const dichas = texto.posiciones.flatMap((g) => g.items.flatMap((i) => i.cartas));
      expect(dichas.sort((a, b) => a - b), s.slug).toEqual(s.posiciones.map((p) => p.n));
      for (const g of texto.posiciones) for (const i of g.items) {
        const p = s.posiciones.find((x) => x.n === i.cartas[0])!;
        expect(i.nombre).toBe(p.nombre);
        expect(i.significado).toBe(p.significado);
      }
    }
  });

  it("la cruz celta tiene diez posiciones y un resumen que dice cuántas cartas y si hay invertidas", () => {
    const x = t("cruz-celta");
    expect(x.posiciones.flatMap((g) => g.items)).toHaveLength(10);
    expect(x.resumen).toContain("10 cartas");
    expect(x.resumen).toContain("invertidas");
  });

  it("agrupa por caminos cuando la tirada los declara y junta las cartas repetidas de una misma posición", () => {
    expect(t("pregunta-situacion").posiciones.map((g) => g.titulo).filter(Boolean)).toEqual(expect.arrayContaining(["Si seguís igual", "Lo kármico, a largo plazo"]));
    const rel = t("relaciones").posiciones;
    expect(rel.map((g) => g.titulo)).toEqual(["Persona A", "Persona B"]);
    expect(rel[0]!.items).toHaveLength(1);
    expect(rel[0]!.items[0]!.cartas).toEqual([1, 3, 5]);
  });

  it("solo el sí o no explica cómo se decide, con la regla que ya aplica el código", () => {
    expect(t("si-o-no").decision?.join(" ")).toMatch(/desempata/);
    expect(t("cruz-celta").decision).toBeNull();
  });

  it("enlaza a las demás tiradas activas y a las 78 cartas, sin enlazarse a sí misma ni a la retirada", () => {
    const x = t("karma");
    expect(x.otras.map((o) => o.href)).not.toContain("/tarot/karma");
    expect(x.otras.map((o) => o.href)).not.toContain("/tarot/pasado-presente-futuro");
    expect(x.otras).toHaveLength(activeSpreads().length - 1);
  });

  it("no usa términos prohibidos ni el método de la dueña por su nombre", () => {
    for (const s of activeSpreads()) {
      const todo = JSON.stringify(tiradaTexto(s));
      expect(todo).not.toMatch(/herbolaria|reiki|máscara de la esencia|sin vencimiento|acceso ilimitado/i);
    }
  });

  it("la regla escrita del sí o no coincide con la que aplica yes-no.ts", () => {
    const texto = t("si-o-no").decision!.join(" ");
    const por = (v: string) => CARDS.find((c) => c.si_no === v)!;
    // Invertida: sí -> depende, depende -> no, no -> no.
    expect(texto).toMatch(/invertida, el sí pasa a depende y el depende pasa a no/);
    expect(cardVerdict(por("sí"), true)).toBe("depende");
    expect(cardVerdict(por("depende"), true)).toBe("no");
    expect(cardVerdict(por("no"), true)).toBe("no");
    // Con tres cartas gana la respuesta repetida; si las tres difieren, desempata la del centro.
    expect(texto).toMatch(/gana la respuesta que se repite/);
    expect(texto).toMatch(/desempata la del centro/);
    const [s, d, n] = [por("sí"), por("depende"), por("no")];
    expect(yesNoVerdict([s, s, n].map((card) => ({ card, reversed: false }))).verdict).toBe("sí");
    const empate = yesNoVerdict([s, d, n].map((card) => ({ card, reversed: false })));
    expect(empate).toMatchObject({ verdict: "depende", tiebreak: true });
  });
});
