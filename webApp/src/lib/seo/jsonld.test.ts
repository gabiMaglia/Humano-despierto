import { describe, expect, it } from "vitest";
import {
  articleLd, blogPostingLd, breadcrumbLd, courseLd, organizationLd, personLd, serializeJsonLd, websiteLd,
} from "./jsonld";

const SITE = "https://escuela.example";

describe("T-100 · serializeJsonLd", () => {
  it("escapa <, > y & y los separadores de línea unicode: el script no se puede cerrar desde un dato", () => {
    const out = serializeJsonLd({ a: "</script><img onerror=x>", b: "a & b", c: "x\u2028y\u2029z" });
    expect(out).not.toMatch(/[<>&\u2028\u2029]/);
    expect(out).toContain("\\u003c/script\\u003e");
    expect(JSON.parse(out)).toEqual({ a: "</script><img onerror=x>", b: "a & b", c: "x\u2028y\u2029z" });
  });
});

describe("T-100 · constructores", () => {
  it("Organization y WebSite: nombre y URL, sin logo ni redes inventadas", () => {
    const org = organizationLd(SITE);
    expect(org).toMatchObject({ "@context": "https://schema.org", "@type": "EducationalOrganization", name: "Humano Despierto", url: SITE });
    expect(org).not.toHaveProperty("logo");
    expect(org).not.toHaveProperty("sameAs");
    expect(websiteLd(SITE)).toMatchObject({ "@type": "WebSite", name: "Humano Despierto", url: SITE, inLanguage: "es-AR" });
  });

  it("BreadcrumbList: posiciones consecutivas desde 1 y URLs absolutas", () => {
    const b = breadcrumbLd(SITE, [{ name: "Inicio", path: "/" }, { name: "Carta natal", path: "/carta-natal" }, { name: "Aries", path: "/carta-natal/signos/aries" }]);
    expect(b["@type"]).toBe("BreadcrumbList");
    expect(b.itemListElement.map((i) => i.position)).toEqual([1, 2, 3]);
    expect(b.itemListElement.map((i) => i.item)).toEqual([`${SITE}/`, `${SITE}/carta-natal`, `${SITE}/carta-natal/signos/aries`]);
  });

  it("Course: solo lo que la ficha muestra; sin precio ni valoraciones", () => {
    const c = courseLd(SITE, { name: "Tarot iniciático", description: "Un recorrido.", path: "/cursos/tarot", teacherName: "Ana", teacherPath: "/guias/ana", level: "Inicial", language: "es" });
    expect(c).toMatchObject({ "@type": "Course", name: "Tarot iniciático", url: `${SITE}/cursos/tarot`, inLanguage: "es-AR", provider: { "@type": "Organization", name: "Humano Despierto" } });
    expect(c.hasCourseInstance).toMatchObject({ "@type": "CourseInstance", courseMode: "online", instructor: { "@type": "Person", name: "Ana", url: `${SITE}/guias/ana` } });
    const json = JSON.stringify(c);
    for (const k of ["offers", "price", "aggregateRating", "review"]) expect(json).not.toContain(k);
  });

  it("Course sin descripción ni docente enlazado: omite los campos, no los inventa", () => {
    const c = courseLd(SITE, { name: "X", path: "/cursos/x", teacherName: "Ana", language: "es" });
    expect(c).not.toHaveProperty("description");
    expect(c.hasCourseInstance.instructor).not.toHaveProperty("url");
  });

  it("Article: editorial es la escuela, URL canónica y sin fechas ni valoraciones inventadas", () => {
    const a = articleLd(SITE, { headline: "Aries en la carta natal", description: "d", path: "/carta-natal/signos/aries", about: "Aries", keywords: ["coraje", "audacia"] });
    expect(a).toMatchObject({
      "@type": "Article", headline: "Aries en la carta natal", url: `${SITE}/carta-natal/signos/aries`, mainEntityOfPage: `${SITE}/carta-natal/signos/aries`,
      inLanguage: "es-AR", author: { "@type": "Organization", name: "Humano Despierto" }, publisher: { "@type": "Organization", name: "Humano Despierto" },
      about: { "@type": "Thing", name: "Aries" }, keywords: "coraje, audacia",
    });
    expect(a).not.toHaveProperty("datePublished");
  });

  it("BlogPosting: autora y fecha del post, categoría como sección", () => {
    const p = blogPostingLd(SITE, { headline: "Un escrito", description: "x", path: "/diario/un-escrito", publishedAt: "2026-05-01T10:00:00Z", authorName: "Ana", authorPath: "/guias/ana", section: "Tarot" });
    expect(p).toMatchObject({ "@type": "BlogPosting", datePublished: "2026-05-01T10:00:00Z", articleSection: "Tarot", author: { "@type": "Person", name: "Ana", url: `${SITE}/guias/ana` } });
  });

  it("Person: nombre, URL y lo que la página dice de la guía", () => {
    const p = personLd(SITE, { name: "Ana Pérez", path: "/guias/ana", description: "Tarotista.", discipline: "Tarot" });
    expect(p).toMatchObject({ "@type": "Person", name: "Ana Pérez", url: `${SITE}/guias/ana`, description: "Tarotista.", knowsAbout: "Tarot", worksFor: { "@type": "EducationalOrganization", name: "Humano Despierto" } });
  });
});
