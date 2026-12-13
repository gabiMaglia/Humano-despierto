import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/app/leccion/[id]/actions", () => ({
  saveLessonProgress: vi.fn(),
  confirmLessonRead: vi.fn(),
  resolveClosingHref: vi.fn(),
  saveLessonNote: vi.fn(),
  updateLessonNote: vi.fn(),
  deleteLessonNote: vi.fn(),
  askQuestion: vi.fn(),
}));
vi.mock("@/components/player/qa/LessonQA", () => ({ default: () => null }));

import LessonPlayer from "./LessonPlayer";
import type { LessonPlayerData } from "@/lib/server/lesson-player";

const LESSON = "11111111-1111-4111-8111-111111111111";
const data = (over: Partial<LessonPlayerData>): LessonPlayerData => ({
  lessonId: LESSON, courseId: "c", courseSlug: "tarot", courseTitle: "Tarot", moduleTitle: "M", modulePosition: 1,
  lessonPosition: 2, title: "La rueda", description: null, durationSeconds: 0, videoProvider: "youtube", videoId: null,
  hasVideo: false, hasReading: true, readConfirmed: false, blocks: [], lockedBlocks: 0, chapters: [], resources: [],
  notes: [], initialSecondsWatched: 0, completed: false,
  modules: [{ position: 1, title: "M", lessons: [{ id: LESSON, position: 2, title: "La rueda", durationSeconds: 0, hasReading: true, state: "current" }] }],
  nextLesson: null, isAuthenticated: true, canTrackProgress: true, isPreview: false,
  qa: {} as LessonPlayerData["qa"], ...over,
});
const TEXT = { id: "t", type: "text", body: "## Hola\n\nUn texto" } as const;
const IMG = { id: "i", type: "image", src: `/leccion/${LESSON}/archivo/i?v=1`, alt: "Carta", caption: null } as const;
const PDF = { id: "p", type: "pdf", name: "Apunte.pdf", sizeLabel: "1 MB", openHref: `/leccion/${LESSON}/archivo/p`, downloadHref: null } as const;
const render = (d: LessonPlayerData) => renderToStaticMarkup(<LessonPlayer data={d} />);

describe("LessonPlayer · lección de lectura (T-122)", () => {
  const html = render(data({ blocks: [TEXT, IMG, PDF] }));

  it("muestra los bloques en orden", () => {
    const at = ["Un texto", 'alt="Carta"', "Apunte.pdf"].map((s) => html.indexOf(s));
    expect(at.every((i) => i > -1)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });
  it("sin video no hay scrubber, velocidad, capítulos ni carga de video", () => {
    for (const s of ["Velocidad de reproducción", "Capítulos", "Cargando video", "Video de la lección", "yt-player"]) expect(html).not.toContain(s);
  });
  it("cierra con «Marcar como completada» habilitado", () => {
    expect(html).toContain("Marcar como completada");
    expect(html).not.toMatch(/<button[^>]*disabled=""[^>]*>Marcar/);
  });
  it("ningún localizador en el HTML", () => {
    expect(html).not.toMatch(/supabase|lessons\/[0-9a-f-]{36}\/|storage\/v1/);
  });
});

describe("LessonPlayer · video y lectura", () => {
  const mixed = data({ hasVideo: true, videoId: "abc", durationSeconds: 600, blocks: [{ id: "v", type: "video" }, TEXT] });

  it("el video va primero, con sus capítulos y el botón deshabilitado hasta verlo", () => {
    const html = render(mixed);
    expect(html.indexOf("Video de la lección")).toBeLessThan(html.indexOf("Un texto"));
    expect(html).toContain("Capítulos");
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Marcar como completada/);
    expect(html).toContain("mirá el video");
  });
  it("con el 90 % ya guardado el botón queda habilitado", () => {
    const html = render({ ...mixed, initialSecondsWatched: 540 });
    expect(html).not.toMatch(/<button[^>]*disabled=""[^>]*>Marcar/);
  });
});

describe("LessonPlayer · lección de solo video de siempre", () => {
  it("sin lectura no hay botón de completar", () => {
    const html = render(data({ hasVideo: true, hasReading: false, videoId: "abc", durationSeconds: 600, blocks: [{ id: "v", type: "video" }] }));
    expect(html).not.toContain("Marcar como completada");
    expect(html).toContain("Velocidad de reproducción");
  });
});

describe("LessonPlayer · visitante en una preview", () => {
  it("avisa que imágenes y PDF piden sesión y no ofrece completar", () => {
    const html = render(data({ isAuthenticated: false, canTrackProgress: false, blocks: [TEXT], lockedBlocks: 2 }));
    expect(html).toContain("para quienes tienen sesión");
    expect(html).toContain("/entrar?next=");
    expect(html).not.toContain("Marcar como completada");
  });

  it("D1 · una preview cuyo único contenido es una imagen o PDF muestra el aviso y el enlace a entrar", () => {
    const html = render(data({ isAuthenticated: false, canTrackProgress: false, blocks: [], lockedBlocks: 1 }));
    expect(html).toContain("para quienes tienen sesión");
    expect(html).toContain(`/entrar?next=${encodeURIComponent(`/leccion/${LESSON}`)}`);
  });
});
