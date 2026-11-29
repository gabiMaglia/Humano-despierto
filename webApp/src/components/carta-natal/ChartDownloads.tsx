"use client";

import { useState } from "react";
import Button from "@/components/atoms/Button";
import { type VersionImpresion, imprimir } from "@/lib/ui/imprimir";
import { NOMBRE_ARCHIVO_RUEDA, bajarArchivo, ruedaAPng } from "@/lib/ui/wheel-png";

export default function ChartDownloads() {
  const [error, setError] = useState<string | null>(null);

  async function bajarImagen(e: React.MouseEvent<HTMLButtonElement>) {
    setError(null);
    const svg = e.currentTarget.closest("[data-print-area]")?.querySelector<SVGSVGElement>("svg[data-rueda]");
    try {
      if (!svg) throw new Error("sin rueda");
      bajarArchivo(await ruedaAPng(svg), NOMBRE_ARCHIVO_RUEDA);
    } catch {
      setError("No pudimos armar la imagen. Probá de nuevo o usá «Guardar como PDF».");
    }
  }

  function pdf(e: React.MouseEvent<HTMLButtonElement>, version: VersionImpresion) {
    imprimir(e.currentTarget.closest("[data-print-area]"), version, window);
  }

  return (
    <div className="space-y-2 print:hidden">
      <div className="flex flex-wrap gap-3">
        <Button variant="outline" size="sm" onClick={bajarImagen}>Descargar imagen</Button>
        <Button variant="outline" size="sm" onClick={(e) => pdf(e, "completa")}>Guardar como PDF</Button>
        <Button variant="outline" size="sm" onClick={(e) => pdf(e, "corta")}>Guardar PDF corto</Button>
      </div>
      <p className="text-xs text-suave">El PDF corto es una sola hoja con la rueda, las posiciones y los aspectos, sin la interpretación. Todo se arma en tu dispositivo: tu carta no se envía a ningún lado.</p>
      {error && <p role="alert" className="text-sm text-error">{error}</p>}
    </div>
  );
}
