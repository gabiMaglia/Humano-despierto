"use client";

import { useActionState, useRef, useState } from "react";
import { updateBlockAction } from "@/app/(app)/panel/docente/cursos/[courseId]/lecciones/[lessonId]/block-actions";
import Button from "@/components/atoms/Button";
import StatusMessage from "@/components/panel/StatusMessage";
import { insertMark, type Mark } from "@/lib/lesson-blocks/insert-mark";
import { LessonText } from "@/lib/lesson-blocks/render";
import { BLOCK_BODY_MAX } from "@/lib/validation/lesson-blocks";
import { TEACHER_ACTION_INITIAL_STATE } from "@/lib/teacher/action-state";

const MARKS: { mark: Mark; label: string; glyph: string }[] = [
  { mark: "heading", label: "Título", glyph: "T" },
  { mark: "bold", label: "Negrita", glyph: "N" },
  { mark: "italic", label: "Cursiva", glyph: "C" },
  { mark: "list", label: "Lista", glyph: "•" },
  { mark: "ordered", label: "Lista numerada", glyph: "1." },
  { mark: "quote", label: "Cita", glyph: "“" },
];

interface Props {
  courseId: string;
  blockId: string;
  body: string;
  index: number;
}

export default function TextBlockEditor({ courseId, blockId, body, index }: Props) {
  const [state, formAction, isPending] = useActionState(updateBlockAction, TEACHER_ACTION_INITIAL_STATE);
  const [value, setValue] = useState(body);
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const areaId = `bloque-texto-${blockId}`;

  function apply(mark: Mark) {
    const area = areaRef.current;
    if (!area) return;
    const next = insertMark(value, area.selectionStart, area.selectionEnd, mark);
    if (next.value.length > BLOCK_BODY_MAX) return;
    setValue(next.value);
    // El valor nuevo llega al DOM en el próximo render; recién ahí se puede ubicar la selección.
    requestAnimationFrame(() => {
      area.focus();
      area.setSelectionRange(next.selStart, next.selEnd);
    });
  }

  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="courseId" value={courseId} />
      <input type="hidden" name="blockId" value={blockId} />
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-2">
          <label htmlFor={areaId} className="block text-sm font-semibold text-tinta">
            Texto del bloque {index}
          </label>
          <div role="toolbar" aria-label="Formato" aria-controls={areaId} className="flex flex-wrap gap-1">
            {MARKS.map(({ mark, label, glyph }) => (
              <Button key={mark} variant="ghost" size="sm" aria-label={label} title={label} onClick={() => apply(mark)}>
                <span aria-hidden="true" className={mark === "bold" ? "font-bold" : mark === "italic" ? "italic" : undefined}>
                  {glyph}
                </span>
              </Button>
            ))}
          </div>
          <textarea
            ref={areaRef}
            id={areaId}
            name="body"
            rows={10}
            maxLength={BLOCK_BODY_MAX}
            value={value}
            onChange={(e) => setValue(e.currentTarget.value)}
            aria-invalid={state.error ? true : undefined}
            className="w-full rounded-md border border-suave bg-papel px-3 py-2 leading-relaxed text-tinta focus-visible:outline-2 focus-visible:outline-bosque"
          />
          <p className="text-xs text-suave tabular-nums">
            {value.length.toLocaleString("es-AR")} / {BLOCK_BODY_MAX.toLocaleString("es-AR")} caracteres
          </p>
        </div>
        <div className="space-y-2">
          <p className="text-sm font-semibold text-tinta">Así lo ven las alumnas</p>
          <div className="min-h-24 rounded-md border border-linea bg-fondo p-4">
            {value.trim() ? <LessonText body={value} /> : <p className="text-sm text-suave">Todavía no hay texto.</p>}
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="sm" disabled={isPending} aria-busy={isPending}>
          {isPending ? "Guardando…" : "Guardar texto"}
        </Button>
        <StatusMessage error={state.error} success={state.success} />
      </div>
    </form>
  );
}
