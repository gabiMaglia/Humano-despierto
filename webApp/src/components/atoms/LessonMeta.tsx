import { cn } from "@/lib/utils/cn";
import { formatDurationSeconds } from "@/lib/utils/format";
import { FORMAT_LABEL, lessonFormat } from "@/lib/lesson-blocks/format";

interface Props {
  durationSeconds: number;
  hasReading: boolean;
  className?: string;
}

/** Formato de una lección en el currículum: «Para leer» no lleva duración. */
export default function LessonMeta({ durationSeconds, hasReading, className }: Props) {
  const format = lessonFormat({ durationSeconds, hasReading });
  return (
    <span className={cn("flex flex-none flex-col items-end text-suave sm:flex-row sm:items-baseline sm:gap-2", className)}>
      {format && <span className="font-semibold">{FORMAT_LABEL[format]}</span>}
      {durationSeconds > 0 && <time className="tabular-nums">{formatDurationSeconds(durationSeconds)}</time>}
    </span>
  );
}
