import { cn } from "@/lib/utils/cn";
import Icon from "@/components/atoms/Icon";
import { formatDurationSeconds } from "@/lib/utils/format";
import type { PlayerChapter } from "@/lib/server/lesson-player";

interface Props {
  chapters: PlayerChapter[];
  activeId: string | null;
  onSeek: (seconds: number) => void;
}

/** Capítulos del video; `chapters` ya viene ordenado por segundo. Solo existe en lecciones con video. */
export default function ChapterList({ chapters, activeId, onSeek }: Props) {
  return (
    <section aria-labelledby="capitulos" className="px-5 py-6 md:px-8">
      <div className="mb-4 flex items-baseline justify-between gap-4">
        <h2 id="capitulos" className="text-lg">
          Capítulos
        </h2>
        {chapters.length > 0 && (
          <span className="text-sm text-suave">
            {chapters.length} {chapters.length === 1 ? "sección" : "secciones"}
          </span>
        )}
      </div>
      <ul className="space-y-1">
        {chapters.map((c) => {
          const active = c.id === activeId;
          return (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => onSeek(c.startSeconds)}
                aria-current={active ? "true" : undefined}
                className={cn(
                  "flex min-h-11 w-full items-center gap-4 rounded-md px-3 py-2 text-left transition-colors",
                  active ? "bg-salvia-100" : "hover:bg-salvia-100"
                )}
              >
                <span className="w-12 flex-none text-sm font-semibold tabular-nums text-miel-800">
                  {formatDurationSeconds(c.startSeconds)}
                </span>
                <span className={cn("flex-1 text-base", active ? "font-semibold text-bosque" : "text-tinta")}>{c.label}</span>
                {active && <Icon name="play" className="h-3.5 w-3.5 text-bosque" />}
              </button>
            </li>
          );
        })}
      </ul>
      {chapters.length === 0 && <p className="text-sm text-suave">Esta lección no tiene capítulos.</p>}
    </section>
  );
}
