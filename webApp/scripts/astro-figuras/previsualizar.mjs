// Vista previa de los polígonos: dibuja el polígono (rojo) y los huecos (celeste) sobre la lámina entera y atenúa
// lo que queda afuera, para ver qué se amputa ANTES de procesar. Es la herramienta con la que se revisa cada recorte.
// Uso: node scripts/astro-figuras/previsualizar.mjs <signos|planetas|puntos|dioses> <dirLaminas> <dirSalida> [id...] [--ancho=1200]
// Opcional: --zoom=x0,y0,x1,y1 recorta la salida (en fracciones de la lámina) y la agranda, para mirar un borde de cerca.
import sharp from "sharp";
import { readFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const flags = Object.fromEntries(args.filter((a) => a.startsWith("--")).map((a) => a.slice(2).split("=")));
const [serie, dirIn, dirOut, ...ids] = args.filter((a) => !a.startsWith("--"));
if (!["signos", "planetas", "puntos", "dioses"].includes(serie) || !dirIn || !dirOut) throw new Error("uso: previsualizar.mjs <signos|planetas|puntos|dioses> <dirLaminas> <dirSalida> [id...]");
mkdirSync(dirOut, { recursive: true });
const cfg = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), `poligonos-${serie}.json`), "utf8"));
const OW = Number(flags.ancho ?? 1200);

for (const [id, c] of Object.entries(cfg)) {
  if (ids.length && !ids.includes(id)) continue;
  const src = sharp(join(dirIn, `${id}.jpg`));
  const { width: W, height: H } = await src.metadata();
  const [vx0, vy0, vx1] = c.vista ?? c.ventana;
  const k = ((vx1 - vx0) * W) / (c.vistaAncho ?? 1200); // píxeles de lámina por píxel de la vista
  const f = OW / W; // de píxeles de lámina a píxeles de salida
  const OH = Math.round(H * f);
  const pt = ([x, y]) => `${(vx0 * W + x * k) * f},${(vy0 * H + y * k) * f}`;
  const pol = (pl, relleno, trazo) => `<polygon points="${pl.map(pt).join(" ")}" fill="${relleno}" stroke="${trazo}" stroke-width="2"/>`;
  const rect = (h) => [[h[0], h[1]], [h[2], h[1]], [h[2], h[3]], [h[0], h[3]]];
  const piezas = c.poligonos ?? [c.poligono];
  const huecos = (c.huecos ?? []).map((h) => (Array.isArray(h[0]) ? h : rect(h)));
  const mover = c.mover ?? [];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${OW}" height="${OH}">
<defs><mask id="m"><rect width="100%" height="100%" fill="white"/>${piezas.map((p) => pol(p, "black", "black")).join("")}${huecos.map((p) => pol(p, "white", "white")).join("")}</mask></defs>
<rect width="100%" height="100%" fill="rgba(20,20,40,0.62)" mask="url(#m)"/>
${piezas.map((p) => pol(p, "none", "red")).join("")}${huecos.map((p) => pol(p, "none", "cyan")).join("")}
<rect x="${vx0 * OW}" y="${vy0 * OH}" width="${(vx1 - vx0) * OW}" height="${(c.vista ?? c.ventana)[3] * OH - vy0 * OH}" fill="none" stroke="orange" stroke-dasharray="6 4"/>
${mover.some((m) => m[0] || m[1]) ? `<text x="10" y="20" fill="red" font-size="16">piezas movidas: ${JSON.stringify(mover)}</text>` : ""}
</svg>`;
  let img = src.resize(OW, OH).composite([{ input: Buffer.from(svg) }]);
  if (flags.zoom) {
    const [a, b, d, e] = flags.zoom.split(",").map(Number);
    const base = await img.png().toBuffer();
    img = sharp(base).extract({ left: Math.round(a * OW), top: Math.round(b * OH), width: Math.round((d - a) * OW), height: Math.round((e - b) * OH) }).resize({ width: 1100 });
  }
  await img.jpeg({ quality: 86 }).toFile(join(dirOut, `${id}.jpg`));
  console.log(id, "ok");
}
