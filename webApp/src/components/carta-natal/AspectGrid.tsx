import Icon, { astroIcon } from "@/components/atoms/Icon";
import { type Aspect, type AspectId, aspectPoints } from "@/lib/astro/aspects";
import type { ChartFacts } from "@/lib/astro/chart";
import { type PointId, pointName } from "@/lib/astro/zodiac";
import { NOMBRE_ASPECTO } from "./AspectsTable";

// Mismo color por familia que los trazos de la rueda; la conjunción, que la rueda no dibuja, en tinta.
const COLOR: Record<AspectId, string> = {
  conjuncion: "text-tinta",
  sextil: "text-musgo",
  trigono: "text-musgo",
  cuadratura: "text-miel-800",
  oposicion: "text-bosque",
};
const celda = "h-11 min-w-11 border border-linea p-0.5 text-center align-middle";
const orbe = (n: number) => `${n.toFixed(1).replace(".", ",")}°`;

function Punto({ id }: { id: PointId }) {
  if (id === "asc" || id === "mc") {
    return <span className="text-xs font-bold text-bosque" title={pointName(id)}><span aria-hidden="true">{id === "asc" ? "AC" : "MC"}</span><span className="sr-only">{pointName(id)}</span></span>;
  }
  return <span title={pointName(id)}><Icon name={astroIcon(id)} className="text-bosque" /><span className="sr-only">{pointName(id)}</span></span>;
}

/** Grilla triangular cuerpo × cuerpo (T-117): cada par aparece una sola vez, debajo de la diagonal. */
export default function AspectGrid({ facts, aspects }: { facts: ChartFacts; aspects: readonly Aspect[] }) {
  const ids = aspectPoints(facts).map((p) => p.id);
  const porPar = new Map(aspects.map((a) => [`${a.a}|${a.b}`, a]));
  const buscar = (x: PointId, y: PointId) => porPar.get(`${x}|${y}`) ?? porPar.get(`${y}|${x}`);
  return (
    <div data-grilla="aspectos" className="space-y-2">
      <h4 id="grilla-aspectos" className="text-lg font-bold text-bosque">Grilla de aspectos</h4>
      <p data-print-largo className="max-w-[65ch] text-sm text-suave">Cada casillero cruza dos puntos de la carta: el glifo dice el aspecto y el número, el orbe.</p>
      {/* En celular no entra a lo ancho: se desplaza dentro de su marco y no la página entera. `relative`
          hace que los textos sr-only (posición absoluta) también queden adentro y no estiren la página. */}
      <div role="region" aria-label="Grilla de aspectos, se desplaza a lo ancho" tabIndex={0} className="relative overflow-x-auto print:overflow-visible">
        <table aria-labelledby="grilla-aspectos" className="border-collapse">
          <thead>
            <tr>
              <th aria-hidden="true" className="h-11 min-w-11" />
              {ids.slice(0, -1).map((id) => (
                <th key={id} scope="col" className={`${celda} font-normal`}><Punto id={id} /></th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ids.slice(1).map((fila, i) => (
              <tr key={fila}>
                <th scope="row" className={`${celda} font-normal`}><Punto id={fila} /></th>
                {ids.slice(0, i + 1).map((col) => {
                  const a = buscar(col, fila);
                  return (
                    <td key={col} className={celda}>
                      {a && (
                        <span data-celda-aspecto={a.type} className={`flex flex-col items-center leading-tight ${COLOR[a.type]}`}>
                          <Icon name={astroIcon(a.type)} />
                          <span aria-hidden="true" className="text-[11px] text-tinta">{orbe(a.orb)}</span>
                          <span className="sr-only">{`${pointName(a.a)} y ${pointName(a.b)}: ${NOMBRE_ASPECTO[a.type].toLowerCase()}, orbe ${orbe(a.orb)}`}</span>
                        </span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
