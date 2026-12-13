import { describe, expect, it } from "vitest";
import { headingsToTitle, interpretPasteAsMarkup } from "./paste";

describe("pegado en el editor de texto (T-124)", () => {
  it("texto plano sin HTML se interpreta con las marcas del intérprete", () => {
    expect(interpretPasteAsMarkup("## Hola\n\n**a**", "")).toBe(true);
  });

  it("HTML sin formato propio (editor de código, terminal, divs y spans) se trata como texto plano", () => {
    expect(interpretPasteAsMarkup("## Hola", '<div style="color:#ccc"><span>## Hola</span></div>')).toBe(true);
    expect(interpretPasteAsMarkup("a", "<meta charset='utf-8'><p>a</p>")).toBe(true);
  });

  it("HTML de Word o de la web con formato se deja al esquema del editor", () => {
    for (const html of [
      "<p>Hola <b>mundo</b></p>",
      "<strong>x</strong>",
      "<h1>T</h1><p>x</p>",
      "<ul><li>a</li></ul>",
      "<ol><li>a</li></ol>",
      "<blockquote>q</blockquote>",
      '<span style="font-weight:700">x</span>',
      '<span style="font-style: italic">x</span>',
      "<em>x</em><i>y</i>",
    ]) {
      expect(interpretPasteAsMarkup("x", html), html).toBe(false);
    }
  });

  it("sin texto plano no hay nada que interpretar", () => {
    expect(interpretPasteAsMarkup("", "<b>x</b>")).toBe(false);
  });

  it("todos los niveles de título pegados pasan a título", () => {
    expect(headingsToTitle("<h1 id=a>x</h1><h3>y</h3><H6>z</H6><header>no</header>")).toBe("<h2 id=a>x</h2><h2>y</h2><h2>z</h2><header>no</header>");
  });
});
