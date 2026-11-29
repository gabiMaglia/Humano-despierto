import { getCspNonce } from "@/lib/server/csp-nonce";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import FichaLayout from "@/components/carta-natal/FichaLayout";
import FiguraAstro from "@/components/carta-natal/FiguraAstro";
import ListaPosiciones from "@/components/carta-natal/ListaPosiciones";
import { astroIcon } from "@/components/atoms/Icon";
import { fichaTitle, pageOpenGraph, signDescription } from "@/lib/seo/meta";
import { SIGN_IMAGES } from "@/lib/astro/imagenes";
import { planetasEn } from "@/lib/astro/posicion-rutas";
import { TEMPLATES } from "@/lib/astro/prose";
import { BODY_NAMES, SIGNS, SIGN_IDS, isSignId } from "@/lib/astro/zodiac";

export function generateStaticParams() {
  return SIGN_IDS.map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  if (!isSignId(slug)) return { title: "Signo no encontrado" };
  const e = TEMPLATES.signos[slug];
  const title = fichaTitle(e.nombre);
  const description = signDescription(e.nombre, e.palabras_clave, SIGNS[slug].elemento, SIGNS[slug].modalidad);
  const url = `/carta-natal/signos/${slug}`;
  return { title, description, alternates: { canonical: url }, openGraph: pageOpenGraph({ title, description, url, type: "article" }) };
}

export default async function SignoPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!isSignId(slug)) notFound();
  const i = SIGN_IDS.indexOf(slug);
  const prev = SIGN_IDS[(i + 11) % 12]!;
  const next = SIGN_IDS[(i + 1) % 12]!;
  const s = SIGNS[slug];
  return (
    <FichaLayout
      nonce={await getCspNonce()}
      description={signDescription(s.nombre, TEMPLATES.signos[slug].palabras_clave, s.elemento, s.modalidad)}
      kicker="Signo"
      icon={astroIcon(slug)}
      figura={<FiguraAstro figura={SIGN_IMAGES[slug]} tamano="ficha" />}
      entry={TEMPLATES.signos[slug]}
      datos={[["Elemento", s.elemento], ["Modalidad", s.modalidad], ["Regente tradicional", BODY_NAMES[s.regente]]]}
      path={`/carta-natal/signos/${slug}`}
      prev={{ href: `/carta-natal/signos/${prev}`, label: SIGNS[prev].nombre }}
      next={{ href: `/carta-natal/signos/${next}`, label: SIGNS[next].nombre }}
    >
      <ListaPosiciones titulo={`Los planetas en ${s.nombre}`} items={planetasEn("signo", slug)} />
    </FichaLayout>
  );
}
