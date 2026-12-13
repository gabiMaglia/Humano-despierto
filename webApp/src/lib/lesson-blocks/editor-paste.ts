import { Fragment, Slice } from "@tiptap/pm/model";
import type { EditorState, Transaction } from "@tiptap/pm/state";
import { markupToDoc } from "./editor-doc";
import { interpretPasteAsMarkup } from "./paste";

/**
 * Pegar texto con marcas (o plano) en el editor: se interpreta con el intérprete de la alumna y se
 * reemplaza la selección con nodos ya armados, así lo pegado no hereda las marcas de lo reemplazado
 * ni deja asteriscos. Sin DOM: se prueba con un `EditorState`. `null` = que lo resuelva el editor.
 */
export function pasteTransaction(state: EditorState, plain: string, html: string): Transaction | null {
  if (!interpretPasteAsMarkup(plain, html)) return null;
  const { schema, selection } = state;
  const blocks = markupToDoc(plain).content ?? [];
  const first = blocks[0];
  const { $from } = selection;
  // Con la selección total `$from` está en la raíz: no hay padre de párrafo ni ítem.
  const inItem = $from.depth >= 2 && $from.node($from.depth - 1).type.name === "listItem";
  const flat = $from.parent.type.name === "heading" || inItem;
  const inline = blocks.length === 1 && first.type === "paragraph";
  const nodes = inline
    ? (first.content ?? []).map((n) => (flat && n.type === "hardBreak" ? { type: "text", text: " " } : n))
    : blocks;
  const fragment = Fragment.fromArray(nodes.map((n) => schema.nodeFromJSON(n)));
  return state.tr.replaceSelection(new Slice(fragment, 0, 0)).scrollIntoView();
}
