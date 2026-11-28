import type { ChartFacts } from "@/lib/astro/chart";
import { SIGNS, formatDegree, signOf } from "@/lib/astro/zodiac";

const th = "border-b border-linea px-3 py-2 text-left text-sm font-semibold text-bosque";
const td = "border-b border-linea px-3 py-2 text-left text-sm text-tinta";

export default function CuspsTable({ facts }: { facts: ChartFacts }) {
  if (!facts.houses) return null;
  const sistema = facts.houses.system === "placidus" ? "Placidus" : "signo entero (Whole Sign)";
  return (
    <table data-tabla="cuspides" className="w-full border-collapse">
      <caption className="pb-2 text-left text-lg font-bold text-bosque">
        Casas
        <span className="block text-sm font-normal text-suave">Sistema: {sistema}</span>
      </caption>
      <thead>
        <tr>
          <th scope="col" className={th}>Casa</th>
          <th scope="col" className={th}>Signo de la cúspide</th>
          <th scope="col" className={th}>Grado</th>
        </tr>
      </thead>
      <tbody>
        {facts.houses.cusps.map((c, i) => (
          <tr key={i}>
            <th scope="row" className={td}>Casa {i + 1}</th>
            <td className={td}>{SIGNS[signOf(c)].nombre}</td>
            <td className={td}>{formatDegree(c)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
