"use client";

import { useActionState } from "react";
import { createBlockAction } from "@/app/(app)/panel/docente/cursos/[courseId]/lecciones/[lessonId]/block-actions";
import Button from "@/components/atoms/Button";
import StatusMessage from "@/components/panel/StatusMessage";
import { BLOCK_TYPE_LABEL } from "@/lib/lesson-blocks/labels";
import { BLOCK_TYPES, BLOCKS_PER_LESSON_MAX } from "@/lib/validation/lesson-blocks";
import { TEACHER_ACTION_INITIAL_STATE } from "@/lib/teacher/action-state";

interface Props {
  courseId: string;
  lessonId: string;
  hasVideoBlock: boolean;
  blockCount: number;
}

export default function AddBlockBar({ courseId, lessonId, hasVideoBlock, blockCount }: Props) {
  const [state, formAction, isPending] = useActionState(createBlockAction, TEACHER_ACTION_INITIAL_STATE);
  const full = blockCount >= BLOCKS_PER_LESSON_MAX;

  return (
    <form action={formAction} className="space-y-2 rounded-md border border-dashed border-suave p-4">
      <input type="hidden" name="courseId" value={courseId} />
      <input type="hidden" name="lessonId" value={lessonId} />
      <p className="text-sm font-semibold text-tinta">Agregar un bloque al final</p>
      <div className="flex flex-wrap gap-2">
        {BLOCK_TYPES.map((type) => (
          <Button
            key={type}
            type="submit"
            name="type"
            value={type}
            variant="outline"
            size="sm"
            disabled={isPending || full || (type === "video" && hasVideoBlock)}
          >
            {BLOCK_TYPE_LABEL[type]}
          </Button>
        ))}
      </div>
      {hasVideoBlock && <p className="text-sm text-suave">La lección ya tiene su bloque de video.</p>}
      {full && <p className="text-sm text-suave">Llegaste al máximo de {BLOCKS_PER_LESSON_MAX} bloques.</p>}
      <StatusMessage error={state.error} success={state.success} />
    </form>
  );
}
