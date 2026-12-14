"use client";

import dynamic from "next/dynamic";
import { useActionState, useState } from "react";
import { updateBlockAction } from "@/app/(app)/panel/docente/cursos/[courseId]/lecciones/[lessonId]/block-actions";
import Button from "@/components/atoms/Button";
import StatusMessage from "@/components/panel/StatusMessage";
import { textLimitState } from "@/lib/lesson-blocks/text-limit";
import { BLOCK_BODY_MAX } from "@/lib/validation/lesson-blocks";
import { TEACHER_ACTION_INITIAL_STATE } from "@/lib/teacher/action-state";

// Tiptap pesa: se baja solo cuando la docente abre un bloque de texto, nunca en la vista de la alumna.
const RichTextEditor = dynamic(() => import("./RichTextEditor"), {
  ssr: false,
  loading: () => (
    <p role="status" className="min-h-40 rounded-md border border-linea bg-fondo px-3 py-2 text-sm text-suave">
      Cargando el editor…
    </p>
  ),
});

interface Props {
  courseId: string;
  blockId: string;
  body: string;
  index: number;
}

export default function TextBlockEditor({ courseId, blockId, body, index }: Props) {
  const [state, formAction, isPending] = useActionState(updateBlockAction, TEACHER_ACTION_INITIAL_STATE);
  // Lo que se guarda es el texto con marcas (diseño §9); el editor lo mantiene al día en cada cambio.
  const [value, setValue] = useState(body);
  const labelId = `bloque-texto-${blockId}`;
  const limit = textLimitState(value.length, BLOCK_BODY_MAX);

  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="courseId" value={courseId} />
      <input type="hidden" name="blockId" value={blockId} />
      <input type="hidden" name="body" value={value} />
      <div className="space-y-2">
        <p id={labelId} className="block text-sm font-semibold text-tinta">
          Texto del bloque {index}
        </p>
        <RichTextEditor initialBody={body} labelId={labelId} invalid={Boolean(state.error) || limit === "over"} onChange={setValue} />
        <p className="text-xs text-suave tabular-nums">
          {value.length.toLocaleString("es-AR")} / {BLOCK_BODY_MAX.toLocaleString("es-AR")} caracteres
        </p>
        {limit !== "ok" && (
          <p role="status" className={limit === "over" ? "text-sm font-medium text-error" : "text-sm text-tinta"}>
            {limit === "over"
              ? "El texto es demasiado largo para guardarlo. Acortalo o pasá una parte a otro bloque."
              : "Te estás acercando al máximo de caracteres de este bloque."}
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="sm" disabled={isPending || limit === "over"} aria-busy={isPending}>
          {isPending ? "Guardando…" : "Guardar texto"}
        </Button>
        <StatusMessage error={state.error} success={state.success} />
      </div>
    </form>
  );
}
