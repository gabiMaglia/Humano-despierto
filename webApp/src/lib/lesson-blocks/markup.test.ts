import { describe, expect, it } from "vitest";
import { parseLessonText, parseInline } from "./markup";

const t = (text: string) => ({ kind: "text", text });

describe("parseInline", () => {
  it("negrita y cursiva", () => {
    expect(parseInline("a **b** c *d*")).toEqual([
      t("a "),
      { kind: "strong", children: [t("b")] },
      t(" c "),
      { kind: "em", children: [t("d")] },
    ]);
  });

  it("negrita dentro de cursiva y al revés", () => {
    expect(parseInline("*a **b** c*")).toEqual([
      { kind: "em", children: [t("a "), { kind: "strong", children: [t("b")] }, t(" c")] },
    ]);
    expect(parseInline("**a *b* c**")).toEqual([
      { kind: "strong", children: [t("a "), { kind: "em", children: [t("b")] }, t(" c")] },
    ]);
  });

  it("marcas sin cerrar o vacías quedan como texto", () => {
    expect(parseInline("2 * 3 = 6")).toEqual([t("2 * 3 = 6")]);
    expect(parseInline("**sin cierre")).toEqual([t("**sin cierre")]);
    expect(parseInline("****")).toEqual([t("****")]);
    expect(parseInline("**")).toEqual([t("**")]);
  });

  it("un texto patológico largo no explota", () => {
    const s = "*a **".repeat(4000);
    expect(() => parseInline(s)).not.toThrow();
  });
});

describe("parseLessonText", () => {
  it("vacío o solo espacios: nada", () => {
    expect(parseLessonText("")).toEqual([]);
    expect(parseLessonText("  \n\n \n")).toEqual([]);
  });

  it("título, párrafo con salto de línea, listas y cita (§9)", () => {
    const src = [
      "## Qué muestra el Sol",
      "",
      "Primera línea",
      "segunda línea",
      "",
      "- uno",
      "- **dos**",
      "",
      "3. tres",
      "4. cuatro",
      "",
      "> una cita",
      "> que sigue",
    ].join("\n");
    expect(parseLessonText(src)).toEqual([
      { kind: "heading", children: [t("Qué muestra el Sol")] },
      { kind: "paragraph", lines: [[t("Primera línea")], [t("segunda línea")]] },
      { kind: "ul", items: [[t("uno")], [{ kind: "strong", children: [t("dos")] }]] },
      { kind: "ol", start: 3, items: [[t("tres")], [t("cuatro")]] },
      { kind: "quote", lines: [[t("una cita")], [t("que sigue")]] },
    ]);
  });

  it("CRLF y tipos mezclados sin línea en blanco se separan por tipo", () => {
    expect(parseLessonText("## T\r\ntexto\r\n- a\r\n- b\r\nmás")).toEqual([
      { kind: "heading", children: [t("T")] },
      { kind: "paragraph", lines: [[t("texto")]] },
      { kind: "ul", items: [[t("a")], [t("b")]] },
      { kind: "paragraph", lines: [[t("más")]] },
    ]);
  });

  it("lo no reconocido es texto: otros niveles de título, enlaces, HTML e imágenes", () => {
    const src = "# uno\n### tres\n[link](https://x.y)\n<script>alert(1)</script>\n![img](https://x.y/a.png)";
    expect(parseLessonText(src)).toEqual([
      {
        kind: "paragraph",
        lines: [
          [t("# uno")],
          [t("### tres")],
          [t("[link](https://x.y)")],
          [t("<script>alert(1)</script>")],
          [t("![img](https://x.y/a.png)")],
        ],
      },
    ]);
  });

  it("un marcador sin espacio no es marca", () => {
    expect(parseLessonText("-uno\n1.dos\n>tres\n##cuatro")).toEqual([
      { kind: "paragraph", lines: [[t("-uno")], [t("1.dos")], [t(">tres")], [t("##cuatro")]] },
    ]);
  });
});
