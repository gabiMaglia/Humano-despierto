// Pegado en el editor de texto (T-124): decide si lo copiado es texto con marcas o formato de otra aplicación.

const SEMANTIC = /<(h[1-6]|ul|ol|li|strong|b|em|i|blockquote)[\s/>]|font-(weight|style)\s*:/i;

/**
 * Texto plano con marcas (un `.md`, un chat) o HTML sin formato propio (un editor de código copia
 * `<div><span>`): se interpreta con el mismo intérprete de la alumna. Si el HTML trae formato
 * (Word, una página), lo resuelve el esquema del editor, que descarta lo que no está permitido.
 */
export function interpretPasteAsMarkup(plain: string, html: string): boolean {
  if (!plain) return false;
  return !html || !SEMANTIC.test(html);
}

export function headingsToTitle(html: string): string {
  return html.replace(/<(\/?)h[1-6](?=[\s>/])/gi, "<$1h2");
}

// Se descartan con todo su contenido.
const DROP_WITH_CONTENT = /<(script|style|iframe|object|embed|svg|math|noscript|template|head|title|xml)\b(?:"[^"]*"|'[^']*'|[^'">])*>[\s\S]*?<\/\1\s*>/gi;
const TOKEN = /<!--[\s\S]*?-->|<![^>]*>|<\/?([a-zA-Z][^\s/>]*)((?:"[^"]*"|'[^']*'|[^'">])*)>/g;
const KEEP = new Set(["h1", "h2", "h3", "h4", "h5", "h6", "p", "div", "span", "br", "b", "strong", "i", "em", "ul", "ol", "li", "blockquote"]);

// Del `style` solo sobreviven negrita y cursiva (el esquema las lee de ahí: Word y Google Docs las usan).
function keptStyle(attrs: string): string {
  const m = /\bstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(attrs);
  if (!m) return "";
  const decls = (m[1] ?? m[2] ?? "")
    .split(";")
    .map((d) => d.trim())
    .filter((d) => /^font-(weight|style)\s*:\s*[\w\s.%-]+$/i.test(d));
  return decls.length ? ` style="${decls.join("; ")}"` : "";
}

/**
 * Limpia el HTML pegado ANTES de que el navegador lo convierta en nodos: ProseMirror lo parsea en un
 * documento aparte y Chrome intenta correr `onerror` de un `<img>` o `onload` de un `<svg>` aun ahí
 * (la CSP lo frena, pero no se depende de ella). Lista de permitidos: solo etiquetas de texto, sin
 * atributos salvo la negrita o cursiva de `style`; lo demás se descarta y queda su texto.
 */
export function sanitizePastedHtml(html: string): string {
  const text = (s: string) => s.replace(/</g, "&lt;");
  const src = html.replace(DROP_WITH_CONTENT, "");
  let out = "";
  let last = 0;
  for (const m of src.matchAll(TOKEN)) {
    out += text(src.slice(last, m.index));
    last = m.index + m[0].length;
    const name = m[1]?.toLowerCase();
    if (!name) continue;
    const closing = m[0].startsWith("</");
    if (name === "tr") out += closing ? "</p>" : "<p>";
    else if (name === "td" || name === "th") out += closing ? "</span> " : "<span>";
    else if (KEEP.has(name)) out += closing ? `</${name}>` : `<${name}${keptStyle(m[2])}>`;
  }
  return out + text(src.slice(last));
}
