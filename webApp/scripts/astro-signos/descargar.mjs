// Baja las 12 láminas de Hevelius desde Wikimedia Commons (dominio público) a un directorio de trabajo.
// Uso: node scripts/astro-signos/descargar.mjs <dirSalida>
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const out = process.argv[2];
if (!out) throw new Error("falta el directorio de salida");
mkdirSync(out, { recursive: true });
const fuentes = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "fuentes.json"), "utf8"));
const UA = "image-research-script/1.0";
const ANCHO = 2600;
const meta = [];

for (const [signo, titulo] of Object.entries(fuentes)) {
  const api = new URL("https://commons.wikimedia.org/w/api.php");
  api.search = new URLSearchParams({
    action: "query", titles: `File:${titulo}`, prop: "imageinfo", iiprop: "url|extmetadata|size",
    iiurlwidth: String(ANCHO), format: "json",
  });
  const j = await (await fetch(api, { headers: { "User-Agent": UA } })).json();
  const ii = Object.values(j.query.pages)[0].imageinfo?.[0];
  if (!ii) throw new Error(`sin imageinfo: ${signo}`);
  const m = ii.extmetadata ?? {};
  meta.push({ signo, titulo, pagina: ii.descriptionurl, licencia: m.LicenseShortName?.value, ancho: ii.width, alto: ii.height });
  const dest = join(out, `${signo}.jpg`);
  if (!existsSync(dest)) {
    const r = await fetch(ii.thumburl, { headers: { "User-Agent": UA } });
    if (!r.ok) throw new Error(`${signo}: HTTP ${r.status}`);
    writeFileSync(dest, Buffer.from(await r.arrayBuffer()));
  }
  console.log(signo, ii.width + "x" + ii.height, m.LicenseShortName?.value);
  await new Promise((res) => setTimeout(res, 1500));
}
writeFileSync(join(out, "meta.json"), JSON.stringify(meta, null, 1));
