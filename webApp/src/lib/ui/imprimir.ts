export const ATTR_CORTA = "data-print-corta";
export type VersionImpresion = "completa" | "corta";

type Area = { setAttribute(k: string, v: string): void; removeAttribute(k: string): void };
type Medio = {
  addEventListener(t: "change", fn: (e: { matches: boolean }) => void): void;
  removeEventListener(t: "change", fn: (e: { matches: boolean }) => void): void;
};
type Ventana = {
  print(): void;
  addEventListener(t: "afterprint" | "focus", fn: () => void): void;
  removeEventListener(t: "afterprint" | "focus", fn: () => void): void;
  matchMedia?(q: string): Medio;
};

/** La hoja corta (T-117) es la misma área con una marca que el CSS de impresión lee. Se saca al
 *  terminar para que un Ctrl+P posterior imprima la completa: `afterprint` no llega en todos los
 *  navegadores, así que también al salir del medio impresión o al volver el foco a la ventana. */
export function imprimir(area: Area | null, version: VersionImpresion, win: Ventana): void {
  area?.removeAttribute(ATTR_CORTA);
  if (!area || version !== "corta") {
    win.print();
    return;
  }
  area.setAttribute(ATTR_CORTA, "");
  const medio = win.matchMedia?.("print");
  const alCambiar = (e: { matches: boolean }) => { if (!e.matches) limpiar(); };
  function limpiar() {
    area!.removeAttribute(ATTR_CORTA);
    win.removeEventListener("afterprint", limpiar);
    win.removeEventListener("focus", limpiar);
    medio?.removeEventListener("change", alCambiar);
  }
  win.addEventListener("afterprint", limpiar);
  medio?.addEventListener("change", alCambiar);
  win.print();
  // Después de print(): en Chrome print() bloquea y el foco vuelve al cerrar el diálogo; en Safari
  // print() vuelve enseguida, pero el foco recién vuelve cuando se cierra la hoja de impresión.
  win.addEventListener("focus", limpiar);
}
