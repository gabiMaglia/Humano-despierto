// Compone los numerales romanos I a XII con las letras I, V y X de Luca Pacioli, «De divina proportione» (1509).
// Uso: node scripts/astro-figuras/numerales.mjs <dirLetras> <dirSalida> [gris]
// Cada letra viene con sus líneas de construcción (cuadrado, círculos, diagonales) y con el texto de la página:
// se queda solo con lo grueso (apertura morfológica por desenfoque y umbral) y con la textura del impreso (alfa
// por luminancia). Las tres letras se llevan a la misma altura de capital y se alinean en la línea de base.
import sharp from "sharp";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const [dirIn, dirOut, grisArg] = process.argv.slice(2);
if (!dirIn || !dirOut) throw new Error("uso: numerales.mjs <dirLetras> <dirSalida>");
mkdirSync(dirOut, { recursive: true });

const ALTO = 300; // altura de capital de salida, en px
// Gris de la tinta: la xilografía maciza es negra y pesa mucho más que los grabados de línea. 140 es el gris más claro
// que sigue dando 3:1 contra #F7F5F0 (el medido con Leo y Escorpio, ~155, daba 2,5:1); el promedio percibido de «VII»
// a tamaño de ficha queda en 187, dentro del rango de los signos (186 a 209).
const GRIS = Number(grisArg ?? 140);
const TINTA = [GRIS + 2, GRIS, GRIS - 6];
// Fracción de la lámina que ocupa el cuadro de la letra; debajo está el texto explicativo.
const CORTE = { I: 0.8, V: 0.72, X: 0.76 };

async function letra(nombre) {
  const img = sharp(join(dirIn, `${nombre}.jpg`));
  const { width: W, height: H0 } = await img.metadata();
  const H = Math.round(H0 * CORTE[nombre]);
  const g = await img.clone().extract({ left: 0, top: 0, width: W, height: H }).greyscale().raw().toBuffer();

  // Papel local: percentil alto por bloques, suavizado.
  const B = 400, bw = Math.ceil(W / B), bh = Math.ceil(H / B), bg = new Uint8Array(bw * bh);
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
    const v = [];
    for (let y = by * B; y < Math.min(H, (by + 1) * B); y += 7) for (let x = bx * B; x < Math.min(W, (bx + 1) * B); x += 7) v.push(g[y * W + x]);
    v.sort((p, q) => p - q);
    bg[by * bw + bx] = v[Math.floor(v.length * 0.9)];
  }
  const bgF = await sharp(bg, { raw: { width: bw, height: bh, channels: 1 } }).resize(W, H, { kernel: "cubic" }).blur(60).raw().toBuffer();
  const alfa = Buffer.alloc(W * H);
  for (let i = 0; i < alfa.length; i++) {
    const t = Math.max(0, (1 - g[i] / Math.max(bgF[i], 1) - 0.08) / 0.52);
    alfa[i] = Math.round(255 * Math.min(1, Math.pow(Math.min(t, 1), 0.8)));
  }

  // Lo grueso: desenfoque + umbral quita las líneas finas; un segundo desenfoque + umbral bajo recupera el borde.
  const sigma = W / 130;
  const base = await sharp(alfa, { raw: { width: W, height: H, channels: 1 } }).threshold(128).toColourspace("b-w").raw().toBuffer();
  // Un paso por llamada: sharp no respeta el orden en que se encadenan desenfoque y umbral.
  const paso = (buf, f) => f(sharp(buf, { raw: { width: W, height: H, channels: 1 } })).toColourspace("b-w").raw().toBuffer();
  const borroso = await paso(base, (im) => im.blur(sigma));
  const firme = await paso(borroso, (im) => im.threshold(170));
  const grueso = await paso(firme, (im) => im.blur(sigma * 0.8));
  const out = Buffer.alloc(W * H * 4);
  let x0 = W, x1 = 0, y0 = H, y1 = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, a = Math.round(alfa[i] * Math.min(1, grueso[i] / 60));
    out[i * 4] = TINTA[0]; out[i * 4 + 1] = TINTA[1]; out[i * 4 + 2] = TINTA[2]; out[i * 4 + 3] = a;
    if (a > 60) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  const buf = await sharp(out, { raw: { width: W, height: H, channels: 4 } })
    .extract({ left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 })
    .resize({ height: ALTO, kernel: "lanczos3" })
    .png()
    .toBuffer({ resolveWithObject: true });
  return { buf: buf.data, w: buf.info.width };
}

const L = { I: await letra("I"), V: await letra("V"), X: await letra("X") };
const ROMANOS = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
const GAP = Math.round(ALTO * 0.07);
for (const [i, r] of ROMANOS.entries()) {
  const chars = [...r];
  const ancho = chars.reduce((a, c) => a + L[c].w, 0) + GAP * (chars.length - 1);
  let x = 0;
  const piezas = chars.map((c) => { const p = { input: L[c].buf, left: x, top: 0 }; x += L[c].w + GAP; return p; });
  await sharp({ create: { width: ancho, height: ALTO, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite(piezas)
    .webp({ quality: 70, alphaQuality: 80, effort: 6 })
    .toFile(join(dirOut, `${i + 1}.webp`));
  console.log(r, ancho + "x" + ALTO);
}
