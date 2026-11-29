import Link from "next/link";
import { tiradaTexto } from "@/lib/tarot/tirada-texto";
import type { Spread } from "@/lib/tarot/spreads";

const link = "inline-flex min-h-10 items-center font-semibold text-miel-800 hover:underline";
const h2 = "text-2xl font-bold text-bosque";

/** El texto debajo de la herramienta: qué es la tirada, qué significa cada posición y cómo leerla. */
export default function TiradaTexto({ spread }: { spread: Spread }) {
  const t = tiradaTexto(spread);
  const etiqueta = (cartas: number[]) => (cartas.length === 1 ? `Carta ${cartas[0]}` : `Cartas ${cartas.slice(0, -1).join(", ")} y ${cartas.at(-1)}`);
  return (
    <div className="mt-16 max-w-[65ch] space-y-10 border-t border-linea pt-10">
      <section aria-labelledby="que-es" className="space-y-3">
        <h2 id="que-es" className={h2}>Qué mira esta tirada</h2>
        <p>{spread.descripcion}</p>
        <p>{t.resumen}</p>
      </section>
      <section aria-labelledby="posiciones" className="space-y-4">
        <h2 id="posiciones" className={h2}>Las posiciones de la tirada</h2>
        {t.posiciones.map((g) => (
          <div key={g.titulo ?? "unico"} className="space-y-2">
            {g.titulo && <h3 className="text-lg font-bold text-bosque">{g.titulo}</h3>}
            <ul className="space-y-2">
              {g.items.map((i) => (
                <li key={i.cartas.join("-")} data-posicion={i.cartas.join(",")}>
                  <b className="font-semibold text-bosque">{etiqueta(i.cartas)}, {i.nombre}.</b> {i.significado}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>
      <section aria-labelledby="como-se-lee" className="space-y-3">
        <h2 id="como-se-lee" className={h2}>Cómo se lee</h2>
        {t.lectura.map((p) => <p key={p.slice(0, 24)}>{p}</p>)}
      </section>
      {t.decision && (
        <section aria-labelledby="decision" className="space-y-3">
          <h2 id="decision" className={h2}>Cómo se decide el sí o el no</h2>
          {t.decision.map((p) => <p key={p.slice(0, 24)}>{p}</p>)}
        </section>
      )}
      <nav aria-labelledby="mas-tarot" className="space-y-3">
        <h2 id="mas-tarot" className={h2}>Más para explorar</h2>
        <ul className="grid gap-x-6 sm:grid-cols-2">
          <li><Link href="/tarot" className={link}>Todas las tiradas de tarot</Link></li>
          <li><Link href="/tarot/cartas" className={link}>El significado de las 78 cartas</Link></li>
          {t.otras.map((o) => <li key={o.href}><Link href={o.href} className={link}>{o.label}</Link></li>)}
        </ul>
      </nav>
    </div>
  );
}
