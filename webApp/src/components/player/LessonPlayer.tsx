"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Icon from "@/components/atoms/Icon";
import { buttonClass } from "@/components/atoms/Button";
import { readRate, writeRate } from "@/lib/player/prefs";
import { anonymousClosingHref } from "@/lib/player/navigation";
import { useYouTubePlayer } from "@/components/player/useYouTubePlayer";
import { useLessonProgress } from "@/components/player/useLessonProgress";
import ProgressSaveNotice from "@/components/player/ProgressSaveNotice";
import { useLessonNotes } from "@/components/player/useLessonNotes";
import { useAutoplayPref } from "@/components/player/useAutoplayPref";
import { formatClock } from "@/components/player/formatClock";
import PlayerTabs from "@/components/player/PlayerTabs";
import CurriculumTab from "@/components/player/CurriculumTab";
import NotesTab from "@/components/player/NotesTab";
import ResourcesTab from "@/components/player/ResourcesTab";
import LessonQA from "@/components/player/qa/LessonQA";
import EndCard from "@/components/player/EndCard";
import ChapterList from "@/components/player/ChapterList";
import ReaderBlockView from "@/components/player/ReaderBlockView";
import CompleteLesson from "@/components/player/CompleteLesson";
import { useLessonRead } from "@/components/player/useLessonRead";
import { ButtonLink } from "@/components/atoms/Button";
import { LESSON_READER } from "@/content/lesson-reader";
import { splitLeadingVideo } from "@/lib/lesson-blocks/reader";
import { resolveClosingHref } from "@/app/leccion/[id]/actions";
import { autoplayAllowed, completionState, isVideoWatched } from "@/lib/lesson-blocks/completion";
import type { LessonPlayerData } from "@/lib/server/lesson-player";

const AUTOPLAY_SECONDS = 5;

interface Props {
  data: LessonPlayerData;
  /** `?t=` ya validado por la página; gana sobre el progreso guardado. */
  startSeconds?: number | null;
}

export default function LessonPlayer({ data, startSeconds = null }: Props) {
  const router = useRouter();
  const containerId = `yt-player-${data.lessonId}`;

  const progress = useLessonProgress({
    lessonId: data.lessonId,
    canTrackProgress: data.canTrackProgress,
    initialSecondsWatched: data.initialSecondsWatched,
    initialCompleted: data.completed,
  });
  const { completed } = progress;
  const { hasVideo } = data;

  const notesApi = useLessonNotes(data.lessonId, data.notes);
  const [autoplay, setAutoplay] = useAutoplayPref();

  const { ready, currentTime, duration, seekTo, playbackRate, availableRates, setPlaybackRate, ended } =
    useYouTubePlayer(
      containerId,
      data.videoId,
      startSeconds ?? (completed ? 0 : data.initialSecondsWatched),
      data.durationSeconds,
      progress.onTick,
      data.title,
      readRate
    );

  const next = data.nextLesson;
  const nextHref = next ? `/leccion/${next.id}` : null;

  const read = useLessonRead({
    lessonId: data.lessonId,
    initialConfirmed: data.readConfirmed,
    settle: progress.settle,
    onCompleted: progress.markCompleted,
  });
  const completion = completionState({
    hasReading: data.hasReading,
    canTrack: data.canTrackProgress,
    hasVideo,
    videoWatched: isVideoWatched(progress.savedSeconds, data.durationSeconds),
    confirmed: read.confirmed,
    completed,
  });

  // Una lección de lectura no tiene «fin de video»: el cierre del curso se resuelve al completarla.
  const [readClosing, setReadClosing] = useState<string | null>(null);
  useEffect(() => {
    if (completion !== "done" || nextHref) return;
    let live = true;
    void resolveClosingHref(data.courseId).then((href) => {
      if (live) setReadClosing(href);
    });
    return () => {
      live = false;
    };
  }, [completion, nextHref, data.courseId]);

  async function goTo(href: string) {
    await progress.settle();
    router.push(href);
  }

  // Al terminar: primero se espera el flush del último tramo (el que cruza el 90 %), recién
  // después se decide el destino. Navegar antes pierde ese tramo y el certificado no aparece.
  const [closing, setClosing] = useState<string | null>(null);
  const [countdown, setCountdown] = useState<number | null>(null);
  useEffect(() => {
    if (!ended) return;
    let live = true;
    (async () => {
      await progress.settle();
      if (!live) return;
      if (nextHref) {
        if (autoplayAllowed({ autoplay, hasReading: data.hasReading, readConfirmed: read.confirmed })) setCountdown(AUTOPLAY_SECONDS);
      } else {
        const href = data.isAuthenticated
          ? await resolveClosingHref(data.courseId)
          : anonymousClosingHref(data.courseSlug);
        if (live) setClosing(href);
      }
    })();
    return () => {
      live = false;
      setCountdown(null);
      setClosing(null);
    };
    // Sólo reacciona al fin del video; autoplay se lee al momento de terminar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ended]);

  useEffect(() => {
    if (countdown === null || !nextHref) return;
    if (countdown === 0) {
      void goTo(nextHref);
      return;
    }
    const id = window.setTimeout(() => setCountdown(countdown - 1), 1000);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [countdown, nextHref]);

  const effectiveDuration = duration > 0 ? duration : data.durationSeconds;
  const progressFraction = effectiveDuration > 0 ? Math.min(1, currentTime / effectiveDuration) : 0;

  const sortedChapters = useMemo(
    () => [...data.chapters].sort((a, b) => a.startSeconds - b.startSeconds),
    [data.chapters]
  );
  const activeChapterId = useMemo(() => {
    let active: string | null = null;
    for (const c of sortedChapters) {
      if (c.startSeconds <= currentTime) active = c.id;
    }
    return active;
  }, [sortedChapters, currentTime]);

  const rates = availableRates.includes(playbackRate)
    ? availableRates
    : [...availableRates, playbackRate].sort((a, b) => a - b);

  const { leadingVideo, rest } = splitLeadingVideo(data.blocks);

  const videoSection = (
    <section aria-label="Video de la lección" className="bg-bosque px-0 pb-0 pt-0 md:px-6 md:pt-6">
      {/* 16:9 con tope de 70vh: un `max-h` sobre `aspect-video` deformaba el cuadro. */}
      <div className="relative mx-auto aspect-video w-full max-w-[calc(70vh*16/9)] overflow-hidden md:rounded-md">
        <div id={containerId} className="absolute inset-0 h-full w-full" />
        {!ready && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <span className="text-sm font-semibold text-salvia-100">Cargando video…</span>
          </div>
        )}
        {ended && (
          <EndCard
            next={next}
            closingHref={closing}
            countdown={countdown}
            onCancel={() => setCountdown(null)}
            onGo={goTo}
            readingPending={data.hasReading && !read.confirmed}
          />
        )}
      </div>

      {/* Controls */}
      <div className="mx-auto flex w-full max-w-[calc(70vh*16/9)] flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3 text-white md:px-0 md:py-4">
        <span className="whitespace-nowrap text-sm font-semibold tabular-nums text-white">
          {formatClock(currentTime)} <span className="font-medium text-salvia-100">/ {formatClock(effectiveDuration)}</span>
        </span>
        {/* Scrubber */}
        <div className="relative h-1.5 min-w-24 flex-1 rounded-pill bg-bosque-700">
          <div className="absolute left-0 top-0 h-full rounded-pill bg-miel" style={{ width: `${progressFraction * 100}%` }} />
          <div
            className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-bosque bg-miel"
            style={{ left: `${progressFraction * 100}%` }}
          />
          {/* Chapter marks */}
          {effectiveDuration > 0 &&
            sortedChapters.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => seekTo(c.startSeconds)}
                // Atajo de ratón: el teclado y los lectores usan la lista de capítulos (44px).
                tabIndex={-1}
                aria-hidden="true"
                className="absolute top-1/2 h-3 w-1 -translate-y-1/2 rounded-pill bg-salvia hover:bg-miel"
                style={{ left: `${(c.startSeconds / effectiveDuration) * 100}%` }}
                title={c.label}
              />
            ))}
        </div>
        {/* Se muestra la velocidad REAL (onPlaybackRateChange), no la pedida. */}
        <select
          aria-label="Velocidad de reproducción"
          value={playbackRate}
          onChange={(e) => {
            const rate = Number(e.target.value);
            setPlaybackRate(rate);
            writeRate(rate);
          }}
          className="min-h-10 rounded-md border border-salvia bg-bosque-700 px-2 text-sm font-semibold tabular-nums text-white"
        >
          {rates.map((r) => (
            <option key={r} value={r} className="bg-papel text-tinta">
              {r}×
            </option>
          ))}
        </select>
        {nextHref && (
          <label className="inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-white">
            <input type="checkbox" checked={autoplay} onChange={(e) => setAutoplay(e.target.checked)} className="h-5 w-5 accent-miel" />
            Autoplay
          </label>
        )}
        {nextHref && (
          <a
            href={nextHref}
            onClick={(e) => {
              e.preventDefault();
              void goTo(nextHref);
            }}
            className={buttonClass({ size: "sm" })}
          >
            Siguiente lección
            <Icon name="arrow-right" className="btn-arrow" />
          </a>
        )}
      </div>
    </section>
  );

  const chapters = <ChapterList chapters={sortedChapters} activeId={activeChapterId} onSeek={seekTo} />;

  const lessonHeader = (
    <div className="border-b border-linea bg-papel px-5 py-6 md:px-8">
      <p className="eyebrow mb-2">
        Módulo {String(data.modulePosition)} · Lección {data.lessonPosition}
      </p>
      <h1 className="text-2xl md:text-3xl">{data.title}</h1>
      {data.description && <p className="mt-3 max-w-[70ch] text-base leading-relaxed text-suave">{data.description}</p>}
    </div>
  );

  const completeNext = nextHref
    ? { href: nextHref, label: LESSON_READER.nextLesson, isCourseEnd: false }
    : readClosing
      ? { href: readClosing, label: LESSON_READER.continue, isCourseEnd: true }
      : null;

  return (
    <div className="flex min-h-screen flex-col bg-fondo text-tinta">
      {/* Top bar */}
      <header className="flex min-h-16 items-center justify-between gap-4 border-b border-linea bg-papel px-4 md:px-6">
        <a
          href={`/cursos/${data.courseSlug}`}
          className="inline-flex min-h-10 min-w-0 items-center gap-2 rounded-md text-sm font-semibold text-bosque hover:text-miel-800 transition-colors"
        >
          <Icon name="arrow-left" />
          <span className="truncate">{data.courseTitle}</span>
        </a>
        <ProgressSaveNotice error={progress.saveError} />
        {completed && (
          <span className="inline-flex flex-none items-center gap-1.5 rounded-pill bg-salvia-100 px-3 py-1 text-xs font-semibold text-exito">
            <Icon name="check" className="h-3.5 w-3.5" />
            Completada
          </span>
        )}
      </header>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* MAIN */}
        <main className="flex min-w-0 flex-1 flex-col">
          {/* Una lección de video de siempre: el marco bosque arriba y el título debajo. */}
          {leadingVideo && videoSection}
          {lessonHeader}
          {leadingVideo && chapters}

          {rest.map((b) =>
            b.type === "video" ? (
              <div key={b.id}>
                {videoSection}
                {chapters}
              </div>
            ) : (
              <div key={b.id} className="w-full max-w-[75ch] px-5 py-3 md:px-8">
                <ReaderBlockView block={b} />
              </div>
            ),
          )}

          {data.lockedBlocks > 0 && (
            <div className="flex max-w-[75ch] flex-wrap items-center gap-4 px-5 py-6 md:px-8">
              <p className="text-base text-tinta">{LESSON_READER.lockedBlocks}</p>
              <ButtonLink href={`/entrar?next=${encodeURIComponent(`/leccion/${data.lessonId}`)}`} size="sm">
                {LESSON_READER.lockedCta}
              </ButtonLink>
            </div>
          )}

          {completion !== "hidden" && (
            <CompleteLesson
              state={completion}
              pending={read.pending}
              error={read.error}
              onConfirm={() => void read.confirm()}
              next={completeNext}
              onGo={goTo}
            />
          )}
        </main>

        <PlayerTabs
          label="Contenido de la lección"
          initialTabId="notas"
          tabs={[
            {
              id: "modulos",
              label: "Currículum",
              panel: <CurriculumTab modules={data.modules} currentCompleted={completed} />,
            },
            {
              id: "notas",
              label: "Notas",
              panel: (
                <NotesTab
                  isAuthenticated={data.isAuthenticated}
                  canTakeNotes={data.canTrackProgress}
                  currentTime={currentTime}
                  api={notesApi}
                  hasVideo={hasVideo}
                />
              ),
            },
            { id: "recursos", label: "Recursos", panel: <ResourcesTab resources={data.resources} /> },
            { id: "preguntas", label: "Preguntas", panel: <LessonQA lessonId={data.lessonId} data={data.qa} isPreview={data.isPreview} /> },
          ]}
        />
      </div>
    </div>
  );
}
