import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import SignoPage from "@/app/(marketing)/carta-natal/signos/[slug]/page";
import PlanetaPage from "@/app/(marketing)/carta-natal/planetas/[slug]/page";
import CasaPage from "@/app/(marketing)/carta-natal/casas/[n]/page";
import PosicionPage from "@/app/(marketing)/carta-natal/planetas/[slug]/[posicion]/page";
import CartaPage from "@/app/(marketing)/tarot/cartas/[slug]/page";
import TiradaPage from "@/app/(marketing)/tarot/[tirada]/page";
import { extractoPosicion, planetasEn } from "@/lib/astro/posicion-rutas";

const words = (html: string) => html.replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<[^>]+>/g, " ").split(/\s+/).filter(Boolean).length;
const ld = (html: string) =>
  [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].flatMap((m) => {
    const j = JSON.parse(m[1]!);
    return j["@graph"] ?? [j];
  }) as Record<string, unknown>[];
const tipos = (html: string) => ld(html).map((n) => n["@type"]);

describe("T-100 · JSON-LD por tipo de página", () => {
  it("ficha de signo, planeta y casa: Article + BreadcrumbList", async () => {
    const pages = [
      renderToStaticMarkup(await SignoPage({ params: Promise.resolve({ slug: "aries" }) })),
      renderToStaticMarkup(await PlanetaPage({ params: Promise.resolve({ slug: "marte" }) })),
      renderToStaticMarkup(await CasaPage({ params: Promise.resolve({ n: "7" }) })),
    ];
    for (const h of pages) {
      expect(tipos(h)).toEqual(["Article", "BreadcrumbList"]);
      const art = ld(h)[0]!;
      expect(art.description, String(art.headline)).toBeTruthy();
      expect(art.author).toMatchObject({ name: "Humano Despierto" });
      expect(JSON.stringify(ld(h))).not.toMatch(/aggregateRating|offers|"review"/);
    }
  });

  it("posición: Article + BreadcrumbList con el planeta en el medio", async () => {
    const h = renderToStaticMarkup(await PosicionPage({ params: Promise.resolve({ slug: "marte", posicion: "tauro" }) }));
    expect(tipos(h)).toEqual(["Article", "BreadcrumbList"]);
    const names = (ld(h)[1]!.itemListElement as { name: string }[]).map((i) => i.name);
    expect(names).toEqual(["Inicio", "Carta natal", "Marte", "Marte en Tauro"]);
  });

  it("carta de tarot y tirada: Article + BreadcrumbList", async () => {
    const carta = renderToStaticMarkup(await CartaPage({ params: Promise.resolve({ slug: "el-loco" }) }));
    expect(tipos(carta)).toEqual(["Article", "BreadcrumbList"]);
    expect(ld(carta)[0]!.image).toContain("/tarot/rws/");
    const tirada = renderToStaticMarkup(await TiradaPage({ params: Promise.resolve({ tirada: "cruz-celta" }), searchParams: Promise.resolve({}) }));
    expect(tipos(tirada)).toEqual(["Article", "BreadcrumbList"]);
  });

  it("ningún script de JSON-LD contiene un < crudo", async () => {
    const h = renderToStaticMarkup(await SignoPage({ params: Promise.resolve({ slug: "aries" }) }));
    for (const m of h.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)) expect(m[1]).not.toContain("<");
  });
});

describe("T-100 · contenido largo de las fichas (SEO-06) y las tiradas (SEO-07)", () => {
  it("la ficha de un signo suma el extracto de cada planeta en él, bajo h2 y h3, con enlaces", async () => {
    const h = renderToStaticMarkup(await SignoPage({ params: Promise.resolve({ slug: "aries" }) }));
    expect(h).toMatch(/<h2[^>]*>Los planetas en Aries<\/h2>/);
    const items = planetasEn("signo", "aries");
    expect(items.length).toBeGreaterThan(0);
    for (const it of items) {
      const ext = extractoPosicion(it.entrada).replace(/&/g, "&amp;");
      expect(h).toContain(ext);
    }
    expect((h.match(/<h3/g) ?? []).length).toBe(items.length);
    expect(words(h)).toBeGreaterThan(350);
  });

  it("la ficha de un planeta recorre sus 24 posiciones", async () => {
    const h = renderToStaticMarkup(await PlanetaPage({ params: Promise.resolve({ slug: "marte" }) }));
    expect((h.match(/<h3/g) ?? []).length).toBe(24);
    expect(words(h)).toBeGreaterThan(700);
  });

  it("la página de la cruz celta ya no es una herramienta sin texto", async () => {
    const h = renderToStaticMarkup(await TiradaPage({ params: Promise.resolve({ tirada: "cruz-celta" }), searchParams: Promise.resolve({}) }));
    expect(words(h)).toBeGreaterThan(300);
    expect(h).toMatch(/<h2[^>]*>Las posiciones de la tirada<\/h2>/);
  });
});

describe("T-100 · extractoPosicion", () => {
  it("devuelve oraciones completas del texto, entre 60 y 220 caracteres, sin “…”", () => {
    for (const it of planetasEn("signo", "leo")) {
      const e = extractoPosicion(it.entrada);
      expect(e.length).toBeGreaterThanOrEqual(60);
      expect(e.length).toBeLessThanOrEqual(220);
      expect(e).not.toContain("…");
      expect(it.entrada.texto.startsWith(e.replace(/\.$/, ""))).toBe(true);
    }
  });
});
