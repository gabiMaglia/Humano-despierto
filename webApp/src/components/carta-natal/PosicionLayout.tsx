import Link from "next/link";
import Icon, { astroIcon } from "@/components/atoms/Icon";
import { ButtonLink } from "@/components/atoms/Button";
import { posicionPath, tituloPosicion, vecinosDe, type PosicionRef } from "@/lib/astro/posicion-rutas";
import { AVISO_MARCO, TEMPLATES } from "@/lib/astro/prose";
import { figuraDePlaneta, SIGN_IMAGES } from "@/lib/astro/imagenes";
import { BODY_NAMES, SIGNS, bodySlug } from "@/lib/astro/zodiac";
import JsonLd from "@/components/seo/JsonLd";
import { articleLd, breadcrumbLd } from "@/lib/seo/jsonld";
import { posicionDescription } from "@/lib/seo/meta";
import { getSiteUrl } from "@/lib/server/site-url";
import AstroEthicsNote from "./AstroEthicsNote";
import FiguraAstro from "./FiguraAstro";

const linkCls = "inline-flex min-h-10 items-center text-miel-800 hover:underline";

export default function PosicionLayout({ posicion, nonce }: { posicion: PosicionRef; nonce?: string }) {
  const { planeta, tipo, clave, entrada } = posicion;
  const titulo = tituloPosicion(planeta, tipo, clave);
  const path = posicionPath(planeta, tipo, clave);
  const { prev, next } = vecinosDe(posicion);
  // En un signo manda la figura del signo; en una casa, la del planeta si la tiene.
  const figura = tipo === "signo" ? SIGN_IMAGES[clave] : figuraDePlaneta(planeta);
  const fichaPunto = tipo === "signo"
    ? { href: `/carta-natal/signos/${clave}`, nombre: SIGNS[clave].nombre, frase: TEMPLATES.signos[clave].frase }
    : { href: `/carta-natal/casas/${clave}`, nombre: `la casa ${clave}`, frase: TEMPLATES.casas[clave].frase };
  const contexto = [
    { href: `/carta-natal/planetas/${bodySlug(planeta)}`, nombre: BODY_NAMES[planeta], frase: TEMPLATES.cuerpos[planeta].frase },
    fichaPunto,
  ];
  const site = getSiteUrl();
  const planetaPath = `/carta-natal/planetas/${bodySlug(planeta)}`;
  const jsonLd = [
    articleLd(site, { headline: `${titulo} en la carta natal`, description: posicionDescription(entrada, titulo), path, about: titulo }),
    breadcrumbLd(site, [
      { name: "Inicio", path: "/" },
      { name: "Carta natal", path: "/carta-natal" },
      { name: BODY_NAMES[planeta], path: planetaPath },
      { name: titulo, path },
    ]),
  ];
  return (
    <div className="min-h-screen bg-fondo text-tinta">
      <JsonLd data={jsonLd} nonce={nonce} />
      <div className="mx-auto max-w-[900px] px-6 pt-8">
        <Link href="/carta-natal" className={`${linkCls} gap-2 text-sm font-semibold`}>
          <Icon name="arrow-left" />
          Carta natal
        </Link>
      </div>
      <main className="mx-auto max-w-[900px] space-y-10 px-6 pb-20 pt-6">
        <header className="md:grid md:grid-cols-[1fr_auto] md:items-center md:gap-10">
          <div>
            <p className="text-sm font-semibold text-miel-800">{tipo === "signo" ? "Planeta en signo" : "Planeta en casa"}</p>
            <h1 className="mt-2 flex items-center gap-4 text-display-lg leading-[1.08] tracking-[-0.025em]">
              <Icon name={astroIcon(planeta)} className="h-10 w-10 text-musgo" />
              {titulo}
            </h1>
            <ul className="mt-5 max-w-[65ch] space-y-2 text-suave">
              {contexto.map((c) => (
                <li key={c.href}>
                  {c.frase}{" "}
                  <Link href={c.href} className="font-semibold text-miel-800 hover:underline">Ver la ficha de {c.nombre}</Link>
                </li>
              ))}
            </ul>
          </div>
          {figura && <FiguraAstro figura={figura} tamano="posicion" className="mt-6 md:mt-0" />}
        </header>
        <article className="space-y-6 text-lg">
          <p className="max-w-[65ch]">{entrada.texto}</p>
          <section className="max-w-[65ch] space-y-1">
            <h2 className="text-xl font-bold text-bosque">Luz</h2>
            <p>{entrada.luz}</p>
          </section>
          <section className="max-w-[65ch] space-y-1">
            <h2 className="text-xl font-bold text-bosque">Sombra</h2>
            <p>{entrada.sombra}</p>
          </section>
        </article>
        <ButtonLink href="/carta-natal" arrow>Calculá tu carta natal</ButtonLink>
        <nav aria-label="Posiciones vecinas" className="flex justify-between gap-4 text-sm font-semibold">
          <Link href={posicionPath(prev.planeta, prev.tipo, prev.clave)} className={linkCls}>{tituloPosicion(prev.planeta, prev.tipo, prev.clave)}</Link>
          <Link href={posicionPath(next.planeta, next.tipo, next.clave)} className={linkCls}>{tituloPosicion(next.planeta, next.tipo, next.clave)}</Link>
        </nav>
        <AstroEthicsNote text={AVISO_MARCO} />
      </main>
    </div>
  );
}
