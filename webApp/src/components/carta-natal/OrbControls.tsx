import Button from "@/components/atoms/Button";
import Icon, { astroIcon } from "@/components/atoms/Icon";
import { ASPECTS } from "@/lib/astro/aspects";
import { DEFAULT_ORBS, ORB_MAX, ORB_MIN, ORB_PASO, clampOrb, esDeLosDelSitio, type Orbs } from "@/lib/astro/orbes";
import { NOMBRE_ASPECTO } from "./AspectsTable";

const grados = (n: number) => `${String(n).replace(".", ",")}°`;

type Props = { orbs: Orbs; onOrbs: (o: Orbs) => void; onReset: () => void };

/** Un paso de 1° por botón: sin campos de texto ni deslizadores nativos (reglas «Brote»). */
export default function OrbControls({ orbs, onOrbs, onReset }: Props) {
  const mover = (id: keyof Orbs, delta: number) => onOrbs({ ...orbs, [id]: clampOrb(orbs[id] + delta)! });
  return (
    <section aria-labelledby="orbes-titulo" data-orbes className="space-y-3 rounded-lg border border-linea p-4 print:hidden">
      <h4 id="orbes-titulo" className="text-lg font-bold text-bosque">Orbes</h4>
      <p className="max-w-[65ch] text-sm text-suave">
        {`Cuántos grados de margen acepta cada aspecto, de ${ORB_MIN}° a ${ORB_MAX}°. Los del sitio son los de la Urania Trust; si los cambiás, la rueda, la lista y la grilla se rehacen al instante y tu navegador los recuerda.`}
      </p>
      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {ASPECTS.map(({ id }) => {
          const nombre = NOMBRE_ASPECTO[id];
          return (
            <li key={id} className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-sm text-tinta">
                <Icon name={astroIcon(id)} />
                {nombre}
              </span>
              <span className="inline-flex items-center gap-2">
                <Button variant="outline" size="sm" aria-label={`Achicar el orbe de ${nombre.toLowerCase()}`}
                  disabled={orbs[id] <= ORB_MIN} onClick={() => mover(id, -ORB_PASO)}>−</Button>
                <output aria-live="polite" aria-label={`Orbe de ${nombre.toLowerCase()}`} className="w-10 text-center text-sm font-semibold text-tinta">
                  {grados(orbs[id])}
                </output>
                <Button variant="outline" size="sm" aria-label={`Agrandar el orbe de ${nombre.toLowerCase()}`}
                  disabled={orbs[id] >= ORB_MAX} onClick={() => mover(id, ORB_PASO)}>+</Button>
              </span>
            </li>
          );
        })}
      </ul>
      <Button variant="ghost" size="sm" disabled={esDeLosDelSitio(orbs)} onClick={onReset}>Volver a los valores del sitio</Button>
      <p className="sr-only">{`Valores del sitio: ${ASPECTS.map((a) => `${NOMBRE_ASPECTO[a.id].toLowerCase()} ${grados(DEFAULT_ORBS[a.id])}`).join(", ")}.`}</p>
    </section>
  );
}
