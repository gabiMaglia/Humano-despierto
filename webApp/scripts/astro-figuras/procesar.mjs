// Convierte las láminas de Hevelius en tinta sobre transparente (WebP con alfa).
// Uso: node scripts/astro-figuras/procesar.mjs <signos|planetas|puntos|dioses|numerales> <dirLaminas> <dirSalida> [id...]
// Los polígonos (poligonos-<serie>.json) están en píxeles de una vista de `ventana` (fracciones de la lámina)
// reescalada a 1200 px de ancho; `huecos` son rectángulos [x0,y0,x1,y1] o polígonos [[x,y],...] en la misma vista (rótulos, huecos entre brazo y cuerpo).
import sharp from "sharp";
import { readFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const [serie, dirIn, dirOut, ...solo] = process.argv.slice(2);
if (!["signos", "planetas", "puntos", "dioses", "numerales"].includes(serie) || !dirIn || !dirOut) throw new Error("uso: procesar.mjs <signos|planetas|puntos|dioses|numerales> <dirLaminas> <dirSalida> [id...]");
mkdirSync(dirOut, { recursive: true });
const here = dirname(fileURLToPath(import.meta.url));
const cfg = JSON.parse(readFileSync(join(here, `poligonos-${serie}.json`), "utf8"));
const VISTA = 1200;

// Franja de la eclíptica: la fila con más tinta de toda la lámina, su grosor, y la inclinación (la lámina
// puede estar levemente torcida) ajustada con la mediana de las pendientes entre tramos.
function franja(gray, W, H, extra, guia) {
  const cuenta = (y, x0, x1) => { let n = 0; for (let x = x0; x < x1; x += 2) if (gray[y * W + x] < 110) n++; return n; };
  let mejor = 0, centro = Math.round(H / 2);
  for (let y = Math.round(H * (guia - 0.05)); y < H * (guia + 0.05); y++) { const n = cuenta(y, 0, W); if (n > mejor) { mejor = n; centro = y; } }
  let arriba = 0, abajo = 0;
  while (cuenta(centro - arriba - 1, 0, W) > mejor * 0.5) arriba++;
  while (cuenta(centro + abajo + 1, 0, W) > mejor * 0.5) abajo++;
  const TRAMO = 160, pts = [];
  const rango = Math.round(H * 0.015);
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
  return (x) => { const y = m * x + c0; return [y - arriba - 4, y + abajo + 4 + extra]; };
}

// Líneas finas de latitud/longitud y pliegue que cruzan la figura: segmentos [x0,y0,x1,y1] en la vista,
// listados a mano en poligonos.json. Cada píxel del trazo toma el promedio de sus dos vecinos laterales.
function borrarSegmento(g, W, H, seg, ancho, R) {
  let [ax, ay, bx, by] = seg;
  {
    const dx0 = bx - ax, dy0 = by - ay, l0 = Math.hypot(dx0, dy0), nx0 = -dy0 / l0, ny0 = dx0 / l0;
    const px = (x, y) => g[Math.min(H - 1, Math.max(0, Math.round(y))) * W + Math.min(W - 1, Math.max(0, Math.round(x)))];
    let mejor = -1, oa = 0, ob = 0;
    const BUSCA = Math.round(W * 0.02);
    for (let da = -BUSCA; da <= BUSCA; da += 2) for (let db = -BUSCA; db <= BUSCA; db += 2) {
      let sum = 0;
      for (let i = 0; i < 120; i++) {
        const t = i / 119, o = da + (db - da) * t, x = ax + dx0 * t + nx0 * o, y = ay + dy0 * t + ny0 * o;
        sum += Math.max(0, Math.min(px(x + nx0 * R, y + ny0 * R), px(x - nx0 * R, y - ny0 * R)) - px(x, y));
      }
      if (sum > mejor) { mejor = sum; oa = da; ob = db; }
    }
    ax += nx0 * oa; ay += ny0 * oa; bx += nx0 * ob; by += ny0 * ob;
  }
  const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy), nx = -dy / len, ny = dx / len;
  const src = Uint8Array.from(g);
  const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - ancho - R)), x1 = Math.min(W - 1, Math.ceil(Math.max(ax, bx) + ancho + R));
  const y0 = Math.max(0, Math.floor(Math.min(ay, by) - ancho - R)), y1 = Math.min(H - 1, Math.ceil(Math.max(ay, by) + ancho + R));
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const t = ((x - ax) * dx + (y - ay) * dy) / (len * len);
    if (t < 0 || t > 1) continue;
    const d = (x - ax) * nx + (y - ay) * ny;
    if (Math.abs(d) > ancho) continue;
    const p = (ox, oy) => src[Math.min(H - 1, Math.max(0, Math.round(oy))) * W + Math.min(W - 1, Math.max(0, Math.round(ox)))];
    g[y * W + x] = Math.max(src[y * W + x], Math.round((p(x + nx * R, y + ny * R) + p(x - nx * R, y - ny * R)) / 2));
  }
}

for (const [signo, c] of Object.entries(cfg)) {
  if (solo.length && !solo.includes(signo)) continue;
  const img = sharp(join(dirIn, `${signo}.jpg`));
  const { width: W, height: H } = await img.metadata();
  const full = await img.clone().greyscale().raw().toBuffer();
  const band = c.quitarFranja === false ? () => [0, -1] : franja(full, W, H, Math.round(H * (c.digitos ?? 0)), c.ecliptica ?? 0.5);

  const [wx0, wy0, wx1, wy1] = c.ventana;
  const left = Math.round(W * wx0), top = Math.round(H * wy0);
  const cw = Math.round(W * (wx1 - wx0)), ch = Math.round(H * (wy1 - wy0));
  const [vx0, vy0, vx1] = c.vista ?? c.ventana;
  const k = ((vx1 - vx0) * W) / (c.vistaAncho ?? VISTA), ox = vx0 * W - left, oy = vy0 * H - top;
  const g = new Uint8Array(cw * ch);
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) g[y * cw + x] = full[(top + y) * W + left + x];

  for (const seg of c.lineas ?? []) borrarSegmento(g, cw, ch, seg.map((v, i) => (i % 2 ? oy : ox) + v * k), 5, 9);

  if (c.quitarFranja !== false) {
    const src = Uint8Array.from(g);
    for (let x = 0; x < cw; x++) {
      const [fa, fb] = band(left + x);
      const a = Math.round(fa - top), b = Math.round(fb - top), alto = b - a + 1;
      for (let y = Math.max(a, 0); y <= Math.min(b, ch - 1); y++) {
        const t = (y - a + 0.5) / alto;
        const up = Math.min(Math.max(y - alto, 0), ch - 1), dn = Math.min(Math.max(y + alto, 0), ch - 1);
        g[y * cw + x] = Math.round(src[up * cw + x] * (1 - t) + src[dn * cw + x] * t);
      }
    }
  }

  // Papel local: máximo por bloques, suavizado, para absorber la sombra del pliegue.
  const B = 28, bw = Math.ceil(cw / B), bh = Math.ceil(ch / B);
  const bg = new Float32Array(bw * bh);
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
    const vals = [];
    for (let y = by * B; y < Math.min(ch, (by + 1) * B); y += 2) for (let x = bx * B; x < Math.min(cw, (bx + 1) * B); x += 2) vals.push(g[y * cw + x]);
    vals.sort((p, q) => p - q);
    bg[by * bw + bx] = vals[Math.floor(vals.length * 0.9)];
  }
  const bgF = await sharp(Buffer.from(Uint8Array.from(bg)), { raw: { width: bw, height: bh, channels: 1 } })
    .resize(cw, ch, { kernel: "cubic" }).blur(6).raw().toBuffer();

  const alpha = Buffer.alloc(cw * ch);
  const piso = c.piso ?? 0.12, gamma = c.gamma ?? 1.15, techo = c.tinta ?? 0.78;
  for (let i = 0; i < alpha.length; i++) {
    const p = Math.max(bgF[i], 1);
    let t = 1 - g[i] / p;
    t = Math.max(0, (t - piso) / (techo - piso));
    alpha[i] = Math.round(255 * Math.min(1, Math.pow(Math.min(t, 1), gamma)));
  }

  // Máscara por polígono, con el borde suavizado; `radial` funde una pieza en círculo (el sol de Beham, que en la lámina llega hasta el marco); `mover` desplaza una pieza (solo Piscis: los dos peces
  // quedan juntos en vez de a media lámina de distancia).
  const hueco = (h) => Array.isArray(h[0])
    ? `<polygon points="${h.map(([x, y]) => `${ox + x * k},${oy + y * k}`).join(" ")}" fill="black"/>`
    : `<rect x="${ox + h[0] * k}" y="${oy + h[1] * k}" width="${(h[2] - h[0]) * k}" height="${(h[3] - h[1]) * k}" fill="black"/>`;
  const huecos = (c.huecos ?? []).map(hueco).join("");
  const piezas = c.poligonos ?? [c.poligono];
  const base = Uint8Array.from(alpha);
  alpha.fill(0);
  for (const [n, pl] of piezas.entries()) {
    const pts = `<polygon points="${pl.map(([x, y]) => `${ox + x * k},${oy + y * k}`).join(" ")}" fill="white"/>`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${cw}" height="${ch}"><rect width="100%" height="100%" fill="black"/>${pts}${huecos}</svg>`;
    const mask = await sharp(Buffer.from(svg)).greyscale().blur(c.borde ?? 5).linear(2, 0).raw().toBuffer();
    const rad = (c.radial ?? []).find((r) => r.pieza === n);
    const [dx, dy] = (c.mover?.[n] ?? [0, 0]).map((v) => Math.round(v * k));
    for (let y = 0; y < ch; y++) {
      const ty = y + dy;
      if (ty < 0 || ty >= ch) continue;
      for (let x = 0; x < cw; x++) {
        const tx = x + dx;
        if (tx < 0 || tx >= cw) continue;
        let v = Math.round((base[y * cw + x] * mask[y * cw + x]) / 255);
        if (rad) {
          const r = Math.hypot(x - (ox + rad.cx * k), y - (oy + rad.cy * k)) / k;
          const t = Math.min(1, Math.max(0, (rad.r1 - r) / (rad.r1 - rad.r0)));
          v = Math.round(v * t * t * (3 - 2 * t));
        }
        if (v > alpha[ty * cw + tx]) alpha[ty * cw + tx] = v;
      }
    }
  }
  if (c.desvaneceArriba) {
    const [f0, f1] = c.desvaneceArriba.map((v) => oy + v * k);
    for (let y = 0; y < ch; y++) {
      const t = Math.min(1, Math.max(0, (y - f0) / (f1 - f0)));
      for (let x = 0; x < cw; x++) alpha[y * cw + x] = Math.round(alpha[y * cw + x] * t * t * (3 - 2 * t));
    }
  }
  if (c.desvaneceAbajo) {
    const [f0, f1] = c.desvaneceAbajo.map((v) => oy + v * k);
    for (let y = 0; y < ch; y++) {
      const t = Math.min(1, Math.max(0, (f1 - y) / (f1 - f0)));
      for (let x = 0; x < cw; x++) alpha[y * cw + x] = Math.round(alpha[y * cw + x] * t * t * (3 - 2 * t));
    }
  }
  if (c.desvanece) {
    const [f0, f1] = c.desvanece.map((v) => ox + v * k);
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
      const t = Math.min(1, Math.max(0, (x - f0) / (f1 - f0)));
      alpha[y * cw + x] = Math.round(alpha[y * cw + x] * t * t * (3 - 2 * t));
    }
  }

  const rgba = Buffer.alloc(cw * ch * 4);
  for (let i = 0; i < alpha.length; i++) { rgba[i * 4] = 28; rgba[i * 4 + 1] = 24; rgba[i * 4 + 2] = 18; rgba[i * 4 + 3] = alpha[i]; }
  await sharp(rgba, { raw: { width: cw, height: ch, channels: 4 } })
    .trim({ background: { r: 28, g: 24, b: 18, alpha: 0 }, threshold: 8 })
    .resize(c.lado ?? 800, c.lado ?? 800, { fit: "inside", kernel: "lanczos3" })
    .webp({ quality: c.calidad ?? 60, alphaQuality: c.alfa ?? 70, effort: 6 })
    .toFile(join(dirOut, `${signo}.webp`));
  console.log(signo, "ok");
}
