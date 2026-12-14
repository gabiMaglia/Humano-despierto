import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import CompleteLesson from "./CompleteLesson";

const base = { pending: false, error: null, onConfirm: vi.fn(), onGo: vi.fn(), next: null };
const render = (over: Partial<Parameters<typeof CompleteLesson>[0]> & { state: Parameters<typeof CompleteLesson>[0]["state"] }) =>
  renderToStaticMarkup(<CompleteLesson {...base} {...over} />);

describe("CompleteLesson", () => {
  it("listo: botón habilitado", () => {
    const html = render({ state: "ready" });
    expect(html).toContain("Marcar como completada");
    expect(html).not.toMatch(/<button[^>]*disabled/);
  });
  it("falta el video: botón deshabilitado y lo dice", () => {
    const html = render({ state: "needs-video" });
    expect(html).toMatch(/<button[^>]*disabled/);
    expect(html).toContain("mirá el video");
  });
  it("lectura confirmada, falta el video: sin botón", () => {
    const html = render({ state: "waiting-video" });
    expect(html).not.toContain("<button");
    expect(html).toContain("termines de ver el video");
  });
  it("completada: ofrece la lección siguiente", () => {
    const html = render({ state: "done", next: { href: "/leccion/x", label: "Siguiente lección", isCourseEnd: false } });
    expect(html).toContain("Lección completada");
    expect(html).toContain('href="/leccion/x"');
  });
  it("última lección: cierre del curso", () => {
    const html = render({ state: "done", next: { href: "/certificado/ABC", label: "Continuar", isCourseEnd: true } });
    expect(html).toContain("Terminaste el curso");
    expect(html).toContain("/certificado/ABC");
  });
  it("un error se anuncia", () => {
    expect(render({ state: "ready", error: "No se pudo" })).toContain('role="alert"');
  });
});
