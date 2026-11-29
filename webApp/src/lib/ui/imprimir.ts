export const ATTR_CORTA = "data-print-corta";
export type VersionImpresion = "completa" | "corta";

type Area = { setAttribute(k: string, v: string): void; removeAttribute(k: string): void };
type Ventana = { print(): void; addEventListener(t: "afterprint", fn: () => void, o: { once: true }): void };

/** La hoja corta (T-117) es la misma área con una marca que el CSS de impresión lee; se saca al
 *  terminar para que un Ctrl+P posterior imprima la completa. */
export function imprimir(area: Area | null, version: VersionImpresion, win: Ventana): void {
  area?.removeAttribute(ATTR_CORTA);
  if (area && version === "corta") {
    area.setAttribute(ATTR_CORTA, "");
    win.addEventListener("afterprint", () => area.removeAttribute(ATTR_CORTA), { once: true });
  }
  win.print();
}
