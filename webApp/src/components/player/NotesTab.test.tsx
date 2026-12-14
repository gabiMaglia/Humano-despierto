import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/app/leccion/[id]/actions", () => ({}));

import NotesTab from "./NotesTab";
import type { LessonNotes } from "./useLessonNotes";

const api = {
  notes: [{ id: "n1", atSeconds: 0, body: "Mi nota", createdAt: "x" }],
  busy: false, error: null, add: vi.fn(), edit: vi.fn(), remove: vi.fn(),
} as unknown as LessonNotes;

const render = (hasVideo: boolean) =>
  renderToStaticMarkup(<NotesTab isAuthenticated canTakeNotes currentTime={0} api={api} hasVideo={hasVideo} />);

describe("NotesTab (T-122)", () => {
  it("con video muestra el minuto de cada nota y dónde se guarda", () => {
    const html = render(true);
    expect(html).toContain("Se guarda en el minuto");
    expect(html).toContain("0:00");
  });
  it("sin video no muestra marcas de tiempo", () => {
    const html = render(false);
    expect(html).not.toContain("Se guarda en el minuto");
    expect(html).not.toContain("0:00");
    expect(html).toContain("Mi nota");
  });
});
