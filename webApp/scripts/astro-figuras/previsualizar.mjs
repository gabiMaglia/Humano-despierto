// Vista previa del encuadre: dibuja el rectángulo elegido sobre la lámina entera y atenúa lo que queda afuera,
// para ver ANTES de armar la imagen si la figura entra entera y con aire.
// Uso: node scripts/astro-figuras/previsualizar.mjs <signos|planetas|puntos|dioses> <dirLaminas> <dirSalida> [id...]
import sharp from "sharp";
import { readFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const [serie, dirIn, dirOut, ...ids] = process.argv.slice(2);
if (!["signos", "planetas", "puntos", "dioses"].includes(serie) || !dirIn || !dirOut) throw new Error("uso: previsualizar.mjs <serie> <dirLaminas> <dirSalida> [id...]");
mkdirSync(dirOut, { recursive: true });
const aqui = dirname(fileURLToPath(import.meta.url));
const cfg = JSON.parse(readFileSync(join(aqui, `encuadres-${serie}.json`), "utf8"));
const OW = 700;

for (const [id, c] of Object.entries(cfg)) {
  if (ids.length && !ids.includes(id)) continue;
  const src = sharp(join(dirIn, `${id}.jpg`));
  const { width: W, height: H } = await src.metadata();
  const OH = Math.round((H * OW) / W);
  const [x0, y0, x1, y1] = c.crop.map((v, i) => v * (i % 2 ? OH : OW));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${OW}" height="${OH}">
<defs><mask id="m"><rect width="100%" height="100%" fill="white"/><rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" fill="black"/></mask></defs>
<rect width="100%" height="100%" fill="rgba(20,20,40,0.6)" mask="url(#m)"/>
<rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" fill="none" stroke="red" stroke-width="2"/></svg>`;
  await src.resize(OW, OH).composite([{ input: Buffer.from(svg) }]).jpeg({ quality: 82 }).toFile(join(dirOut, `${id}.jpg`));
  console.log(id, "ok");
}
