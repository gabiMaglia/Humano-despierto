import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import EndCard from "./EndCard";

const base = { next: { id: "n", title: "Otra" }, closingHref: null, countdown: null, onCancel: vi.fn(), onGo: vi.fn() };

describe("EndCard", () => {
  it("de siempre: ofrece la siguiente lección", () => {
    const html = renderToStaticMarkup(<EndCard {...base} />);
    expect(html).toContain("Siguiente: Otra");
  });
  it("con lectura pendiente: invita a seguir leyendo, sin cuenta ni enlace a la siguiente", () => {
    const html = renderToStaticMarkup(<EndCard {...base} countdown={3} readingPending />);
    expect(html).toContain("Terminó el video");
    expect(html).toContain("Marcar como completada");
    expect(html).not.toContain("Siguiente lección en");
    expect(html).not.toContain("/leccion/n");
    expect(html).not.toContain("<a");
  });
});
