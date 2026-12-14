import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { LessonText } from "./render";

const html = (body: string) => renderToStaticMarkup(<LessonText body={body} />);

describe("LessonText", () => {
  it("cada marca de §9 sale como su elemento", () => {
    const out = html("## Título\n\nUn **fuerte** y *suave*\nsigue\n\n- a\n- b\n\n2. c\n\n> cita");
    expect(out).toContain("<h3");
    expect(out).toContain(">Título</h3>");
    expect(out).toContain("<strong>fuerte</strong>");
    expect(out).toContain("<em>suave</em>");
    expect(out).toContain("<br/>");
    expect(out).toMatch(/<ul[^>]*><li>a<\/li><li>b<\/li><\/ul>/);
    expect(out).toMatch(/<ol[^>]* start="2"[^>]*><li>c<\/li><\/ol>/);
    expect(out).toMatch(/<blockquote[^>]*>cita<\/blockquote>/);
  });

  it("HTML, enlaces e imágenes en línea se muestran como texto escapado", () => {
    const out = html('<img src=x onerror="alert(1)"> [a](javascript:alert(1)) ![i](https://x.y/a.png) <a href="https://x.y">x</a>');
    expect(out).not.toMatch(/<img|<a |<script/);
    expect(out).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
    expect(out).toContain("[a](javascript:alert(1))");
    expect(out).toContain("&lt;a href=&quot;https://x.y&quot;&gt;x&lt;/a&gt;");
  });

  it("vacío: no dibuja nada", () => {
    expect(html("   \n")).toBe("");
  });

  it("usa tokens semánticos y nada de opacidad en el texto", () => {
    const out = html("## T\n\npárrafo\n\n> cita");
    expect(out).toMatch(/text-bosque|text-tinta/);
    expect(out).not.toMatch(/opacity|text-(noche|indigo|oro)|text-\w+-\d00\/|\/\d0\b/);
  });

  it("ningún archivo de src/lib/lesson-blocks usa dangerouslySetInnerHTML", () => {
    const dir = __dirname;
    for (const f of readdirSync(dir).filter((x) => /\.(ts|tsx)$/.test(x) && !x.includes(".test."))) {
      expect(readFileSync(join(dir, f), "utf8"), f).not.toContain("dangerouslySetInnerHTML");
    }
  });
});
