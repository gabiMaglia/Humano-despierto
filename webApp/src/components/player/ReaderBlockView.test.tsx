import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import ReaderBlockView from "./ReaderBlockView";

describe("ReaderBlockView", () => {
  it("texto: pasa por el interprete y no inyecta HTML", () => {
    const html = renderToStaticMarkup(<ReaderBlockView block={{ id: "t", type: "text", body: "## Hola\n\n**negrita** <script>x</script>" }} />);
    expect(html).toContain("<h3");
    expect(html).toContain("<strong>negrita</strong>");
    expect(html).not.toContain("<script>");
  });

  it("imagen: ruta autorizada, alt y pie; ninguna URL de Storage", () => {
    const html = renderToStaticMarkup(
      <ReaderBlockView block={{ id: "i", type: "image", src: "/leccion/l/archivo/i?v=1", alt: "Una carta", caption: "El Loco" }} />,
    );
    expect(html).toContain('src="/leccion/l/archivo/i?v=1"');
    expect(html).toContain('alt="Una carta"');
    expect(html).toContain("<figcaption");
    expect(html).not.toContain("supabase");
  });

  it("pdf sin permiso de descarga: solo «Abrir PDF», en otra pestaña", () => {
    const html = renderToStaticMarkup(
      <ReaderBlockView block={{ id: "p", type: "pdf", name: "Apunte.pdf", sizeLabel: "2 KB", openHref: "/leccion/l/archivo/p", downloadHref: null }} />,
    );
    expect(html).toContain("Apunte.pdf");
    expect(html).toContain("2 KB");
    expect(html).toContain("Abrir PDF");
    expect(html).toContain('target="_blank"');
    expect(html).not.toContain("Descargar");
  });

  it("pdf con permiso: suma «Descargar»", () => {
    const html = renderToStaticMarkup(
      <ReaderBlockView block={{ id: "p", type: "pdf", name: "A.pdf", sizeLabel: null, openHref: "/a", downloadHref: "/a?descargar=1" }} />,
    );
    expect(html).toContain("Descargar");
    expect(html).toContain('href="/a?descargar=1"');
  });
});
