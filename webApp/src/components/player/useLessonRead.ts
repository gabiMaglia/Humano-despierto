"use client";

import { useCallback, useState } from "react";
import { confirmLessonRead } from "@/app/leccion/[id]/actions";

const UNREACHABLE = "No pudimos guardar la confirmación. Revisá tu conexión y volvé a probar.";

interface Options {
  lessonId: string;
  initialConfirmed: boolean;
  /** Espera el último tramo de video guardado: la base decide si ya se vio el 90 %. */
  settle: () => Promise<void>;
  onCompleted: () => void;
}

export interface LessonRead {
  confirmed: boolean;
  pending: boolean;
  error: string | null;
  confirm: () => Promise<void>;
}

/** «Marcar como completada»: el servidor sella la hora y deriva `completed`; acá solo se refleja. */
export function useLessonRead({ lessonId, initialConfirmed, settle, onCompleted }: Options): LessonRead {
  const [confirmed, setConfirmed] = useState(initialConfirmed);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const confirm = useCallback(async () => {
    setPending(true);
    setError(null);
    try {
      await settle();
      const result = await confirmLessonRead(lessonId);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setConfirmed(true);
      if (result.completed) onCompleted();
    } catch {
      setError(UNREACHABLE);
    } finally {
      setPending(false);
    }
  }, [lessonId, settle, onCompleted]);

  return { confirmed, pending, error, confirm };
}
