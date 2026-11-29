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
  let despues: (() => void) | null = null;
  return {
    print: vi.fn(),
    addEventListener: vi.fn((_: string, fn: () => void) => { despues = fn; }),
    terminar: () => despues?.(),
  };
}

describe("imprimir: PDF completo y corto (T-117)", () => {
  it("la versión corta marca el área mientras se imprime y la desmarca después", () => {
    const a = area();
    const w = ventana();
    imprimir(a, "corta", w);
    expect(a.hasAttribute(ATTR_CORTA)).toBe(true);
    expect(w.print).toHaveBeenCalledOnce();
    expect(w.addEventListener).toHaveBeenCalledWith("afterprint", expect.any(Function), { once: true });
    w.terminar();
    expect(a.hasAttribute(ATTR_CORTA)).toBe(false);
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
