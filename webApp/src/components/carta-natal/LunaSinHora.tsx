"use client";

import { useState } from "react";
import Button from "@/components/atoms/Button";
import { FRANJAS, FRANJA_IDS, type FranjaId, type MoonDay, describirLuna } from "@/lib/astro/luna-sin-hora";
import { SIGNS } from "@/lib/astro/zodiac";

const horario = (f: FranjaId) => (f === "dia" ? "" : ` (de ${FRANJAS[f].desde} a ${FRANJAS[f].hasta})`);

/** Sin hora la carta se calcula al mediodía. La franja no cambia esa carta (no se guarda): solo
 *  acota dónde pudo estar la Luna, que es lo único que se mueve mucho en un día. */
export default function LunaSinHora({ moonDay, inicial = "dia" }: { moonDay: MoonDay; inicial?: FranjaId }) {
  const [franja, setFranja] = useState<FranjaId>(inicial);
  const luna = describirLuna(moonDay[franja]);
  const cuando = franja === "dia" ? "Ese día" : `Ese día, de ${FRANJAS[franja].desde} a ${FRANJAS[franja].hasta},`;
  return (
    <section data-luna-sin-hora aria-labelledby="sin-hora-titulo" className="space-y-3 rounded-md border border-linea p-4 text-sm text-tinta">
      <h3 id="sin-hora-titulo" data-print-largo className="text-base font-bold text-bosque">Sin hora de nacimiento</h3>
      <ul data-print-largo className="max-w-[65ch] list-disc space-y-1 pl-5">
        <li>La carta se calcula al mediodía del lugar.</li>
        <li>No se calculan Ascendente, Medio Cielo ni casas: dependen de la hora exacta.</li>
        <li>La Luna avanza unos 13° por día, así que su grado es aproximado. Los demás cuerpos casi no cambian en un día.</li>
      </ul>
      <div className="space-y-2">
        <p id="franja-titulo" data-print-largo className="font-semibold text-bosque">Si sabés más o menos cuándo naciste</p>
        <div role="group" aria-labelledby="franja-titulo" className="flex flex-wrap gap-2 print:hidden">
          {FRANJA_IDS.map((f) => (
            <Button key={f} size="sm" variant={f === franja ? "secondary" : "outline"} aria-pressed={f === franja} onClick={() => setFranja(f)}>
              {`${FRANJAS[f].nombre}${horario(f)}`}
            </Button>
          ))}
        </div>
        <p aria-live="polite" className="max-w-[65ch]">
          {`${cuando} la Luna fue de ${luna.desde} a ${luna.hasta}${luna.cambiaDeSigno
            ? `: pasó de ${luna.signos.map((x) => SIGNS[x].nombre).join(" a ")}, así que su signo depende de la hora.`
            : `: estuvo todo el tiempo en ${SIGNS[luna.signos[0]!].nombre}.`}`}
        </p>
      </div>
    </section>
  );
}
