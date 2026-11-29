// Arma la imagen final de cada figura: la lámina entera (o un encuadre rectangular que contiene la figura entera, con aire)
// dentro de un marco xilográfico de Lucas Cranach el Viejo y taller (Met, CC0). Reemplaza al recorte por silueta, que siempre amputaba algo.
// Uso: node scripts/astro-figuras/enmarcar.mjs <signos|planetas|puntos|dioses> <dirLaminas> <dirSalida> --orla=<orla.jpg> [id...]
//        [--papel=f7f5f0|original] [--escena=uniforme|0.5..1] [--lado=560] [--calidad=70]
//   --papel f7f5f0 (por defecto): tinta sobre transparente, el papel queda del color del fondo del sitio.
//   --papel original: el papel amarillento de los impresos, opaco.
//   --lado: lado mayor del encuadre en píxeles (la orla suma alrededor). --calidad: WebP.
import sharp from "sharp";
import { readFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const flags = Object.fromEntries(args.filter((a) => a.startsWith("--")).map((a) => a.slice(2).split("=")));
const [serie, dirIn, dirOut, ...ids] = args.filter((a) => !a.startsWith("--"));
if (!["signos", "planetas", "puntos", "dioses"].includes(serie) || !dirIn || !dirOut || !flags.orla) throw new Error("uso: enmarcar.mjs <serie> <dirLaminas> <dirSalida> --orla=<orla.jpg> [id...]");
mkdirSync(dirOut, { recursive: true });
const aqui = dirname(fileURLToPath(import.meta.url));
const cfg = JSON.parse(readFileSync(join(aqui, `encuadres-${serie}.json`), "utf8"));
const orla = JSON.parse(readFileSync(join(aqui, "orla.json"), "utf8"));
const PAPEL = flags.papel ?? "f7f5f0";
if (!["f7f5f0", "original"].includes(PAPEL)) throw new Error("--papel: f7f5f0 u original");
const LADO = Number(flags.lado ?? 560), CALIDAD = Number(flags.calidad ?? 70);
const TINTA = [28, 24, 18], FONDO = [247, 245, 240];

// La banda de la eclíptica (barra punteada que cruza las láminas de Hevelius): fila con más tinta de toda la lámina,
// con su inclinación (solo donde el encuadre declara `ecliptica`: las láminas de los signos; Centaurus y Draco no la traen); se rellena por interpolación entre las filas de arriba y de abajo.
function franja(gray, W, H, guia) {
  const cuenta = (y, x0, x1) => { let n = 0; for (let x = x0; x < x1; x += 2) if (gray[y * W + x] < 110) n++; return n; };
  let mejor = 0, centro = Math.round(H * guia);
  for (let y = Math.round(H * (guia - 0.05)); y < H * (guia + 0.05); y++) { const n = cuenta(y, 0, W); if (n > mejor) { mejor = n; centro = y; } }
  let arriba = 0, abajo = 0;
  while (cuenta(centro - arriba - 1, 0, W) > mejor * 0.5) arriba++;
  while (cuenta(centro + abajo + 1, 0, W) > mejor * 0.5) abajo++;
  const TRAMO = 160, pts = [], rango = Math.round(H * 0.015);
  for (let xs = 0; xs + TRAMO <= W; xs += TRAMO) {
    let m = 0, py = centro;
    for (let y = centro - rango; y <= centro + rango; y++) { const n = cuenta(y, xs, xs + TRAMO); if (n > m) { m = n; py = y; } }
    if (m > TRAMO * 0.2) pts.push([xs + TRAMO / 2, py]);
  }
  const pend = [];
  for (let i = 0; i < pts.length; i++) for (let j = i + 4; j < pts.length; j++) pend.push((pts[j][1] - pts[i][1]) / (pts[j][0] - pts[i][0]));
  pend.sort((p, q) => p - q);
  const m = pend.length ? pend[Math.floor(pend.length / 2)] : 0;
  const cs = pts.map(([x, y]) => y - m * x).sort((p, q) => p - q);
  const c0 = cs.length ? cs[Math.floor(cs.length / 2)] : centro;
  return (x) => { const y = m * x + c0; return [y - arriba - 4, y + abajo + 4]; };
}

async function cargar(ruta, [x0, y0, x1, y1], quitarBanda, guia) {
  const meta = await sharp(ruta).metadata();
  const left = Math.round(meta.width * x0), top = Math.round(meta.height * y0), w = Math.round(meta.width * (x1 - x0)), h = Math.round(meta.height * (y1 - y0));
  const esc = Math.min(LADO / w, LADO / h);
  const { data, info } = await sharp(ruta).extract({ left, top, width: w, height: h }).resize(Math.round(w * esc), Math.round(h * esc), { kernel: "lanczos3" }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  if (quitarBanda) {
    const gris = await sharp(ruta).greyscale().raw().toBuffer();
    const banda = franja(gris, meta.width, meta.height, guia);
    const src = Buffer.from(data), alto = (a, b) => b - a + 1;
    for (let x = 0; x < info.width; x++) {
      const [fa, fb] = banda(left + x / esc);
      const a = Math.round((fa - top) * esc), b = Math.round((fb - top) * esc), n = alto(a, b);
      for (let y = Math.max(a, 0); y <= Math.min(b, info.height - 1); y++) {
        const t = (y - a + 0.5) / n, up = Math.min(Math.max(a - 1 - (y - a), 0), info.height - 1), dn = Math.min(Math.max(b + 1 + (b - y), 0), info.height - 1);
        for (let c = 0; c < 3; c++) data[(y * info.width + x) * 3 + c] = Math.round(src[(up * info.width + x) * 3 + c] * (1 - t) + src[(dn * info.width + x) * 3 + c] * t);
      }
    }
  }
  return { data, w: info.width, h: info.height };
}

// Marco de Lucas Cranach el Viejo (portada de Wittenberg, Met, CC0). Medidas de la lámina en orla.json:
//  - escena de arriba y escena de abajo: ENTERAS, sin espejar, a todo el ancho del marco;
//  - columnas de los costados: una figura completa con su arco por tramo; se repite el tramo entero (se corta entre figuras,
//    nunca por la mitad de un personaje) y se ajusta apenas a la altura de la lámina.
// --escena=uniforme (por defecto): escala uniforme al ancho, la escena crece en alto; --escena=<0..1>: alto de la escena
// multiplicado por ese factor sobre el uniforme (deforma). El grosor lateral es una fracción fija del lado menor.
async function enmarcar(art) {
  const [ox0, , ox1] = orla.exterior, [ay0, ay1] = orla.escenaArriba, [by0, by1] = orla.escenaAbajo;
  const [li0, li1] = orla.columnaIzq, [ri0, ri1] = orla.columnaDer, [cy0, cy1] = orla.columnasY;
  const s = (orla.grosor * Math.min(art.w, art.h)) / (li1 - li0);
  const L = Math.round((li1 - li0) * s), R = Math.round((ri1 - ri0) * s);
  const total = L + art.w + R, sx = total / (ox1 - ox0);
  const esc = flags.escena ?? orla.escala; // 0.6 por defecto (orla.json): ver design-language
  const v = esc && esc !== "uniforme" ? Number(esc) : 1;
  const T = Math.round((ay1 - ay0) * sx * v), Bm = Math.round((by1 - by0) * sx * v);
  const crop = (x0, y0, x1, y1, w, h) => sharp(flags.orla).extract({ left: x0, top: y0, width: x1 - x0, height: y1 - y0 }).resize(w, h, { fit: "fill" }).removeAlpha().toBuffer();
  const columna = async (x0, x1, w, x) => {
    const tileH = (cy1 - cy0) * s, n = Math.max(1, Math.round(art.h / tileH)), alto = Math.round(art.h / n), res = [];
    const unit = await crop(x0, cy0, x1, cy1, w, alto);
    for (let i = 0; i < n; i++) res.push({ input: unit, left: x, top: T + i * alto });
    if (n * alto < art.h) res.push({ input: await crop(x0, cy0, x1, cy1, w, art.h - n * alto), left: x, top: T + n * alto });
    return res;
  };
  const arte = await sharp(art.data, { raw: { width: art.w, height: art.h, channels: 3 } }).png().toBuffer();
  const partes = [
    { input: await crop(ox0, ay0, ox1, ay1, total, T), left: 0, top: 0 },
    { input: await crop(ox0, by0, ox1, by1, total, Bm), left: 0, top: T + art.h },
    ...(await columna(li0, li1, L, 0)), ...(await columna(ri0, ri1, R, L + art.w)),
    { input: arte, left: L, top: T },
  ];
  const Bf = Bm;
  const { data, info } = await sharp({ create: { width: L + art.w + R, height: T + art.h + Bf, channels: 3, background: "#ffffff" } }).composite(partes).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, w: info.width, h: info.height };
}

// Tinta sobre transparente: alfa por luminancia contra el papel local.
async function entintar({ data, w, h }) {
  const piso = 0.1, gamma = Number(flags.gamma ?? orla.gamma ?? 1.0), techo = 0.78;
  const g = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) g[i] = Math.round(0.2126 * data[i * 3] + 0.7152 * data[i * 3 + 1] + 0.0722 * data[i * 3 + 2]);
  const B = Math.max(12, Math.round(Math.min(w, h) / 36)), bw = Math.ceil(w / B), bh = Math.ceil(h / B), bg = new Uint8Array(bw * bh);
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
    const v = [];
    for (let y = by * B; y < Math.min(h, (by + 1) * B); y++) for (let x = bx * B; x < Math.min(w, (bx + 1) * B); x++) v.push(g[y * w + x]);
    v.sort((p, q) => p - q);
    bg[by * bw + bx] = v[Math.floor(v.length * 0.9)];
  }
  const bgF = await sharp(bg, { raw: { width: bw, height: bh, channels: 1 } }).resize(w, h, { kernel: "cubic" }).blur(B * 0.4).raw().toBuffer();
  const rgba = Buffer.alloc(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const t = Math.max(0, (1 - g[i] / Math.max(bgF[i], 1) - piso) / (techo - piso));
    rgba[i * 4] = TINTA[0]; rgba[i * 4 + 1] = TINTA[1]; rgba[i * 4 + 2] = TINTA[2]; rgba[i * 4 + 3] = Math.round(255 * Math.pow(Math.min(t, 1), gamma));
  }
  return { rgba, w, h };
}

for (const [id, c] of Object.entries(cfg)) {
  if (ids.length && !ids.includes(id)) continue;
  const art = await cargar(join(dirIn, `${id}.jpg`), c.crop, c.ecliptica !== undefined, c.ecliptica);
  const marcado = await enmarcar(art);
  let buf;
  if (PAPEL === "original") buf = await sharp(marcado.data, { raw: { width: marcado.w, height: marcado.h, channels: 3 } }).webp({ quality: CALIDAD, effort: 6 }).toBuffer();
  else { const e = await entintar(marcado); buf = await sharp(e.rgba, { raw: { width: e.w, height: e.h, channels: 4 } }).webp({ quality: CALIDAD, alphaQuality: 80, effort: 6 }).toBuffer(); }
  await sharp(buf).toFile(join(dirOut, `${id}.webp`));
  console.log(id, `${marcado.w}x${marcado.h}`, `${Math.round(buf.length / 1024)} kB`);
}
void FONDO;
