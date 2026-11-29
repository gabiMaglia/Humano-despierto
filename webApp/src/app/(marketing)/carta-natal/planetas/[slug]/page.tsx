import { getCspNonce } from "@/lib/server/csp-nonce";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import FichaLayout from "@/components/carta-natal/FichaLayout";
import FiguraAstro from "@/components/carta-natal/FiguraAstro";
import ListaPosiciones from "@/components/carta-natal/ListaPosiciones";
import { astroIcon } from "@/components/atoms/Icon";
import { bodyDescription, fichaTitle, pageOpenGraph } from "@/lib/seo/meta";
import { figuraDeCuerpo } from "@/lib/astro/imagenes";
import { posicionesDe } from "@/lib/astro/posicion-rutas";
import { isPlanetId } from "@/lib/astro/posiciones";
import { TEMPLATES } from "@/lib/astro/prose";
import { BODY_IDS, BODY_NAMES, SIGNS, SIGN_IDS, bodyBySlug, bodySlug, type BodyId } from "@/lib/astro/zodiac";

const TIPO: Partial<Record<BodyId, string>> = {
  quiron: "Cuerpo menor (centauro)",
  nodo_norte: "Punto calculado: nodo verdadero de la Luna",
  lilith_media: "Punto calculado: apogeo medio de la Luna",
};

export function generateStaticParams() {
  return BODY_IDS.map((b) => ({ slug: bodySlug(b) }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const id = bodyBySlug(slug);
  if (!id) return { title: "Planeta no encontrado" };
  const e = TEMPLATES.cuerpos[id];
  const title = fichaTitle(e.nombre);
  const description = bodyDescription(e.nombre, e.palabras_clave);
  const url = `/carta-natal/planetas/${slug}`;
  return { title, description, alternates: { canonical: url }, openGraph: pageOpenGraph({ title, description, url, type: "article" }) };
}

export default async function PlanetaPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const id = bodyBySlug(slug);
  if (!id) notFound();
  const i = BODY_IDS.indexOf(id);
  const prev = BODY_IDS[(i + BODY_IDS.length - 1) % BODY_IDS.length]!;
  const next = BODY_IDS[(i + 1) % BODY_IDS.length]!;
  const rige = SIGN_IDS.filter((s) => SIGNS[s].regente === id).map((s) => SIGNS[s].nombre);
  const datos: [string, string][] = [["Tipo", TIPO[id] ?? (id === "sol" || id === "luna" ? "Luminaria" : "Planeta")]];
  if (rige.length > 0) datos.push(["Rige (tradicional)", rige.join(" y ")]);
  const figura = figuraDeCuerpo(id);
  return (
    <FichaLayout
      nonce={await getCspNonce()}
      description={bodyDescription(TEMPLATES.cuerpos[id].nombre, TEMPLATES.cuerpos[id].palabras_clave)}
      kicker="Planetas y puntos"
      icon={astroIcon(id)}
      figura={figura && <FiguraAstro figura={figura} tamano="ficha" />}
      entry={TEMPLATES.cuerpos[id]}
      datos={datos}
      path={`/carta-natal/planetas/${slug}`}
      prev={{ href: `/carta-natal/planetas/${bodySlug(prev)}`, label: BODY_NAMES[prev] }}
      next={{ href: `/carta-natal/planetas/${bodySlug(next)}`, label: BODY_NAMES[next] }}
    >
      {isPlanetId(id) && <ListaPosiciones titulo={`${BODY_NAMES[id]} en cada signo y en cada casa`} items={posicionesDe(id)} />}
    </FichaLayout>
  );
}
