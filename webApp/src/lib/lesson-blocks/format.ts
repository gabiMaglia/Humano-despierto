export type LessonFormat = "video" | "reading" | "both";

export const FORMAT_LABEL: Record<LessonFormat, string> = {
  reading: "Para leer",
  video: "En video",
  both: "Video y lectura",
};

interface FormatInput {
  durationSeconds: number;
  hasReading: boolean;
}

// Mismo criterio que la base (`lesson_progress_completes`): hay video si la duración es positiva.
export function lessonFormat({ durationSeconds, hasReading }: FormatInput): LessonFormat | null {
  const video = durationSeconds > 0;
  if (video && hasReading) return "both";
  if (video) return "video";
  return hasReading ? "reading" : null;
}

export function courseFormat(lessons: FormatInput[]): LessonFormat | null {
  const video = lessons.some((l) => l.durationSeconds > 0);
  const reading = lessons.some((l) => l.hasReading);
  return lessonFormat({ durationSeconds: video ? 1 : 0, hasReading: reading });
}

export function lessonCountText(count: number, format: LessonFormat | null): string {
  const clases = `${count} ${count === 1 ? "clase" : "clases"}`;
  if (format === "reading") return `${clases} para leer`;
  if (format === "both") return `${clases}, en video y para leer`;
  return `${clases} en video`;
}
