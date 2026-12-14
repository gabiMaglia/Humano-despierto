import { parseInline, parseLessonText, type Inline } from "./markup";

// Puente entre el editor visual (JSON de Tiptap/ProseMirror) y el texto guardado (diseño §9, T-124).
// El intérprete de `markup.ts` es la única definición del formato: se lee con él y todo lo que se
// escribe se vuelve a interpretar y se compara antes de aceptarlo, así el editor y la alumna ven lo mismo.

export interface DocNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: DocNode[];
  text?: string;
  marks?: { type: string }[];
}

// ---------- texto guardado -> documento del editor

function inlineNodes(nodes: Inline[], bold = false, italic = false): DocNode[] {
  return nodes.flatMap((n): DocNode[] => {
    if (n.kind !== "text") return inlineNodes(n.children, bold || n.kind === "strong", italic || n.kind === "em");
    if (!n.text) return [];
    const marks = [...(bold ? [{ type: "bold" }] : []), ...(italic ? [{ type: "italic" }] : [])];
    return [{ type: "text", text: n.text, ...(marks.length && { marks }) }];
  });
}

function withBreaks(rows: Inline[][]): DocNode[] {
  return rows.flatMap((row, i) => [...(i ? [{ type: "hardBreak" }] : []), ...inlineNodes(row)]);
}

const para = (content: DocNode[]): DocNode => (content.length ? { type: "paragraph", content } : { type: "paragraph" });
const item = (row: Inline[]): DocNode => ({ type: "listItem", content: [para(inlineNodes(row))] });

export function markupToDoc(src: string): DocNode {
  const blocks = parseLessonText(src).map((n): DocNode => {
    if (n.kind === "heading") return { type: "heading", attrs: { level: 2 }, content: inlineNodes(n.children) };
    if (n.kind === "paragraph") return para(withBreaks(n.lines));
    if (n.kind === "ul") return { type: "bulletList", content: n.items.map(item) };
    if (n.kind === "ol") return { type: "orderedList", attrs: { start: n.start }, content: n.items.map(item) };
    return { type: "blockquote", content: n.paragraphs.map((rows) => para(withBreaks(rows))) };
  });
  return { type: "doc", content: blocks.length ? blocks : [{ type: "paragraph" }] };
}

// ---------- documento del editor -> texto guardado

interface Seg {
  text: string;
  bold: boolean;
  italic: boolean;
}

const ZWSP = String.fromCharCode(0x200b);

function segmentLines(content: DocNode[] | undefined, breakAsSpace: boolean): Seg[][] {
  const lines: Seg[][] = [[]];
  for (const n of content ?? []) {
    if (n.type === "hardBreak") {
      if (breakAsSpace) lines[0].push({ text: " ", bold: false, italic: false });
      else lines.push([]);
    } else if (typeof n.text === "string") {
      const types = (n.marks ?? []).map((m) => m.type);
      lines[lines.length - 1].push({ text: n.text, bold: types.includes("bold"), italic: types.includes("italic") });
    }
  }
  return lines.map(tidy).filter((l) => l.length > 0);
}

// La alumna ve los espacios colapsados y sin los bordes de la línea: se guarda lo que se ve.
function tidy(line: Seg[]): Seg[] {
  const out: Seg[] = [];
  let lastSpace = true;
  for (const s of line) {
    let text = "";
    for (const ch of s.text.split(ZWSP).join("").replace(/\s/g, " ")) {
      if (ch === " " && lastSpace) continue;
      text += ch;
      lastSpace = ch === " ";
    }
    if (text) out.push({ ...s, text });
  }
  const last = out[out.length - 1];
  if (last) {
    last.text = last.text.replace(/ +$/, "");
    if (!last.text) out.pop();
  }
  return merge(out);
}

function merge(segs: Seg[]): Seg[] {
  const out: Seg[] = [];
  for (const s of segs) {
    const prev = out[out.length - 1];
    if (prev && prev.bold === s.bold && prev.italic === s.italic) prev.text += s.text;
    else out.push({ ...s });
  }
  return out;
}

const escapeText = (t: string) => t.replace(/[\\*]/g, "\\$&");

// Lo que lee el intérprete (que no dibuja el separador invisible), con el mismo formato por carácter.
function interpreted(markup: string): Seg[] {
  const out: Seg[] = [];
  const walk = (nodes: Inline[], bold: boolean, italic: boolean) => {
    for (const n of nodes) {
      if (n.kind === "text") out.push({ text: n.text, bold, italic });
      else walk(n.children, bold || n.kind === "strong", italic || n.kind === "em");
    }
  };
  walk(parseInline(markup), false, false);
  return merge(out.filter((s) => s.text));
}

const same = (a: Seg[], b: Seg[]) => JSON.stringify(a) === JSON.stringify(b);

// Negrita por fuera y cursiva por dentro; `sep` separa grupos pegados que el intérprete confundiría.
function emit(segs: Seg[], sep: string): string {
  const groups = <K extends "bold" | "italic">(list: Seg[], key: K) => {
    const out: { on: boolean; items: Seg[] }[] = [];
    for (const s of list) {
      const last = out[out.length - 1];
      if (last && last.on === s[key]) last.items.push(s);
      else out.push({ on: s[key], items: [s] });
    }
    return out;
  };
  const italics = (list: Seg[]) =>
    groups(list, "italic")
      .map((g) => (g.on ? `*${g.items.map((s) => escapeText(s.text)).join("")}*` : g.items.map((s) => escapeText(s.text)).join("")))
      .join(sep);
  return groups(segs, "bold")
    .map((g) => (g.on ? `**${italics(g.items)}**` : italics(g.items)))
    .join(sep);
}

// Un carácter que abriría título, lista o cita si quedara al comienzo de la línea.
function escapeLineStart(s: string): string {
  if (/^[#>-]/.test(s)) return `\\${s}`;
  return s.replace(/^(\d{1,9})\./, "$1\\.");
}

// Compacto si el intérprete lo lee bien; si no (negrita y cursiva que se tocan), con el separador invisible,
// que el intérprete consume y no dibuja. Con él toda secuencia de marcas se lee bien: lo prueba
// `editor-doc.test.tsx` con todas las de hasta 7 tramos, por eso no hay un tercer recurso.
function line(segs: Seg[], atLineStart: boolean): string {
  const compact = emit(segs, "");
  const out = same(interpreted(compact), segs) ? compact : emit(segs, ZWSP);
  return atLineStart ? escapeLineStart(out) : out;
}

function textblocks(node: DocNode): DocNode[] {
  if (node.type === "paragraph" || node.type === "heading" || node.type === "codeBlock") return [node];
  return (node.content ?? []).flatMap(textblocks);
}

function listItems(list: DocNode): Seg[][] {
  const out: Seg[][] = [];
  for (const li of list.content ?? []) {
    for (const child of li.content ?? []) {
      if (child.type === "bulletList" || child.type === "orderedList") out.push(...listItems(child));
      else out.push(...segmentLines(textblocks(child).flatMap((b) => b.content ?? []), true));
    }
  }
  return out.filter((l) => l.length > 0);
}

function startOf(list: DocNode): number {
  const n = Number(list.attrs?.start);
  return Number.isInteger(n) && n >= 0 && n <= 999_999_990 ? n : 1;
}

export function docToMarkup(doc: DocNode): string {
  const blocks: string[] = [];
  const visit = (node: DocNode) => {
    if (node.type === "heading") {
      const [l] = segmentLines(node.content, true);
      if (l) blocks.push(`## ${line(l, false)}`);
    } else if (node.type === "paragraph") {
      const lines = segmentLines(node.content, false);
      if (lines.length) blocks.push(lines.map((l) => line(l, true)).join("\n"));
    } else if (node.type === "bulletList") {
      const items = listItems(node);
      if (items.length) blocks.push(items.map((l) => `- ${line(l, false)}`).join("\n"));
    } else if (node.type === "orderedList") {
      const items = listItems(node);
      const start = startOf(node);
      if (items.length) blocks.push(items.map((l, i) => `${start + i}. ${line(l, false)}`).join("\n"));
    } else if (node.type === "blockquote") {
      const paras = textblocks(node)
        .map((b) => segmentLines(b.content, false))
        .filter((ls) => ls.length > 0);
      if (paras.length) blocks.push(paras.map((ls) => ls.map((l) => `> ${line(l, false)}`).join("\n")).join("\n>\n"));
    } else (node.content ?? []).forEach(visit);
  };
  (doc.content ?? []).forEach(visit);
  return blocks.join("\n\n");
}
