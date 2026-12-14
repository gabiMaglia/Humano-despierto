"use client";

import { useEditorState, type Editor } from "@tiptap/react";
import Button from "@/components/atoms/Button";

interface Item {
  key: string;
  label: string;
  look?: string;
  active: (e: Editor) => boolean;
  run: (e: Editor) => void;
}

// Los mismos seis formatos que entiende la alumna (diseño §9); cada uno con su atajo estándar del editor.
const ITEMS: Item[] = [
  { key: "heading", label: "Título", active: (e) => e.isActive("heading"), run: (e) => e.chain().focus().toggleHeading({ level: 2 }).run() },
  { key: "bold", label: "Negrita", look: "font-bold", active: (e) => e.isActive("bold"), run: (e) => e.chain().focus().toggleBold().run() },
  { key: "italic", label: "Cursiva", look: "italic", active: (e) => e.isActive("italic"), run: (e) => e.chain().focus().toggleItalic().run() },
  { key: "bullet", label: "Lista", active: (e) => e.isActive("bulletList"), run: (e) => e.chain().focus().toggleBulletList().run() },
  { key: "ordered", label: "Lista numerada", active: (e) => e.isActive("orderedList"), run: (e) => e.chain().focus().toggleOrderedList().run() },
  { key: "quote", label: "Cita", active: (e) => e.isActive("blockquote"), run: (e) => e.chain().focus().toggleBlockquote().run() },
];

export default function RichTextToolbar({ editor }: { editor: Editor }) {
  const pressed = useEditorState({
    editor,
    selector: ({ editor: e }) => ITEMS.map((item) => item.active(e)),
  });
  return (
    <div role="toolbar" aria-label="Formato del texto" className="flex flex-wrap gap-1">
      {ITEMS.map((item, i) => (
        <Button
          key={item.key}
          variant="ghost"
          size="sm"
          aria-pressed={pressed[i]}
          // El botón no le saca el foco al texto: así la selección sigue donde estaba.
          onMouseDown={(ev) => ev.preventDefault()}
          onClick={() => item.run(editor)}
        >
          <span className={item.look}>{item.label}</span>
        </Button>
      ))}
    </div>
  );
}
