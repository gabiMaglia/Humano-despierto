// Baja las láminas de una serie desde Wikimedia Commons a un directorio de trabajo.
// Uso: node scripts/astro-figuras/descargar.mjs <signos|planetas|puntos|dioses|numerales|marcos> <dirSalida> [id...]
// signos y puntos (Centaurus, Draco): Hevelius 1690 (dominio público). planetas: Beham 1539, Rijksmuseum (CC0). dioses (Neptuno, Plutón): Caraglio según Rosso, 1526, Metropolitan Museum (CC0). numerales: letras I, V, X de Pacioli, De divina proportione, 1509. marcos: el marco de Lucas Cranach el Viejo y taller (Met, CC0) que enmarca todas las figuras.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const [serie, out, ...solo] = process.argv.slice(2);
if (!["signos", "planetas", "puntos", "dioses", "numerales", "marcos"].includes(serie) || !out) throw new Error("uso: descargar.mjs <signos|planetas|puntos|dioses|numerales|marcos> <dirSalida>");
mkdirSync(out, { recursive: true });
const fuentes = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), `fuentes-${serie}.json`), "utf8"));
const UA = "image-research-script/1.0";
const ANCHO = 3000;
const meta = [];

for (const [signo, titulo] of Object.entries(fuentes)) {
  if (solo.length && !solo.includes(signo)) continue;
  const api = new URL("https://commons.wikimedia.org/w/api.php");
  api.search = new URLSearchParams({
    action: "query", titles: `File:${titulo}`, prop: "imageinfo", iiprop: "url|extmetadata|size",
    iiurlwidth: String(ANCHO), format: "json",
  });
  let j;
  for (let intento = 0; intento < 6 && !j; intento++) {
    const r = await fetch(api, { headers: { "User-Agent": UA } });
    j = await r.json().catch(() => null);
    if (!j) await new Promise((res) => setTimeout(res, 30000 * (intento + 1)));
  }
  if (!j) throw new Error(`${signo}: la API de Commons no responde`);
  const ii = Object.values(j.query.pages)[0].imageinfo?.[0];
  if (!ii) throw new Error(`sin imageinfo: ${signo}`);
  const m = ii.extmetadata ?? {};
  meta.push({ signo, titulo, pagina: ii.descriptionurl, licencia: m.LicenseShortName?.value, autor: m.Artist?.value?.replace(/<[^>]+>/g, ""), fecha: m.DateTimeOriginal?.value?.replace(/<[^>]+>/g, ""), ancho: ii.width, alto: ii.height });
  const dest = join(out, `${signo}.jpg`);
  if (!existsSync(dest)) {
    let r;
    for (let intento = 0; intento < 6; intento++) {
      r = await fetch(ii.thumburl, { headers: { "User-Agent": UA } });
      if (r.status !== 429) break;
      await new Promise((res) => setTimeout(res, 20000 * (intento + 1)));
    }
    if (!r.ok) throw new Error(`${signo}: HTTP ${r.status}`);
    writeFileSync(dest, Buffer.from(await r.arrayBuffer()));
  }
  console.log(signo, ii.width + "x" + ii.height, m.LicenseShortName?.value);
  await new Promise((res) => setTimeout(res, 6000));
}
writeFileSync(join(out, "meta.json"), JSON.stringify(meta, null, 1));
