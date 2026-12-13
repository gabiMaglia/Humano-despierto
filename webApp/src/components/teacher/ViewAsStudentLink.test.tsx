import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import ViewAsStudentLink from "./ViewAsStudentLink";

const L = "22222222-2222-4222-8222-222222222222";

describe("Ver como alumna (T-123)", () => {
  it("publicada: link a /leccion/<id> en pestaña nueva", () => {
    const html = renderToStaticMarkup(<ViewAsStudentLink lessonId={L} isPublished />);
    expect(html).toContain(`href="/leccion/${L}"`);
    expect(html).toContain('target="_blank"');
    expect(html).toContain("noopener");
    expect(html).toContain("Ver como alumna");
  });

  it("borrador: la vista de la alumna no existe todavia, se explica en vez de ofrecer un 404", () => {
    const html = renderToStaticMarkup(<ViewAsStudentLink lessonId={L} isPublished={false} />);
    expect(html).not.toContain("href=");
    expect(html).toMatch(/Publicá la lección para verla como alumna/);
  });
});
