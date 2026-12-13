import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/app/(app)/panel/docente/cursos/[courseId]/lecciones/[lessonId]/block-actions", () => ({
  createBlockAction: vi.fn(),
  updateBlockAction: vi.fn(),
  moveBlockAction: vi.fn(),
  deleteBlockAction: vi.fn(),
}));
vi.mock("@/app/(app)/panel/docente/cursos/[courseId]/lecciones/[lessonId]/block-file-actions", () => ({
  requestBlockUploadAction: vi.fn(),
  finalizeBlockUploadAction: vi.fn(),
}));
vi.mock("@/app/(app)/panel/docente/cursos/[courseId]/actions", () => ({ attachLessonVideoAction: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

import LessonBlocksEditor from "./LessonBlocksEditor";
import type { TeacherBlockView } from "@/lib/server/lesson-blocks";

const C = "11111111-1111-4111-8111-111111111111";
const L = "22222222-2222-4222-8222-222222222222";
const base = { body: null, alt: null, caption: null, fileName: null, sizeBytes: null, hasFile: false, version: "v0" };
const TEXT: TeacherBlockView = { ...base, id: "b-text", position: 1, type: "text", body: "## Intro\n\nHola **mundo**" };
const IMAGE: TeacherBlockView = { ...base, id: "b-img", position: 2, type: "image", alt: "Carta del Loco", caption: "El Loco", hasFile: true, sizeBytes: 1000, version: "2026-12-13T10:00:00Z" };
const PDF: TeacherBlockView = { ...base, id: "b-pdf", position: 3, type: "pdf", fileName: "Apunte.pdf", sizeBytes: 1.3 * 1024 * 1024, hasFile: true };
const VIDEO: TeacherBlockView = { ...base, id: "b-vid", position: 4, type: "video" };

const fileRoute = (id: string) => `/panel/docente/cursos/${C}/lecciones/${L}/archivo/${id}`;

function render(blocks: TeacherBlockView[], video = { durationSeconds: 0, preview: null as { videoId: string; durationSeconds: number } | null }) {
  return renderToStaticMarkup(<LessonBlocksEditor courseId={C} lessonId={L} blocks={blocks} video={video} />);
}

describe("editor de bloques (T-121)", () => {
  it("lista los bloques en orden con su tipo", () => {
    const html = render([TEXT, IMAGE, PDF, VIDEO]);
    const order = ["Bloque 1 · Texto", "Bloque 2 · Imagen", "Bloque 3 · PDF", "Bloque 4 · Video"].map((t) => html.indexOf(t));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("el texto se edita en el editor visual (T-124): sin textarea ni vista previa, el guardado lleva las marcas", () => {
    const html = render([TEXT]);
    expect(html).toContain("Texto del bloque 1");
    expect(html).not.toContain("<textarea");
    expect(html).not.toContain("Así lo ven las alumnas");
    // El texto guardado viaja en el campo oculto que lee `updateBlockAction`.
    expect(html).toMatch(/<input type="hidden" name="body" value="## Intro\n\nHola \*\*mundo\*\*"\/>/);
    expect(html).toContain("Cargando el editor");
    expect(html).toContain("24 / 20.000 caracteres");
    expect(html).toContain("Guardar texto");
  });

  it("imagen y PDF se ven por la ruta de la dueña, nunca por la ruta del bucket", () => {
    const html = render([IMAGE, PDF]);
    expect(html).toContain(`src="${fileRoute("b-img")}?v=2026-12-13T10%3A00%3A00Z"`);
    expect(html).toContain('alt="Carta del Loco"');
    expect(html).toContain(`href="${fileRoute("b-pdf")}"`);
    expect(html).toContain("Apunte.pdf");
    expect(html).toContain("1,3 MB");
    expect(html).not.toMatch(/lessons\/|file_path|filePath|supabase|token=/i);
  });

  it("subir y bajar se desactivan en los extremos y quitar nombra el bloque", () => {
    const html = render([TEXT, PDF]);
    expect(html).toMatch(/<button[^>]*aria-label="Subir bloque 1"[^>]*disabled=""/);
    expect(html).not.toMatch(/<button[^>]*aria-label="Bajar bloque 1"[^>]*disabled=""/);
    expect(html).toMatch(/<button[^>]*aria-label="Bajar bloque 2"[^>]*disabled=""/);
    expect(html).toContain('aria-label="Quitar bloque 2"');
  });

  it("una imagen sin descripción guardada no deja subir y dice por qué", () => {
    const html = render([{ ...IMAGE, alt: null, hasFile: false }]);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Subir imagen<\/button>/);
    expect(html).toContain("Guardá la descripción antes de subir la imagen.");
  });

  it("el archivo admite solo los tipos del bloque", () => {
    const html = render([IMAGE, PDF]);
    expect(html).toContain('accept="image/jpeg,image/png,image/webp"');
    expect(html).toContain('accept="application/pdf"');
  });

  it("agregar ofrece los cuatro tipos y apaga Video si ya hay un bloque de video", () => {
    const sin = render([TEXT]);
    const submit = (t: string) => new RegExp(`<button[^>]*(value="${t}"[^>]*name="type"|name="type"[^>]*value="${t}")`);
    for (const t of ["text", "image", "pdf", "video"]) expect(sin).toMatch(submit(t));
    expect(sin).not.toMatch(/value="video"[^>]*disabled=""/);
    expect(render([TEXT, VIDEO])).toMatch(/value="video"[^>]*disabled=""/);
  });

  // 0086: la base no deja una lección con video sin su bloque, así que el video solo vive en su bloque.
  it("el video se muestra dentro de su bloque, en su lugar de la pila, sin un ítem aparte", () => {
    const html = render([TEXT, VIDEO], { durationSeconds: 90, preview: { videoId: "dQw4w9WgXcQ", durationSeconds: 90 } });
    expect(html).not.toContain("Video de la lección");
    expect(html.indexOf("Bloque 1 · Texto")).toBeLessThan(html.indexOf("youtube-nocookie.com/embed/dQw4w9WgXcQ"));
    expect(html.indexOf("Bloque 2 · Video")).toBeLessThan(html.indexOf("youtube-nocookie.com/embed/dQw4w9WgXcQ"));
  });

  it("sin bloque video no hay rama de video aparte (la de lecciones previas se quitó)", () => {
    const html = render([TEXT], { durationSeconds: 90, preview: { videoId: "dQw4w9WgXcQ", durationSeconds: 90 } });
    expect(html).not.toContain("Video de la lección");
    expect(html).not.toContain("youtube-nocookie.com");
  });

  it("sin bloques invita a agregar el primero", () => {
    expect(render([])).toContain("Esta lección todavía no tiene bloques.");
  });
});
