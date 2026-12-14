export type CompletionState = "hidden" | "ready" | "needs-video" | "waiting-video" | "done";

// Mismo umbral y misma aritmética entera que `lesson_progress_completes` (0083).
export function isVideoWatched(secondsWatched: number, durationSeconds: number): boolean {
  return durationSeconds > 0 && secondsWatched * 100 >= durationSeconds * 90;
}

interface Input {
  hasReading: boolean;
  canTrack: boolean;
  hasVideo: boolean;
  videoWatched: boolean;
  confirmed: boolean;
  completed: boolean;
}

/** Qué muestra el cierre de la lección. Solo guía a la UI: lo que completa lo decide la base. */
export function completionState(i: Input): CompletionState {
  if (!i.hasReading || !i.canTrack) return "hidden";
  if (i.completed) return "done";
  if (i.confirmed) return "waiting-video";
  if (i.hasVideo && !i.videoWatched) return "needs-video";
  return "ready";
}

interface AutoplayInput {
  autoplay: boolean;
  hasReading: boolean;
  readConfirmed: boolean;
}

// Producto (T-122): con lectura pendiente, terminar el video no salta a la siguiente lección.
export function autoplayAllowed({ autoplay, hasReading, readConfirmed }: AutoplayInput): boolean {
  return autoplay && (!hasReading || readConfirmed);
}
