import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { spreadBySlug } from "@/lib/tarot/spreads";
import TiradaTexto from "./TiradaTexto";

const html = (slug: string) => renderToStaticMarkup(<TiradaTexto spread={spreadBySlug(slug)!} />);
const text = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("T-100 · TiradaTexto", () => {
  it("cruz celta: encabezados jerárquicos, las diez posiciones y enlaces internos", () => {
    const h = html("cruz-celta");
    expect(h).toMatch(/<h2[^>]*>Las posiciones de la tirada<\/h2>/);
    expect(h).toMatch(/<h2[^>]*>Cómo se lee<\/h2>/);
    expect((h.match(/<li[^>]*data-posicion/g) ?? []).length).toBe(10);
    for (const href of ["/tarot", "/tarot/cartas", "/tarot/karma"]) expect(h).toContain(`href="${href}"`);
    expect(text(h).split(" ").length).toBeGreaterThan(150);
  });

  it("sí o no: sección de cómo se decide en h2", () => {
    expect(html("si-o-no")).toMatch(/<h2[^>]*>Cómo se decide el sí o el no<\/h2>/);
    expect(html("karma")).not.toContain("Cómo se decide el sí o el no");
  });

  it("agrupadas: h3 por camino y por persona", () => {
    expect(html("relaciones")).toMatch(/<h3[^>]*>Persona B<\/h3>/);
  });
});
