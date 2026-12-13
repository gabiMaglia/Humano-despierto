"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { saveLessonProgress } from "@/app/leccion/[id]/actions";

// Throttle de persistencia de progreso (T-006 c.5): el player tickea cada 1s, pero sólo se
// escribe a `lesson_progress` como máximo cada THROTTLE_MS — salvo al pausar/terminar/ocultar
// la pestaña, donde se fuerza el flush para no perder el último tramo visto.
const THROTTLE_MS = 5000;
const PROGRESS_UNREACHABLE = "No pudimos guardar tu avance. Revisá tu conexión: seguimos intentando.";

interface Options {
  lessonId: string;
  /** Inscripta o sesión en una preview (0004). Dueña y admin ven el player sin cursarlo (T-030). */
  canTrackProgress: boolean;
  initialSecondsWatched: number;
  initialCompleted: boolean;
}

export interface LessonProgress {
  completed: boolean;
  /** Lo último que el servidor guardó (ya con su tope de reloj): de ahí sale «viste el video». */
  savedSeconds: number;
  /** La confirmación de lectura completó la lección (ya lo dijo el servidor). */
  markCompleted: () => void;
  /** Por qué el último guardado no llegó (G-04); `null` mientras el avance se guarda bien. */
  saveError: string | null;
  onTick: (seconds: number, isPlaying: boolean) => void;
  /** Resuelve cuando el último tramo visto ya está guardado; hay que esperarlo antes de navegar. */
  settle: () => Promise<void>;
}

export function useLessonProgress({
  lessonId,
  canTrackProgress,
  initialSecondsWatched,
  initialCompleted,
}: Options): LessonProgress {
  const [completed, setCompleted] = useState(initialCompleted);
  const [savedSeconds, setSavedSeconds] = useState(initialSecondsWatched);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Estado de progreso vive en refs: se lee/actualiza desde el tick del player (cada 1s) sin
  // recrear el callback ni disparar renders extra — sólo `completed` importa para la UI.
  const completedRef = useRef(completed);
  useEffect(() => {
    completedRef.current = completed;
  }, [completed]);
  const maxSecondsRef = useRef(initialSecondsWatched);
  const lastSavedRef = useRef(initialSecondsWatched);
  const lastSaveAtRef = useRef(0);
  const savingRef = useRef(false);
  const inFlightRef = useRef<Promise<void> | null>(null);

  const flush = useCallback(
    async (force: boolean) => {
      // Sin sesión, o con sesión de docente/admin que no cursa (T-030), `lesson_progress`
      // rechaza el INSERT por RLS: no hay progreso propio que guardar, y sin este corte cada tick
      // fallaría contra el server action.
      if (!canTrackProgress) return;
      if (completedRef.current) return;
      const seconds = Math.floor(maxSecondsRef.current);
      if (seconds <= lastSavedRef.current) return;
      const now = Date.now();
      if (!force && now - lastSaveAtRef.current < THROTTLE_MS) return;
      if (savingRef.current) return;

      savingRef.current = true;
      lastSaveAtRef.current = now;
      const run = (async () => {
        try {
          const result = await saveLessonProgress(lessonId, seconds);
          if (!result.ok) {
            // El próximo tick reintenta con los segundos acumulados; mientras, la alumna lo sabe.
            setSaveError(result.error);
            return;
          }
          setSaveError(null);
          lastSavedRef.current = result.secondsWatched;
          setSavedSeconds(result.secondsWatched);
          if (result.completed && !completedRef.current) {
            completedRef.current = true;
            setCompleted(true);
          }
        } catch {
          setSaveError(PROGRESS_UNREACHABLE);
        } finally {
          savingRef.current = false;
        }
      })();
      inFlightRef.current = run;
      await run;
    },
    [lessonId, canTrackProgress]
  );

  const onTick = useCallback(
    (seconds: number, isPlaying: boolean) => {
      if (seconds > maxSecondsRef.current) maxSecondsRef.current = seconds;
      void flush(!isPlaying);
    },
    [flush]
  );

  // Un guardado en vuelo puede llevar menos segundos que los últimos vistos: se espera, se
  // fuerza uno más con el máximo actual y se espera también ese. Sin esto, navegar justo al
  // terminar pierde el tramo que cruza el 90 %.
  const settle = useCallback(async () => {
    await inFlightRef.current;
    await flush(true);
    await inFlightRef.current;
  }, [flush]);

  // Flush al ocultar la pestaña / desmontar — el intervalo de 1s no corre confiablemente en
  // background y el cierre de pestaña no espera al próximo tick.
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === "hidden") void flush(true);
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      void flush(true);
    };
  }, [flush]);

  const markCompleted = useCallback(() => {
    completedRef.current = true;
    setCompleted(true);
  }, []);

  return { completed, savedSeconds, markCompleted, saveError, onTick, settle };
}
