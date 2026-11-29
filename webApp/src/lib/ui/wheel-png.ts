/** Nombre fijo: la persona no debe cargar su nombre ni su fecha en un archivo que va a compartir. */
export const NOMBRE_ARCHIVO_RUEDA = "carta-natal.png";

const MAX_LADO = 2400;
const ESTILOS = [
  "fill", "stroke", "stroke-width", "stroke-dasharray", "stroke-linecap", "stroke-linejoin",
  "font-family", "font-size", "font-weight", "color", "opacity",
] as const;

export function tamanioPng(lado: number, escala: number): number {
  return Math.min(Math.round(lado * escala), MAX_LADO);
}

/** El SVG suelto no ve la hoja de estilos de la página: cada elemento recibe sus estilos ya resueltos. */
function conEstilosPropios(svg: SVGSVGElement): SVGSVGElement {
  const copia = svg.cloneNode(true) as SVGSVGElement;
  const origen = [svg, ...svg.querySelectorAll("*")];
  const destino = [copia, ...copia.querySelectorAll("*")];
  origen.forEach((el, i) => {
    const cs = getComputedStyle(el);
    const d = destino[i] as SVGElement;
    d.removeAttribute("class");
    for (const p of ESTILOS) d.style.setProperty(p, cs.getPropertyValue(p));
  });
  return copia;
}

function cargar(src: string): Promise<HTMLImageElement> {
  return new Promise((ok, mal) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => mal(new Error("no se pudo leer la rueda"));
    img.src = src;
  });
}

/** Rueda a PNG en el navegador: nada sale de la página. El fondo es el papel de la propia rueda. */
export async function ruedaAPng(svg: SVGSVGElement, escala = 2): Promise<Blob> {
  const { width: ancho, height: alto } = svg.viewBox.baseVal;
  const copia = conEstilosPropios(svg);
  const papel = getComputedStyle(svg.querySelector("circle")!).fill;
  const fondo = document.createElementNS("http://www.w3.org/2000/svg", "rect");
  fondo.setAttribute("width", String(ancho));
  fondo.setAttribute("height", String(alto));
  fondo.setAttribute("fill", papel);
  copia.insertBefore(fondo, copia.firstChild);
  const px = tamanioPng(ancho, escala);
  copia.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  copia.setAttribute("width", String(px));
  copia.setAttribute("height", String(px));
  const xml = new XMLSerializer().serializeToString(copia);
  const img = await cargar(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`);
  const canvas = document.createElement("canvas");
  canvas.width = px;
  canvas.height = px;
  canvas.getContext("2d")!.drawImage(img, 0, 0, px, px);
  return new Promise((ok, mal) => canvas.toBlob((b) => (b ? ok(b) : mal(new Error("sin imagen"))), "image/png"));
}

export function bajarArchivo(blob: Blob, nombre: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
