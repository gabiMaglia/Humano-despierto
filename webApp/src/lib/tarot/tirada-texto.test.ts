import { describe, expect, it } from "vitest";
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
});
