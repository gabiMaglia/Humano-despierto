import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import LessonMeta from "./LessonMeta";

describe("LessonMeta", () => {
  it("una lección para leer muestra la etiqueta y ninguna duración", () => {
    const html = renderToStaticMarkup(<LessonMeta durationSeconds={0} hasReading />);
    expect(html).toContain("Para leer");
    expect(html).not.toContain("<time");
  });
  it("una de video muestra etiqueta y duración", () => {
    const html = renderToStaticMarkup(<LessonMeta durationSeconds={754} hasReading={false} />);
    expect(html).toContain("En video");
    expect(html).toContain("<time");
  });
  it("video y lectura", () => {
    expect(renderToStaticMarkup(<LessonMeta durationSeconds={60} hasReading />)).toContain("Video y lectura");
  });
});
