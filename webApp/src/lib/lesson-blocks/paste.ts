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
