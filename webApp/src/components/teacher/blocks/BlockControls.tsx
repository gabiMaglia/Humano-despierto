"use client";

import { useActionState, useState } from "react";
import { deleteBlockAction, moveBlockAction } from "@/app/(app)/panel/docente/cursos/[courseId]/lecciones/[lessonId]/block-actions";
import Button from "@/components/atoms/Button";
import StatusMessage from "@/components/panel/StatusMessage";
import { TEACHER_ACTION_INITIAL_STATE } from "@/lib/teacher/action-state";

interface Props {
  courseId: string;
  blockId: string;
  index: number;
  isFirst: boolean;
  isLast: boolean;
}

export default function BlockControls({ courseId, blockId, index, isFirst, isLast }: Props) {
  const [moveState, moveAction, movePending] = useActionState(moveBlockAction, TEACHER_ACTION_INITIAL_STATE);
  const [deleteState, deleteAction, deletePending] = useActionState(deleteBlockAction, TEACHER_ACTION_INITIAL_STATE);
  const [confirming, setConfirming] = useState(false);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <form action={moveAction} className="flex gap-1">
          <input type="hidden" name="courseId" value={courseId} />
          <input type="hidden" name="blockId" value={blockId} />
          <Button type="submit" name="direction" value="up" variant="ghost" size="sm" aria-label={`Subir bloque ${index}`} disabled={isFirst || movePending}>
            Subir
          </Button>
          <Button type="submit" name="direction" value="down" variant="ghost" size="sm" aria-label={`Bajar bloque ${index}`} disabled={isLast || movePending}>
            Bajar
          </Button>
        </form>
        {confirming ? (
          <form action={deleteAction} className="flex gap-1">
            <input type="hidden" name="courseId" value={courseId} />
            <input type="hidden" name="blockId" value={blockId} />
            <Button type="submit" variant="danger" size="sm" disabled={deletePending} aria-busy={deletePending}>
              Sí, quitar
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setConfirming(false)}>
              Cancelar
            </Button>
          </form>
        ) : (
          <Button variant="ghost" size="sm" aria-label={`Quitar bloque ${index}`} onClick={() => setConfirming(true)}>
            Quitar
          </Button>
        )}
      </div>
      <StatusMessage error={moveState.error ?? deleteState.error} />
    </div>
  );
}
