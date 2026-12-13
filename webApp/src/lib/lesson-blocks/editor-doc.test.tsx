import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { docToMarkup, markupToDoc, type DocNode } from "./editor-doc";
import { parseLessonText, type Inline, type TextNode } from "./markup";
import { LessonText } from "./render";

const ZWSP = String.fromCharCode(0x200b);
const NBSP = String.fromCharCode(0xa0);
const doc = (...content: DocNode[]): DocNode => ({ type: "doc", content });
const text = (t: string, ...marks: string[]): DocNode => ({ type: "text", text: t, ...(marks.length ? { marks: marks.map((type) => ({ type })) } : {}) });
const p = (...content: DocNode[]): DocNode => ({ type: "paragraph", content });
const br = (): DocNode => ({ type: "hardBreak" });
const h = (...content: DocNode[]): DocNode => ({ type: "heading", attrs: { level: 2 }, content });
const ul = (...items: DocNode[][]): DocNode => ({ type: "bulletList", content: items.map((c) => ({ type: "listItem", content: [p(...c)] })) });
const ol = (start: number, ...items: DocNode[][]): DocNode => ({ type: "orderedList", attrs: { start }, content: items.map((c) => ({ type: "listItem", content: [p(...c)] })) });
const quote = (...paras: DocNode[][]): DocNode => ({ type: "blockquote", content: paras.map((c) => p(...c)) });

describe("markupToDoc: lo guardado se abre tal cual lo dibuja la alumna", () => {
  it("cada construcción de §9", () => {
    expect(markupToDoc("## T\n\nuna **fuerte** y *suave*\nsigue\n\n- a\n- b\n\n3. c\n\n> q1\n>\n> q2")).toEqual(
      doc(
        h(text("T")),
        p(text("una "), text("fuerte", "bold"), text(" y "), text("suave", "italic"), br(), text("sigue")),
        ul([text("a")], [text("b")]),
        ol(3, [text("c")]),
        quote([text("q1")], [text("q2")]),
      ),
    );
  });

  it("negrita y cursiva juntas llevan las dos marcas", () => {
    expect(markupToDoc("***a***")).toEqual(doc(p(text("a", "bold", "italic"))));
  });

  it("vacío: un párrafo vacío", () => {
    expect(markupToDoc("")).toEqual(doc({ type: "paragraph" }));
    expect(markupToDoc("  \n\n")).toEqual(doc({ type: "paragraph" }));
  });
});

// Texto ya guardado en el formato anterior (sin escapes) y lo que la docente escribe a mano.
const STABLE = [
  "## Título",
  "Texto con **negrita** y *cursiva*",
  "**a *b***",
  "***a* b**",
  "***a***",
  "**a***b*",
  "*a***b**",
  "*a **b***",
  "línea\nsiguiente",
  "- a\n- **b**\n- *c*",
  "3. tres\n4. cuatro",
  "> a\n> b\n>\n> c",
  "uno\n\n- lista\n\n2. num\n\n> cita\n\n## Otro",
  "\\- literal",
  "\\## literal",
  "\\> literal",
  "1\\. literal",
  "5 \\* 3 \\* 2",
  "a \\\\ b",
  "snake_case y _guion_ y 2 * 3",
  "texto con <b>html</b> y [link](x) literal",
];

describe("serialize(parse(md)) es estable", () => {
  it.each(STABLE)("%j", (md) => {
    const once = docToMarkup(markupToDoc(md));
    expect(docToMarkup(markupToDoc(once))).toBe(once);
  });

  // El anidado puede cambiar (cursiva por fuera o por dentro); lo que se ve, carácter por carácter, no.
  it.each(STABLE)("%j se ve igual después de pasar por el editor", (md) => {
    const back = docToMarkup(markupToDoc(md));
    expect(visible(parseLessonText(back))).toEqual(visible(parseLessonText(md)));
  });

  it("lo ya canónico queda idéntico", () => {
    for (const md of ["## Título", "Texto con **negrita** y *cursiva*", "- a\n- b", "3. tres\n4. cuatro", "> a\n>\n> b", "\\- literal", "1\\. literal", "a\nb"]) {
      expect(docToMarkup(markupToDoc(md))).toBe(md);
    }
  });

  it("guardados viejos: numeración, espacios y saltos se normalizan sin cambiar lo que se ve", () => {
    expect(docToMarkup(markupToDoc("1. a\n1. b"))).toBe("1. a\n2. b");
    expect(docToMarkup(markupToDoc("a  b \r\n\r\n\r\nc"))).toBe("a b\n\nc");
  });
});

describe("docToMarkup: lo que escribe la docente", () => {
  it("literales al comienzo de línea se escapan para que la alumna los vea literales", () => {
    const cases: [string, string][] = [
      ["- no", "\\- no"],
      ["## no", "\\## no"],
      ["> no", "\\> no"],
      ["1. no", "1\\. no"],
      ["* no", "\\* no"],
      ["_ no_", "_ no_"],
      ["a * b _ c # d > e - f 1. g", "a \\* b _ c # d > e - f 1. g"],
    ];
    for (const [typed, saved] of cases) {
      expect(docToMarkup(doc(p(text(typed))))).toBe(saved);
      expect(renderToStaticMarkup(<LessonText body={saved} />)).toContain(`<p>${typed.replace(/>/g, "&gt;")}</p>`);
    }
  });

  it("una barra invertida también se escapa", () => {
    expect(docToMarkup(doc(p(text("a\\*b"))))).toBe("a\\\\\\*b");
  });

  it("cada línea de un párrafo con salto se escapa, no solo la primera", () => {
    expect(docToMarkup(doc(p(text("a"), br(), text("- b"))))).toBe("a\n\\- b");
  });

  it("saltos de línea en título, ítem y cita-vacía no rompen el bloque", () => {
    expect(docToMarkup(doc(h(text("a"), br(), text("b"))))).toBe("## a b");
    expect(docToMarkup(doc(ul([text("a"), br(), text("b")])))).toBe("- a b");
    expect(docToMarkup(doc(p(text("a"), br(), br(), text("b"))))).toBe("a\nb");
  });

  it("descarta párrafos, ítems y títulos vacíos; nbsp y espacios dobles se colapsan", () => {
    expect(docToMarkup(doc(p(), p(text(`  a${NBSP}${NBSP} b `)), h(), ul([], [text("x")]), p(text(" "))))).toBe("a b\n\n- x");
    expect(docToMarkup(doc(p()))).toBe("");
  });

  it("lista numerada: arranca en su número y cuenta de a uno", () => {
    expect(docToMarkup(doc(ol(7, [text("a")], [text("b")])))).toBe("7. a\n8. b");
  });

  it("listas anidadas se aplanan", () => {
    const nested: DocNode = { type: "bulletList", content: [{ type: "listItem", content: [p(text("a")), ul([text("b")])] }] };
    expect(docToMarkup(doc(nested))).toBe("- a\n- b");
  });

  it("dos listas seguidas del mismo tipo siguen siendo dos", () => {
    expect(parseLessonText(docToMarkup(doc(ul([text("a")]), ul([text("b")]))))).toHaveLength(2);
  });

  it("marcas pegadas que el intérprete no distinguiría llevan un separador invisible", () => {
    const d = doc(p(text("a ", "bold"), text("b", "bold", "italic"), text("c", "italic"), text("d", "bold")));
    const md = docToMarkup(d);
    expect(chars(parseLessonText(md))).toEqual([
      ...mk("a ", true, false), ...mk("b", true, true), ...mk("c", false, true), ...mk("d", true, false),
    ]);
  });
});

// ---------- Propiedad: para documentos al azar, la alumna ve exactamente lo que había en el editor.
type Ch = { ch: string; b: boolean; i: boolean };
const mk = (s: string, b: boolean, i: boolean): Ch[] => [...s].map((ch) => ({ ch, b, i }));

function flatten(nodes: Inline[], b = false, i = false): Ch[] {
  return nodes.flatMap((n) => {
    if (n.kind === "text") return mk(n.text, b, i);
    return flatten(n.children, b || n.kind === "strong", i || n.kind === "em");
  });
}

const chars = (tree: TextNode[]): Ch[] => visible(tree).flatMap((v) => v.lines.flat());

// Qué se ve: bloques y, por línea, cada carácter con su formato. El separador invisible no cuenta.
type Visible = { kind: string; start?: number; lines: Ch[][] };
function visible(tree: TextNode[]): Visible[] {
  const clean = (cs: Ch[]) => cs.filter((c) => c.ch !== ZWSP);
  return tree.map((n): Visible => {
    if (n.kind === "heading") return { kind: "heading", lines: [clean(flatten(n.children))] };
    if (n.kind === "paragraph") return { kind: "paragraph", lines: n.lines.map((l) => clean(flatten(l))) };
    if (n.kind === "ul") return { kind: "ul", lines: n.items.map((l) => clean(flatten(l))) };
    if (n.kind === "ol") return { kind: "ol", start: n.start, lines: n.items.map((l) => clean(flatten(l))) };
    return { kind: "quote", lines: n.paragraphs.flatMap((pp, k) => [...(k ? [[{ ch: "¶", b: false, i: false }]] : []), ...pp.map((l) => clean(flatten(l)))]) };
  });
}

function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PIECES = ["hola", "mundo", "*", "**", "_", "#", "## ", "> ", ">", "- ", "-", "1. ", "1.", "  ", " ", NBSP, "\\", "\\*", "a*b", "ñ", "[l](u)", "<b>", "x"];

function randomDoc(r: () => number, allowBreaks = true): DocNode {
  const pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)];
  const inline = (breaks: boolean): DocNode[] => {
    const out: DocNode[] = [];
    const n = 1 + Math.floor(r() * 5);
    for (let k = 0; k < n; k++) {
      if (breaks && r() < 0.15) out.push(br());
      const marks = [r() < 0.4 && "bold", r() < 0.4 && "italic"].filter(Boolean) as string[];
      out.push(text(pick(PIECES) + (r() < 0.5 ? pick(PIECES) : ""), ...marks));
    }
    return out;
  };
  const blocks: DocNode[] = [];
  const n = 1 + Math.floor(r() * 5);
  for (let k = 0; k < n; k++) {
    const kind = Math.floor(r() * 5);
    if (kind === 0) blocks.push(p(...inline(allowBreaks)));
    else if (kind === 1) blocks.push(h(...inline(false)));
    else if (kind === 2) blocks.push(ul(...Array.from({ length: 1 + Math.floor(r() * 3) }, () => inline(false))));
    else if (kind === 3) blocks.push(ol(Math.floor(r() * 9), ...Array.from({ length: 1 + Math.floor(r() * 3) }, () => inline(false))));
    else blocks.push(quote(...Array.from({ length: 1 + Math.floor(r() * 3) }, () => inline(allowBreaks))));
  }
  return doc(...blocks);
}

// Lo esperado, calculado sin pasar por el serializador: espacios colapsados, bordes recortados, vacíos fuera.
function expected(d: DocNode): Visible[] {
  const lineChars = (nodes: DocNode[], breakAsSpace: boolean): Ch[][] => {
    const lines: Ch[][] = [[]];
    for (const n of nodes) {
      if (n.type === "hardBreak") {
        if (breakAsSpace) lines[0].push(...mk(" ", false, false));
        else lines.push([]);
      } else {
        const marks = (n.marks ?? []).map((m) => m.type);
        lines[lines.length - 1].push(...mk(n.text!.split(NBSP).join(" "), marks.includes("bold"), marks.includes("italic")));
      }
    }
    return lines
      .map((l) => {
        const out: Ch[] = [];
        for (const c of l) if (!(c.ch === " " && (out.length === 0 || out[out.length - 1].ch === " "))) out.push(c);
        while (out.length && out[out.length - 1].ch === " ") out.pop();
        return out;
      })
      .filter((l) => l.length);
  };
  const out: Visible[] = [];
  for (const b of d.content!) {
    if (b.type === "paragraph") {
      const lines = lineChars(b.content ?? [], false);
      if (lines.length) out.push({ kind: "paragraph", lines });
    } else if (b.type === "heading") {
      const lines = lineChars(b.content ?? [], true);
      if (lines.length) out.push({ kind: "heading", lines });
    } else if (b.type === "bulletList" || b.type === "orderedList") {
      const lines = b.content!.flatMap((li) => lineChars(li.content![0].content ?? [], true));
      if (lines.length) out.push(b.type === "bulletList" ? { kind: "ul", lines } : { kind: "ol", start: Number(b.attrs!.start), lines });
    } else {
      const paras = b.content!.map((pp) => lineChars(pp.content ?? [], false)).filter((l) => l.length);
      const lines = paras.flatMap((l, k) => [...(k ? [[{ ch: "¶", b: false, i: false }]] : []), ...l]);
      if (lines.length) out.push({ kind: "quote", lines });
    }
  }
  return out;
}

describe("propiedad: la alumna ve lo que había en el editor (semilla fija)", () => {
  it("800 documentos al azar", () => {
    const r = rng(20261213);
    for (let k = 0; k < 800; k++) {
      const d = randomDoc(r);
      const md = docToMarkup(d);
      expect(visible(parseLessonText(md)), `doc ${k}: ${JSON.stringify(md)}`).toEqual(expected(d));
      // segunda pasada estable y el editor vuelve a abrir el mismo texto
      expect(docToMarkup(markupToDoc(md)), `estable ${k}`).toBe(md);
    }
  });

  it("combinaciones de marcas pegadas, todas", () => {
    const r = rng(7);
    for (let k = 0; k < 800; k++) {
      const n = 2 + Math.floor(r() * 5);
      const parts = Array.from({ length: n }, () => text(["a", "b c", "d "][Math.floor(r() * 3)], ...[r() < 0.5 && "bold", r() < 0.5 && "italic"].filter(Boolean) as string[]));
      const d = doc(p(...parts));
      const md = docToMarkup(d);
      expect(visible(parseLessonText(md)), `${k}: ${JSON.stringify(md)}`).toEqual(expected(d));
    }
  });
});

// ---------- T-124 ronda 2
describe("numeración de varios dígitos (D4)", () => {
  it("el literal 100. al comienzo se escapa y se ve literal", () => {
    expect(docToMarkup(doc(p(text("100. no"))))).toBe("100\\. no");
    expect(docToMarkup(doc(p(text("123456789. no"))))).toBe("123456789\\. no");
    expect(renderToStaticMarkup(<LessonText body={docToMarkup(doc(p(text("100. no"))))} />)).toContain("<p>100. no</p>");
  });

  it("una lista numerada que empieza en 5000 sigue contando; en el tope cabe, pasado el tope vuelve a 1", () => {
    expect(docToMarkup(doc(ol(5000, [text("a")], [text("b")])))).toBe("5000. a\n5001. b");
    expect(docToMarkup(doc(ol(999_999_990, [text("a")])))).toBe("999999990. a");
    expect(docToMarkup(doc(ol(999_999_999, [text("a")], [text("b")])))).toBe("1. a\n2. b");
    expect(docToMarkup(doc(ol(-3, [text("a")])))).toBe("1. a");
  });
});

describe("listas anidadas se aplanan, en orden (D4)", () => {
  it("ítem, sublista de dos y otro ítem", () => {
    const nested: DocNode = {
      type: "bulletList",
      content: [
        { type: "listItem", content: [p(text("a")), ul([text("b")], [text("c")])] },
        { type: "listItem", content: [p(text("d"))] },
      ],
    };
    expect(docToMarkup(doc(nested))).toBe("- a\n- b\n- c\n- d");
  });
});

describe("el separador invisible no llega a la alumna (D5)", () => {
  it("negrita, negrita+cursiva, cursiva, normal: se ve igual y sin U+200B en el HTML", () => {
    const d = doc(p(text("Hola "), text("negrita ", "bold"), text("ambas", "bold", "italic"), text("solo cursiva", "italic"), text(" fin")));
    const md = docToMarkup(d);
    expect(md).toContain(ZWSP);
    const html = renderToStaticMarkup(<LessonText body={md} />);
    expect(html).not.toContain(ZWSP);
    expect(visible(parseLessonText(md))).toEqual(expected(d));
  });
});

describe("la emisión con separador siempre se lee bien (sin último recurso de texto plano)", () => {
  // Las marcas son lo único que puede confundir al intérprete (el texto se escapa): se prueban todas las
  // secuencias de hasta 7 tramos entre {normal, negrita, cursiva, ambas}.
  it("16 384 secuencias de 7 tramos y todas las más cortas", () => {
    const combos = [[], ["bold"], ["italic"], ["bold", "italic"]];
    for (let len = 1; len <= 7; len++) {
      for (let n = 0; n < 4 ** len; n++) {
        const parts = Array.from({ length: len }, (_, k) => text("x", ...combos[Math.floor(n / 4 ** k) % 4]));
        const d = doc(p(...parts));
        const md = docToMarkup(d);
        const got = visible(parseLessonText(md));
        if (JSON.stringify(got) !== JSON.stringify(expected(d))) throw new Error(`${len}/${n}: ${md}`);
        if (md.includes("\\*")) throw new Error(`cayó en texto plano: ${md}`);
      }
    }
  });
});
