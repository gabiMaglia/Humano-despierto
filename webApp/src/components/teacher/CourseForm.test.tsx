import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/app/(app)/panel/docente/actions", () => ({ createCourseAction: vi.fn(), updateCourseAction: vi.fn() }));

import CourseForm from "./CourseForm";
import type { TeacherCourseFields } from "@/lib/server/teacher";

const COURSE: TeacherCourseFields = {
  id: "c1", slug: "tarot", title: "Tarot", titleEm: null, subtitle: null, intro: null, discipline: "tarot", level: "Inicial",
  priceCents: 24000, currency: "ARS", includes: [], learningObjectives: [], prerequisites: [], description: null,
  language: "es", promoVideoId: null, status: "draft", teacherId: "t", coverPath: null, pdfDownloadEnabled: false,
  modality: { recorded: true, pdf: false, downloads: false, live: false, accessTerms: null, issuesCertificate: true },
};

const LABEL = "Permitir descargar los PDF de este curso";
const checkbox = (html: string) => html.match(/<input[^>]*name="pdfDownloadEnabled"[^>]*>/)?.[0] ?? "";

describe("interruptor de descarga en los datos del curso (T-123)", () => {
  it("al editar aparece, apagado por defecto", () => {
    const html = renderToStaticMarkup(<CourseForm course={COURSE} />);
    expect(html).toContain(LABEL);
    expect(checkbox(html)).not.toContain("checked");
  });

  it("refleja el valor guardado", () => {
    const html = renderToStaticMarkup(<CourseForm course={{ ...COURSE, pdfDownloadEnabled: true }} />);
    expect(checkbox(html)).toContain("checked");
  });

  it("al crear no se ofrece: el curso nace con la descarga apagada", () => {
    expect(renderToStaticMarkup(<CourseForm />)).not.toContain(LABEL);
  });
});

describe("datos del curso sin glifo lunar", () => {
  it("no ofrece el campo ni al crear ni al editar", () => {
    for (const html of [renderToStaticMarkup(<CourseForm />), renderToStaticMarkup(<CourseForm course={COURSE} />)]) {
      expect(html).not.toContain("moonGlyph");
      expect(html).not.toContain("Glifo lunar");
    }
  });
});
