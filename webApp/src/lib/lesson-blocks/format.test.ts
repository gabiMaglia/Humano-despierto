import { describe, expect, it } from "vitest";
import { courseFormat, FORMAT_LABEL, lessonFormat, lessonCountText } from "./format";

describe("lessonFormat", () => {
  it("solo video", () => expect(lessonFormat({ durationSeconds: 600, hasReading: false })).toBe("video"));
  it("solo lectura", () => expect(lessonFormat({ durationSeconds: 0, hasReading: true })).toBe("reading"));
  it("video y lectura", () => expect(lessonFormat({ durationSeconds: 600, hasReading: true })).toBe("both"));
  it("sin nada (no publicable)", () => expect(lessonFormat({ durationSeconds: 0, hasReading: false })).toBeNull());
});

describe("etiquetas", () => {
  it("usan las palabras del producto", () => {
    expect(FORMAT_LABEL).toEqual({ reading: "Para leer", video: "En video", both: "Video y lectura" });
  });
});

describe("courseFormat", () => {
  it("agrega de las lecciones: mezcla de video y lectura es 'both'", () => {
    expect(courseFormat([{ durationSeconds: 60, hasReading: false }, { durationSeconds: 0, hasReading: true }])).toBe("both");
  });
  it("todas de lectura", () => {
    expect(courseFormat([{ durationSeconds: 0, hasReading: true }])).toBe("reading");
  });
  it("todas de video", () => {
    expect(courseFormat([{ durationSeconds: 60, hasReading: false }])).toBe("video");
  });
  it("sin lecciones", () => expect(courseFormat([])).toBeNull());
});

describe("lessonCountText", () => {
  it("video conserva la frase de siempre", () => {
    expect(lessonCountText(3, "video")).toBe("3 clases en video");
    expect(lessonCountText(1, "video")).toBe("1 clase en video");
  });
  it("lectura", () => expect(lessonCountText(2, "reading")).toBe("2 clases para leer"));
  it("mixto", () => expect(lessonCountText(2, "both")).toBe("2 clases, en video y para leer"));
});
