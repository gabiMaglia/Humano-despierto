"use client";

import { useMemo } from "react";
import Icon, { astroIcon } from "@/components/atoms/Icon";
import { useOrbes } from "@/hooks/useOrbes";
import { ASPECTS } from "@/lib/astro/aspects";
import type { ChartFacts } from "@/lib/astro/chart";
import { LIMITE_CASA_GRADOS, cercaDelLimite } from "@/lib/astro/limite-casa";
import { type Orbs, aspectsFor, esDeLosDelSitio } from "@/lib/astro/orbes";
import AspectGrid from "./AspectGrid";
import AspectsTable, { NOMBRE_ASPECTO } from "./AspectsTable";
import ChartWheel, { ASPECT_STYLE } from "./ChartWheel";
import CuspsTable from "./CuspsTable";
import OrbControls from "./OrbControls";
import PositionsTable from "./PositionsTable";

const lista = (orbs: Orbs) => ASPECTS.map((a) => `${NOMBRE_ASPECTO[a.id].toLowerCase()} ${String(orbs[a.id]).replace(".", ",")}°`).join(", ");

type Props = { facts: ChartFacts; orbs: Orbs; onOrbs: (o: Orbs) => void; onReset: () => void };

/** Rueda, tablas y grilla con los orbes que se le pasen. Con los del sitio usa los aspectos que ya
 *  vienen calculados, así la carta por defecto es exactamente la del servidor. */
export function FiguraCarta({ facts, orbs, onOrbs, onReset }: Props) {
  const propios = !esDeLosDelSitio(orbs);
  const aspects = useMemo(() => (propios ? aspectsFor(facts, orbs) : facts.aspects), [facts, orbs, propios]);
  const hayLimite = cercaDelLimite(facts).size > 0;
  return (
    <figure data-figura aria-labelledby="carta-figura" className="space-y-8">
      <div data-zona="rueda" className="mx-auto max-w-[600px]"><ChartWheel facts={facts} aspects={aspects} /></div>
      <div className="print:hidden"><OrbControls orbs={orbs} onOrbs={onOrbs} onReset={onReset} /></div>
      {propios && (
        <p data-nota="orbes-propios" data-zona="nota" className="max-w-[65ch] rounded-md border border-linea p-3 text-sm text-tinta">
          <span data-print-largo>{`Estás viendo orbes propios (${lista(orbs)}). La interpretación de más abajo usa los orbes del sitio.`}</span>
          <span data-solo-corta className="hidden">{`Orbes personalizados: ${lista(orbs)}.`}</span>
        </p>
      )}
      <div data-zona="pos" className="grid gap-8 lg:grid-cols-2">
        <PositionsTable facts={facts} />
        {/* Como la de posiciones: en celular se desplazan dentro de su marco, no la página. */}
        <div data-print-largo role="region" aria-label="Tabla de aspectos" tabIndex={0} className="overflow-x-auto print:overflow-visible"><AspectsTable aspects={aspects} /></div>
        {facts.houses && <div data-print-largo role="region" aria-label="Tabla de cúspides" tabIndex={0} className="overflow-x-auto print:overflow-visible"><CuspsTable facts={facts} /></div>}
      </div>
      <div data-zona="grilla"><AspectGrid facts={facts} aspects={aspects} /></div>
      {hayLimite && (
        <p data-nota="limite-casa" data-print-largo className="max-w-[65ch] text-sm text-tinta">
          Cuando un planeta queda a {LIMITE_CASA_GRADOS}° o menos de la casa que sigue, su tema suele sentirse también en esa casa: puede ayudar mirar las dos. Es una invitación a explorar, no una regla. Además, unos minutos de diferencia en la hora de nacimiento pueden correr las casas.
        </p>
      )}
      <figcaption id="carta-figura" data-zona="ley" className="text-sm text-suave">
        Rueda de la carta: {facts.angles ? "el Ascendente (AC) a la izquierda y las casas en sentido antihorario" : "0° de Aries a la izquierda, sin casas ni ángulos"}.{" "}
        <span data-print-largo>Las tablas de abajo muestran lo mismo en texto.</span>
        <span data-solo-corta className="hidden">La tabla de posiciones, al lado de la rueda, muestra lo mismo en texto.</span>
        <span className="mt-2 flex flex-wrap gap-4">
          {(Object.entries(ASPECT_STYLE) as [keyof typeof ASPECT_STYLE, (typeof ASPECT_STYLE)[keyof typeof ASPECT_STYLE]][]).map(([tipo, s]) => (
            <span key={tipo} data-leyenda={tipo} className="inline-flex items-center gap-2">
              <svg width="28" height="6" aria-hidden="true"><line x1="0" y1="3" x2="28" y2="3" className={s.cls} strokeWidth={2} strokeDasharray={s.dash ?? undefined} /></svg>
              <Icon name={astroIcon(tipo)} className="text-tinta" />
              {s.label}
            </span>
          ))}
        </span>
      </figcaption>
    </figure>
  );
}

export default function ChartFigure({ facts }: { facts: ChartFacts }) {
  const { orbs, setOrbs, reset } = useOrbes();
  return <FiguraCarta facts={facts} orbs={orbs} onOrbs={setOrbs} onReset={reset} />;
}
