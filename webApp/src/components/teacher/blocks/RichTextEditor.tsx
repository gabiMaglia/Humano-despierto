"use client";

import { EditorContent, useEditor } from "@tiptap/react";
import { useState } from "react";
import { docToMarkup, markupToDoc } from "@/lib/lesson-blocks/editor-doc";
import { lessonTextExtensions } from "@/lib/lesson-blocks/editor-extensions";
import RichTextToolbar from "./RichTextToolbar";

// Mismo aspecto que `LessonText` (la vista de la alumna): título, listas y cita con las mismas clases.
// Las reglas de ProseMirror que Tiptap inyectaría (`injectCSS`) van por clases de los tokens: no se inyecta ningún <style> ni hay estilos en línea.
const CONTENT_CLASS = [
  "relative",
  "min-h-40 rounded-md border border-suave bg-papel px-3 py-2 text-tinta leading-relaxed",
  "whitespace-break-spaces [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-bosque",
  "space-y-4",
  "[&_h2]:text-lg [&_h2]:font-semibold [&_h2]:text-bosque",
  "[&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-6",
  "[&_ol]:list-decimal [&_ol]:space-y-1 [&_ol]:pl-6",
  "[&_blockquote]:space-y-2 [&_blockquote]:border-l-4 [&_blockquote]:border-salvia [&_blockquote]:pl-4 [&_blockquote]:italic",
].join(" ");

interface Props {
  initialBody: string;
  labelId: string;
  invalid: boolean;
  onChange: (markup: string) => void;
}

export default function RichTextEditor({ initialBody, labelId, invalid, onChange }: Props) {
  // El documento inicial se arma una sola vez: el editor es dueño del texto mientras está abierto.
  const [initialDoc] = useState(() => markupToDoc(initialBody));
  const editor = useEditor({
    immediatelyRender: false,
    injectCSS: false,
    extensions: lessonTextExtensions(),
    content: initialDoc,
    editorProps: {
      attributes: {
        class: CONTENT_CLASS,
        role: "textbox",
        "aria-multiline": "true",
        "aria-labelledby": labelId,
        ...(invalid && { "aria-invalid": "true" }),
      },
    },
    onUpdate: ({ editor: e }) => onChange(docToMarkup(e.getJSON())),
  });

  return (
    <div className="space-y-2">
      {editor && <RichTextToolbar editor={editor} />}
      <EditorContent editor={editor} />
    </div>
  );
}
