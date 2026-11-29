"use client";

import { useOrbes } from "@/hooks/useOrbes";
import { esDeLosDelSitio, type Orbs } from "@/lib/astro/orbes";

export function OrbesEtiqueta({ orbs }: { orbs: Orbs }) {
  return esDeLosDelSitio(orbs) ? "orbes Urania Trust" : "orbes personalizados";
}

/** El final de la línea de datos de la carta: lee la misma preferencia que la figura. En el servidor
 *  y al hidratar son los del sitio, así la cabecera por defecto queda igual que antes. */
export default function OrbesDeLaCarta() {
  const { orbs } = useOrbes();
  return <OrbesEtiqueta orbs={orbs} />;
}
