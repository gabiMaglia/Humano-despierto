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
      { kind: "quote", paragraphs: [[[t("una cita")], [t("que sigue")]]] },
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

// T-124: lo que escribe el editor visual vuelve por este intérprete, así que entiende escapes y marcas pegadas.
describe("escapes con barra invertida (T-124)", () => {
  it("\\* \\# \\> \\- \\. y \\\\ dan el carácter literal", () => {
    expect(parseInline("a \\*b\\* c")).toEqual([t("a *b* c")]);
    expect(parseInline("\\\\")).toEqual([t("\\")]);
    expect(parseInline("1\\. x")).toEqual([t("1. x")]);
  });

  it("un escape no abre ni cierra marcas", () => {
    expect(parseInline("**a \\* b**")).toEqual([{ kind: "strong", children: [t("a * b")] }]);
    expect(parseInline("\\*a*")).toEqual([t("*a*")]);
  });

  it("una barra delante de otro carácter queda tal cual", () => {
    expect(parseInline("C:\\temp \\n")).toEqual([t("C:\\temp \\n")]);
    expect(parseInline("termina\\")).toEqual([t("termina\\")]);
  });

  it("al comienzo de línea evita título, lista, lista numerada y cita", () => {
    expect(parseLessonText("\\## no\n\\- no\n\\> no\n1\\. no")).toEqual([
      { kind: "paragraph", lines: [[t("## no")], [t("- no")], [t("> no")], [t("1. no")]] },
    ]);
  });
});

describe("marcas pegadas (T-124)", () => {
  const strong = (...children: unknown[]) => ({ kind: "strong", children });
  const em = (...children: unknown[]) => ({ kind: "em", children });

  it("negrita y cursiva a la vez", () => {
    expect(parseInline("***a***")).toEqual([strong(em(t("a")))]);
    expect(parseInline("***a* b**")).toEqual([strong(em(t("a")), t(" b"))]);
    expect(parseInline("**a *b***")).toEqual([strong(t("a "), em(t("b")))]);
  });

  it("negrita seguida de cursiva y cursiva seguida de negrita", () => {
    expect(parseInline("**a***b*")).toEqual([strong(t("a")), em(t("b"))]);
    expect(parseInline("*a***b**")).toEqual([em(t("a")), strong(t("b"))]);
  });

  it("cursiva que contiene negrita al final", () => {
    expect(parseInline("*a **b***")).toEqual([em(t("a "), strong(t("b")))]);
  });
});

describe("cita con párrafos (T-124)", () => {
  it("una línea con solo > separa párrafos de la misma cita", () => {
    expect(parseLessonText("> uno\n> dos\n>\n> tres")).toEqual([
      { kind: "quote", paragraphs: [[[t("uno")], [t("dos")]], [[t("tres")]]] },
    ]);
  });

  it("un > solo al comienzo o al final no crea párrafos de cita vacíos (queda como texto)", () => {
    expect(parseLessonText(">\n> a\n>")).toEqual([
      { kind: "paragraph", lines: [[t(">")]] },
      { kind: "quote", paragraphs: [[[t("a")]]] },
      { kind: "paragraph", lines: [[t(">")]] },
    ]);
  });
});

// T-124 ronda 2
describe("línea > sola: separador solo dentro de una cita (D2)", () => {
  it("sin cita abierta se dibuja el > literal, como antes", () => {
    expect(parseLessonText("a\n>\nb")).toEqual([{ kind: "paragraph", lines: [[t("a")], [t(">")], [t("b")]] }]);
    expect(parseLessonText(">")).toEqual([{ kind: "paragraph", lines: [[t(">")]] }]);
    expect(parseLessonText("> ")).toEqual([{ kind: "paragraph", lines: [[t(">")]] }]);
    expect(parseLessonText(">\n> a")).toEqual([
      { kind: "paragraph", lines: [[t(">")]] },
      { kind: "quote", paragraphs: [[[t("a")]]] },
    ]);
  });

  it("al final de una cita el > no desaparece", () => {
    expect(parseLessonText("> a\n>")).toEqual([
      { kind: "quote", paragraphs: [[[t("a")]]] },
      { kind: "paragraph", lines: [[t(">")]] },
    ]);
    expect(parseLessonText("> a\n>\nb")).toEqual([
      { kind: "quote", paragraphs: [[[t("a")]]] },
      { kind: "paragraph", lines: [[t(">")], [t("b")]] },
    ]);
  });

  it("entre dos líneas de cita sigue separando párrafos", () => {
    expect(parseLessonText("> a\n>\n> b")).toEqual([{ kind: "quote", paragraphs: [[[t("a")]], [[t("b")]]] }]);
  });
});

describe("separador invisible U+200B (D5): el intérprete lo consume y no lo dibuja", () => {
  const Z = String.fromCharCode(0x200b);
  it("corta corridas de asteriscos y no deja rastro en el texto", () => {
    expect(parseInline(`**a**${Z}*b*`)).toEqual([
      { kind: "strong", children: [t("a")] },
      { kind: "em", children: [t("b")] },
    ]);
    expect(JSON.stringify(parseInline(`hola ${Z}**x**${Z}*y*${Z} fin`))).not.toContain(Z);
  });
});

describe("cierres de negrita con cursivas adentro (D4)", () => {
  const strong = (...children: unknown[]) => ({ kind: "strong", children });
  const em = (...children: unknown[]) => ({ kind: "em", children });
  it("dos cursivas dentro de una negrita y corrida de 3 al final", () => {
    expect(parseInline("**a *b* c *d***")).toEqual([strong(t("a "), em(t("b")), t(" c "), em(t("d")))]);
    expect(parseInline("**a *b* c***d*")).toEqual([strong(t("a "), em(t("b")), t(" c")), em(t("d"))]);
    expect(parseInline("**a *b* *c* *d***")).toEqual([strong(t("a "), em(t("b")), t(" "), em(t("c")), t(" "), em(t("d")))]);
  });
});

describe("listas numeradas de varios dígitos (D4)", () => {
  it("100. y 123456789. son listas; 1234567890. no", () => {
    expect(parseLessonText("100. a\n101. b")).toEqual([{ kind: "ol", start: 100, items: [[t("a")], [t("b")]] }]);
    expect(parseLessonText("123456789. a")).toEqual([{ kind: "ol", start: 123456789, items: [[t("a")]] }]);
    expect(parseLessonText("1234567890. a")).toEqual([{ kind: "paragraph", lines: [[t("1234567890. a")]] }]);
    expect(parseLessonText("100\\. a")).toEqual([{ kind: "paragraph", lines: [[t("100. a")]] }]);
  });
});
