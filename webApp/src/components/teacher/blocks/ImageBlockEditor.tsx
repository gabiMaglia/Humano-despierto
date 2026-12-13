"use client";

import { useActionState } from "react";
import { updateBlockAction } from "@/app/(app)/panel/docente/cursos/[courseId]/lecciones/[lessonId]/block-actions";
import Button from "@/components/atoms/Button";
import SignedImage from "@/components/atoms/SignedImage";
import { PanelInput } from "@/components/panel/PanelField";
import StatusMessage from "@/components/panel/StatusMessage";
import { BLOCK_ALT_MAX, BLOCK_CAPTION_MAX } from "@/lib/validation/lesson-blocks";
import { TEACHER_ACTION_INITIAL_STATE } from "@/lib/teacher/action-state";
import FileUploadField from "./FileUploadField";
import { ownerFileHref } from "./fileRoute";
import type { TeacherBlockView } from "@/lib/server/lesson-blocks";

interface Props {
  courseId: string;
  lessonId: string;
  block: TeacherBlockView;
}

export default function ImageBlockEditor({ courseId, lessonId, block }: Props) {
  const [state, formAction, isPending] = useActionState(updateBlockAction, TEACHER_ACTION_INITIAL_STATE);
  // El servidor pide la descripción guardada antes de firmar la subida: el botón refleja esa regla.
  const hasAlt = Boolean(block.alt?.trim());

  return (
    <div className="space-y-4">
      {block.hasFile && block.alt && (
        <figure className="space-y-2">
          <SignedImage
            src={ownerFileHref(courseId, lessonId, block.id, block.version)}
            alt={block.alt}
            className="max-h-80 w-auto rounded-md border border-linea"
          />
          {block.caption && <figcaption className="text-sm text-suave">{block.caption}</figcaption>}
        </figure>
      )}
      <form action={formAction} className="space-y-3">
        <input type="hidden" name="courseId" value={courseId} />
        <input type="hidden" name="blockId" value={block.id} />
        <PanelInput
          label="Descripción de la imagen"
          hint="La lee quien no puede ver la imagen. Contá qué muestra."
          name="alt"
          maxLength={BLOCK_ALT_MAX}
          defaultValue={block.alt ?? ""}
          error={state.error}
        />
        <PanelInput label="Pie de imagen (opcional)" name="caption" maxLength={BLOCK_CAPTION_MAX} defaultValue={block.caption ?? ""} />
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" size="sm" disabled={isPending} aria-busy={isPending}>
            {isPending ? "Guardando…" : "Guardar descripción"}
          </Button>
          <StatusMessage success={state.success} />
        </div>
      </form>
      <FileUploadField
        courseId={courseId}
        blockId={block.id}
        blockType="image"
        label={block.hasFile ? "Cambiar imagen" : "Subir imagen"}
        disabled={!hasAlt}
        disabledHint="Guardá la descripción antes de subir la imagen."
      />
    </div>
  );
}
