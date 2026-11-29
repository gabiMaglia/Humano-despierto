import { SITE_DEFAULT_DESCRIPTION, SITE_NAME } from "@/lib/seo/meta";

const CONTEXT = "https://schema.org";
const LANG = "es-AR";

/** Los `<` y `>` del dato no pueden cerrar el script; U+2028/9 rompían el JS embebido en motores viejos. */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/[\u2028\u2029]/g, (c) => `\\u${c.charCodeAt(0).toString(16)}`);
}

const abs = (site: string, path: string) => `${site}${path}`;
const orgRef = (site: string) => ({ "@type": "Organization" as const, name: SITE_NAME, url: site });

export function organizationLd(site: string) {
  return { "@context": CONTEXT, "@type": "EducationalOrganization" as const, name: SITE_NAME, url: site, description: SITE_DEFAULT_DESCRIPTION };
}

export function websiteLd(site: string) {
  return { "@context": CONTEXT, "@type": "WebSite" as const, name: SITE_NAME, url: site, inLanguage: LANG };
}

export function breadcrumbLd(site: string, items: readonly { name: string; path: string }[]) {
  return {
    "@context": CONTEXT,
    "@type": "BreadcrumbList" as const,
    itemListElement: items.map((it, i) => ({ "@type": "ListItem" as const, position: i + 1, name: it.name, item: abs(site, it.path) })),
  };
}

type CourseInput = { name: string; description?: string | null; path: string; teacherName: string; teacherPath?: string | null; level?: string; language: string };

/** Sin `offers` ni `aggregateRating`: la inscripción es un pedido que aprueba la escuela, no una compra. */
export function courseLd(site: string, c: CourseInput) {
  return {
    "@context": CONTEXT,
    "@type": "Course" as const,
    name: c.name,
    ...(c.description ? { description: c.description } : {}),
    url: abs(site, c.path),
    // El catálogo en español es rioplatense, igual que el resto de las páginas.
    inLanguage: c.language === "es" ? LANG : c.language,
    ...(c.level ? { educationalLevel: c.level } : {}),
    provider: orgRef(site),
    hasCourseInstance: {
      "@type": "CourseInstance" as const,
      courseMode: "online",
      instructor: { "@type": "Person" as const, name: c.teacherName, ...(c.teacherPath ? { url: abs(site, c.teacherPath) } : {}) },
    },
  };
}

type ArticleInput = { headline: string; description?: string | null; path: string; about?: string; keywords?: readonly string[]; image?: string };

/** Las fichas son textos de la escuela: la escuela firma. Sin fechas, porque la página no muestra ninguna. */
export function articleLd(site: string, a: ArticleInput) {
  return {
    "@context": CONTEXT,
    "@type": "Article" as const,
    headline: a.headline,
    ...(a.description ? { description: a.description } : {}),
    url: abs(site, a.path),
    mainEntityOfPage: abs(site, a.path),
    inLanguage: LANG,
    ...(a.about ? { about: { "@type": "Thing" as const, name: a.about } } : {}),
    ...(a.keywords?.length ? { keywords: a.keywords.join(", ") } : {}),
    ...(a.image ? { image: a.image } : {}),
    author: orgRef(site),
    publisher: orgRef(site),
  };
}

type PostInput = { headline: string; description?: string | null; path: string; publishedAt: string; authorName: string; authorPath?: string | null; section?: string };

export function blogPostingLd(site: string, p: PostInput) {
  return {
    "@context": CONTEXT,
    "@type": "BlogPosting" as const,
    headline: p.headline,
    ...(p.description ? { description: p.description } : {}),
    url: abs(site, p.path),
    mainEntityOfPage: abs(site, p.path),
    inLanguage: LANG,
    datePublished: p.publishedAt,
    ...(p.section ? { articleSection: p.section } : {}),
    author: { "@type": "Person" as const, name: p.authorName, ...(p.authorPath ? { url: abs(site, p.authorPath) } : {}) },
    publisher: orgRef(site),
  };
}

type PersonInput = { name: string; path: string; description?: string | null; discipline?: string | null };

export function personLd(site: string, p: PersonInput) {
  return {
    "@context": CONTEXT,
    "@type": "Person" as const,
    name: p.name,
    url: abs(site, p.path),
    ...(p.description ? { description: p.description } : {}),
    ...(p.discipline ? { knowsAbout: p.discipline } : {}),
    worksFor: { "@type": "EducationalOrganization" as const, name: SITE_NAME, url: site },
  };
}
