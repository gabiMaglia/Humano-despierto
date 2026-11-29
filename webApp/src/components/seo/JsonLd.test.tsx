import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import JsonLd from "./JsonLd";

describe("T-100 · JsonLd", () => {
  it("emite un script ld+json con el nonce de la CSP y el dato escapado", () => {
    const html = renderToStaticMarkup(<JsonLd data={{ "@type": "Thing", name: "</script><b>" }} nonce="abc123" />);
    expect(html).toMatch(/^<script type="application\/ld\+json" nonce="abc123">/);
    expect(html.slice(html.indexOf(">") + 1, html.lastIndexOf("</script>"))).not.toContain("<");
  });

  it("sin nonce no escribe el atributo", () => {
    expect(renderToStaticMarkup(<JsonLd data={{ a: 1 }} />)).not.toContain("nonce");
  });

  it("acepta varios nodos y los emite en un @graph", () => {
    const html = renderToStaticMarkup(<JsonLd data={[{ "@type": "A" }, { "@type": "B" }]} />);
    const json = JSON.parse(html.replace(/^<script[^>]*>/, "").replace(/<\/script>$/, ""));
    expect(json["@graph"]).toHaveLength(2);
    expect(json["@context"]).toBe("https://schema.org");
  });
});
