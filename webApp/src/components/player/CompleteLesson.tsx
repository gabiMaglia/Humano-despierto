import Button, { buttonClass } from "@/components/atoms/Button";
import Icon from "@/components/atoms/Icon";
import { LESSON_READER } from "@/content/lesson-reader";
import type { CompletionState } from "@/lib/lesson-blocks/completion";

interface Props {
  state: Exclude<CompletionState, "hidden">;
  pending: boolean;
  error: string | null;
  onConfirm: () => void;
  /** Destino al completar: la lección siguiente o, en la última, el cierre del curso (certificado o panel). */
  next: { href: string; label: string; isCourseEnd: boolean } | null;
  onGo: (href: string) => void;
}

// Cierre de una lección con lectura (T-122). Presentacional: la lógica vive en `useLessonRead`.
export default function CompleteLesson({ state, pending, error, onConfirm, next, onGo }: Props) {
  return (
    <section aria-labelledby="completar" className="border-t border-linea px-5 py-8 md:px-8">
      <h2 id="completar" className="sr-only">
        Completar la lección
      </h2>
      {(state === "ready" || state === "needs-video") && (
        <div className="space-y-3">
          <Button onClick={onConfirm} disabled={state === "needs-video" || pending} aria-busy={pending}>
            {pending ? LESSON_READER.completing : LESSON_READER.complete}
          </Button>
          {state === "needs-video" && <p className="max-w-[60ch] text-sm text-suave">{LESSON_READER.needsVideo}</p>}
        </div>
      )}
      {state === "waiting-video" && <p className="max-w-[60ch] text-base text-tinta">{LESSON_READER.waitingVideo}</p>}
      {state === "done" && (
        <div role="status" className="flex flex-wrap items-center gap-4">
          <p className="inline-flex items-center gap-2 text-base font-semibold text-exito">
            <Icon name="check" className="h-5 w-5" />
            {next?.isCourseEnd ? LESSON_READER.finishCourse : LESSON_READER.done}
          </p>
          {next && (
            <a
              href={next.href}
              onClick={(e) => {
                e.preventDefault();
                onGo(next.href);
              }}
              className={buttonClass({ className: "max-w-full" })}
            >
              <span className="truncate">{next.label}</span>
              <Icon name="arrow-right" className="btn-arrow" />
            </a>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm font-semibold text-error">
          {error}
        </p>
      )}
    </section>
  );
}
