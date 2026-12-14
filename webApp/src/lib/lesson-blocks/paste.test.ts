import { describe, expect, it } from "vitest";
import { headingsToTitle, interpretPasteAsMarkup, sanitizePastedHtml } from "./paste";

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

describe("sanitizePastedHtml (O1, O3): el HTML se limpia antes de que el navegador lo materialice", () => {
  const clean = (html: string) => sanitizePastedHtml(html);

  it("no deja atributos on* ni elementos peligrosos", () => {
    const hostile = [
      '<img src=x onerror="alert(1)">',
      "<img/src=x/onerror=alert(1)>",
      '<svg onload="alert(1)"><circle onclick="x"/></svg>',
      '<p onclick="alert(1)" title="a>b">t</p>',
      "<script>alert(1)</script><style>p{color:red}</style>",
      '<iframe src="javascript:alert(1)"></iframe><object data=x></object><embed src=x>',
      '<link rel=stylesheet href=x><meta http-equiv=refresh content="0;url=x"><base href=x>',
      '<a href="javascript:alert(1)" onmouseover=alert(1)>t</a>',
      "<math><mi onclick=x>1</mi></math><noscript><img onerror=x></noscript><template><img onerror=x></template>",
      '<input autofocus onfocus="alert(1)"><button onclick=x>b</button><form action=x></form><video src=x onerror=x></video>',
      "<p>a<img src=x onerror=alert(1)",
      "<!-- <img onerror=x> --><!DOCTYPE html><![CDATA[<img onerror=x>]]>",
    ];
    for (const h of hostile) {
      const out = clean(`<p>ok</p>${h}`);
      // Un `<` sin cerrar queda como texto escapado (&lt;): no es una etiqueta.
      expect(out.replace(/&lt;[^<]*/g, ""), h).not.toMatch(/\bon[a-z]+\s*=/i);
      expect(out, h).not.toMatch(/<\s*(img|svg|script|style|iframe|object|embed|link|meta|base|math|noscript|template|input|button|form|video|a)\b/i);
      expect(out, h).not.toMatch(/javascript:/i);
      expect(out, h).toContain("<p>ok</p>");
    }
  });

  it("el texto de lo que se descarta queda, el de script y style no", () => {
    expect(clean('<a href="x">enlace</a> <u>sub</u>')).toBe("enlace sub");
    expect(clean("a<script>alert(1)</script>b<style>p{}</style>c")).toBe("abc");
  });

  it("un < suelto o escrito como texto no se vuelve etiqueta", () => {
    expect(clean("1 < 2 y &lt;img onerror=x&gt;")).toBe("1 &lt; 2 y &lt;img onerror=x&gt;");
  });

  it("conserva solo el formato permitido: etiquetas de texto y negrita o cursiva en style", () => {
    expect(clean('<h1 id=a class=b>T</h1><p style="font-family:Arial;color:red;font-weight:700">x <b>y</b> <i>z</i> <em>e</em></p>')).toBe(
      '<h1>T</h1><p style="font-weight:700">x <b>y</b> <i>z</i> <em>e</em></p>',
    );
    expect(clean('<span style="font-style: italic; background:url(javascript:x)">i</span>')).toBe('<span style="font-style: italic">i</span>');
    expect(clean("<ul><li>a</li></ul><ol><li>b</li></ol><blockquote>q</blockquote>")).toBe("<ul><li>a</li></ul><ol><li>b</li></ol><blockquote>q</blockquote>");
  });

  it("tabla: celdas separadas por un espacio y filas por párrafo", () => {
    const out = clean("<table><tbody><tr><td>c1</td><td>c2</td></tr><tr><th>c3</th><td>c4</td></tr></tbody></table>");
    expect(out).toBe("<p><span>c1</span> <span>c2</span> </p><p><span>c3</span> <span>c4</span> </p>");
  });
});
