import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { ATTR_CORTA, imprimir } from "./imprimir";

function area() {
  const attrs = new Set<string>();
  return {
    setAttribute: (k: string) => { attrs.add(k); },
    removeAttribute: (k: string) => { attrs.delete(k); },
    hasAttribute: (k: string) => attrs.has(k),
  };
}
function ventana() {
  const oyentes: Record<string, () => void> = {};
  let alCambiarMedio: ((e: { matches: boolean }) => void) | null = null;
  return {
    print: vi.fn(),
    addEventListener: vi.fn((tipo: string, fn: () => void) => { oyentes[tipo] = fn; }),
    removeEventListener: vi.fn(),
    matchMedia: vi.fn(() => ({
      addEventListener: (_: "change", fn: (e: { matches: boolean }) => void) => { alCambiarMedio = fn; },
      removeEventListener: vi.fn(),
    })),
    terminar: () => oyentes.afterprint?.(),
    enfocar: () => oyentes.focus?.(),
    salirDeImpresion: () => alCambiarMedio?.({ matches: false }),
    entrarEnImpresion: () => alCambiarMedio?.({ matches: true }),
  };
}

describe("imprimir: PDF completo y corto (T-117)", () => {
  it("la versión corta marca el área mientras se imprime y la desmarca después", () => {
    const a = area();
    const w = ventana();
    imprimir(a, "corta", w);
    expect(a.hasAttribute(ATTR_CORTA)).toBe(true);
    expect(w.print).toHaveBeenCalledOnce();
    expect(w.addEventListener).toHaveBeenCalledWith("afterprint", expect.any(Function));
    w.terminar();
    expect(a.hasAttribute(ATTR_CORTA)).toBe(false);
  });

  it("si afterprint no llega, la marca se limpia al volver el foco o al salir del medio impresión", () => {
    for (const salir of ["enfocar", "salirDeImpresion"] as const) {
      const a = area();
      const w = ventana();
      imprimir(a, "corta", w);
      w.entrarEnImpresion();
      expect(a.hasAttribute(ATTR_CORTA)).toBe(true);
      w[salir]();
      expect(a.hasAttribute(ATTR_CORTA)).toBe(false);
    }
  });

  it("la completa nunca queda marcada como corta", () => {
    const a = area();
    a.setAttribute(ATTR_CORTA);
    const w = ventana();
    imprimir(a, "completa", w);
    expect(a.hasAttribute(ATTR_CORTA)).toBe(false);
    expect(w.print).toHaveBeenCalledOnce();
  });

  it("sin área igual abre la impresión", () => {
    const w = ventana();
    imprimir(null, "corta", w);
    expect(w.print).toHaveBeenCalledOnce();
  });

  it("la hoja corta oculta lo largo solo en impresión", () => {
    const css = readFileSync(new URL("../../styles/globals.css", import.meta.url), "utf8");
    const print = css.slice(css.indexOf("@media print"));
    expect(print).toMatch(new RegExp(`\\[data-print-area\\]\\[${ATTR_CORTA}\\] \\[data-print-largo\\][^{]*\\{[^}]*display: none`));
  });
});
