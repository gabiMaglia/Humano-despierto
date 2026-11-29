import type { Page } from "@playwright/test";
import { expect, test, assertStackUp } from "./fixtures";
import { psql } from "./db";
import { escribirFecha, escribirHora } from "./campos";

// T-117 · la hoja corta tiene que entrar en UNA página A4 con margen real en el peor caso. Se mide
// de verdad: Chromium genera el PDF y se cuentan sus páginas; además la altura de la hoja impresa
// tiene que dejar al menos 20 mm libres de los 269 útiles (A4 de 297 mm menos los 14 mm de @page).
const UTIL_MM = 297 - 2 * 14;
const MARGEN_MM = 20;
const ANCHO_UTIL_PX = Math.round(((210 - 2 * 14) * 96) / 25.4);
const TODOS_12 = JSON.stringify({ conjuncion: 12, sextil: 12, cuadratura: 12, trigono: 12, oposicion: 12 });

test.describe.configure({ mode: "serial" });
test.beforeAll(() => {
  psql(`delete from public.rate_limit_buckets where split_part(key, ':', 1) = 'calcularCarta';`);
});

async function carta(page: Page, { fecha, hora }: { fecha: string; hora: string | null }) {
  await page.goto("/carta-natal", { waitUntil: "networkidle" });
  await escribirFecha(page, "Fecha de nacimiento", fecha);
  if (hora) await escribirHora(page, "Hora de nacimiento", hora);
  else await page.getByLabel("No sé la hora").check();
  await page.getByRole("button", { name: "No encuentro mi localidad" }).click();
  await page.getByLabel("Latitud").fill("-34.60372");
  await page.getByLabel("Longitud").fill("-58.38159");
  await page.getByLabel("Huso horario (IANA)").fill("America/Argentina/Buenos_Aires");
  await page.getByRole("button", { name: "Calcular mi carta" }).click();
  await expect(page.getByRole("img", { name: "Rueda de la carta natal" })).toBeVisible();
}

const paginas = (pdf: Buffer) => (pdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) ?? []).length;

async function hoja(page: Page, version: "corta" | "completa") {
  await page.emulateMedia({ media: "print" });
  await page.evaluate((corta) => {
    const area = document.querySelector("[data-print-area]")!;
    if (corta) area.setAttribute("data-print-corta", "");
    else area.removeAttribute("data-print-corta");
  }, version === "corta");
  const pdf = await page.pdf({ format: "A4", printBackground: true });
  await page.setViewportSize({ width: ANCHO_UTIL_PX, height: 1000 });
  const mm = await page.evaluate(() => document.querySelector("[data-print-area]")!.getBoundingClientRect().height * 25.4 / 96);
  return { paginas: paginas(pdf), mm };
}

const casos = [
  { nombre: "con hora, orbes del sitio", fecha: "1990-03-15", hora: "14:30", orbes: null, franja: null },
  { nombre: "con hora, orbes en 12 (grilla llena y nota de orbes)", fecha: "1990-03-15", hora: "14:30", orbes: TODOS_12, franja: null },
  { nombre: "sin hora, la Luna cambia de signo", fecha: "2001-09-11", hora: null, orbes: null, franja: null },
  { nombre: "sin hora, la Luna cambia de signo, franja y orbes en 12", fecha: "2001-09-11", hora: null, orbes: TODOS_12, franja: /^Tarde/ },
] as const;

for (const c of casos) {
  test(`PDF corto en una página: ${c.nombre}`, async ({ page, request }) => {
    await assertStackUp(request);
    if (c.orbes) await page.addInitScript((v) => window.localStorage.setItem("hd.carta.orbes", v), c.orbes);
    await carta(page, c);
    if (c.orbes) await expect(page.getByText(/· orbes personalizados$/)).toBeVisible();
    else await expect(page.getByText(/· orbes Urania Trust$/)).toBeVisible();
    if (!c.hora) await expect(page.getByText(/pasó de .* a .*, así que su signo depende de la hora/)).toBeVisible();
    if (c.franja) await page.getByRole("button", { name: c.franja }).click();

    const corta = await hoja(page, "corta");
    test.info().annotations.push({ type: "hoja corta", description: `${corta.mm.toFixed(1)} mm de ${UTIL_MM}` });
    expect(corta.paginas).toBe(1);
    expect(corta.mm).toBeLessThanOrEqual(UTIL_MM - MARGEN_MM);
    if (c.orbes) await expect(page.locator("[data-solo-corta]")).toHaveText(/^Orbes personalizados: conjunción 12°/);

    const completa = await hoja(page, "completa");
    expect(completa.paginas).toBeGreaterThan(1);
  });
}
