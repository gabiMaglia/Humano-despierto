import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const detail = vi.hoisted(() => ({ current: null as unknown }));

vi.mock("@/lib/server/teacher", () => ({
  requireTeacher: async () => ({ id: "t1" }),
  getTeacherLessonDetail: async () => detail.current,
}));
vi.mock("@/lib/server/lesson-blocks", () => ({ listTeacherLessonBlocks: async () => [] }));
vi.mock("@/lib/server/student-impact", () => ({ getStudentProgressCounts: async () => ({ byLesson: {} }) }));
vi.mock("@/lib/server/log", () => ({ log: { warn: vi.fn() } }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("notFound"); } }));
vi.mock("@/components/panel/PanelFrame", () => ({ default: ({ children }: { children: React.ReactNode }) => <main>{children}</main> }));
vi.mock("@/components/panel/PanelSection", () => ({ default: () => null }));
vi.mock("@/components/teacher/LessonFieldsForm", () => ({ default: () => null }));
vi.mock("@/components/teacher/blocks/LessonBlocksEditor", () => ({ default: () => null }));
vi.mock("@/components/teacher/PublishLessonControl", () => ({ default: () => null }));
vi.mock("@/components/teacher/ViewAsStudentLink", () => ({ default: () => null }));
vi.mock("@/components/teacher/ResourcesSection", () => ({ default: () => null }));
vi.mock("@/components/teacher/ChaptersSection", () => ({ default: () => <section data-testid="capitulos" /> }));

import Page from "./page";

function makeDetail(preview: unknown) {
  return {
    courseTitle: "Curso",
    lesson: { title: "L", isPublished: false, durationSeconds: preview ? 60 : 0 },
    chapters: [],
    resources: [],
    preview,
  };
}

async function render() {
  const el = await Page({ params: Promise.resolve({ courseId: "c1", lessonId: "l1" }) });
  return renderToStaticMarkup(el);
}

describe("Capítulos en la edición de la lección", () => {
  beforeEach(() => {
    detail.current = null;
  });

  it("sin video adjunto no se muestra la sección", async () => {
    detail.current = makeDetail(null);
    expect(await render()).not.toContain("capitulos");
  });

  it("con video adjunto se muestra la sección", async () => {
    detail.current = makeDetail({ videoId: "abcdefghijk", durationSeconds: 60 });
    expect(await render()).toContain("capitulos");
  });
});
