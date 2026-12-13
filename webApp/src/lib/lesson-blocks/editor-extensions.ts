import { Extension, type AnyExtension } from "@tiptap/core";
import Blockquote from "@tiptap/extension-blockquote";
import { ListItem } from "@tiptap/extension-list";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import StarterKit from "@tiptap/starter-kit";
import { pasteTransaction } from "./editor-paste";
import { headingsToTitle, sanitizePastedHtml } from "./paste";

// Solo lo que el intérprete de la alumna dibuja (diseño §9): párrafo, título de un nivel, negrita,
// cursiva, listas, cita y salto de línea. Lo demás de StarterKit se apaga; sin link ni código, que
// la base rechaza o no existen.
const LessonListItem = ListItem.extend({ content: "paragraph" });
const LessonBlockquote = Blockquote.extend({ content: "paragraph+" });

// El salto de línea solo existe en párrafos y citas (el intérprete lo tiene ahí) y nunca doble.
const LessonKeys = Extension.create({
  name: "lessonKeys",
  priority: 200,
  addKeyboardShortcuts() {
    const softBreak = () => {
      const { $from } = this.editor.state.selection;
      const allowed = $from.parent.type.name === "paragraph" && $from.node(Math.max($from.depth - 1, 0)).type.name !== "listItem";
      if (!allowed) return true;
      const before = $from.nodeBefore;
      if (!before || before.type.name === "hardBreak") return true;
      return this.editor.commands.setHardBreak();
    };
    return { "Shift-Enter": softBreak, "Mod-Enter": softBreak };
  },
});

// La alumna no ve párrafos vacíos: el que no tiene el cursor se quita, así el editor muestra lo mismo.
const PruneEmptyParagraphs = Extension.create({
  name: "pruneEmptyParagraphs",
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey("pruneEmptyParagraphs"),
        appendTransaction(transactions, _old, state) {
          if (!transactions.some((t) => t.docChanged || t.selectionSet)) return null;
          const { doc, selection } = state;
          if (doc.childCount < 2) return null;
          const empty: [number, number][] = [];
          doc.forEach((node, offset) => {
            const end = offset + node.nodeSize;
            const hasCursor = selection.from >= offset && selection.to <= end;
            if (node.type.name === "paragraph" && node.content.size === 0 && !hasCursor) empty.push([offset, end]);
          });
          if (empty.length === 0) return null;
          if (empty.length === doc.childCount) empty.pop();
          const tr = state.tr;
          for (const [from, to] of empty.reverse()) tr.delete(from, to);
          return tr;
        },
      }),
    ];
  },
});

// Pegar texto con marcas lo deja formateado; lo ajeno al subconjunto queda como texto, igual que lo ve la alumna.
const LessonPaste = Extension.create({
  name: "lessonPaste",
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey("lessonPaste"),
        props: {
          transformPastedHTML: (html) => headingsToTitle(sanitizePastedHtml(html)),
          handlePaste(view, event) {
            const data = event.clipboardData;
            if (!data) return false;
            const tr = pasteTransaction(view.state, data.getData("text/plain"), data.getData("text/html"));
            if (!tr) return false;
            view.dispatch(tr);
            return true;
          },
        },
      }),
    ];
  },
});

export function lessonTextExtensions(): AnyExtension[] {
  return [
    StarterKit.configure({
      heading: { levels: [2] },
      listItem: false,
      blockquote: false,
      link: false,
      underline: false,
      strike: false,
      code: false,
      codeBlock: false,
      horizontalRule: false,
      trailingNode: false,
      listKeymap: false,
    }),
    LessonListItem,
    LessonBlockquote,
    LessonKeys,
    PruneEmptyParagraphs,
    LessonPaste,
  ];
}
