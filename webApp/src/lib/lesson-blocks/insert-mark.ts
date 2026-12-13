// Botones de la barra del bloque de texto (diseño §9): insertan las mismas marcas que lee `markup.ts`.

export type Mark = "heading" | "bold" | "italic" | "list" | "ordered" | "quote";

export interface MarkResult {
  value: string;
  selStart: number;
  selEnd: number;
}

const WRAP: Partial<Record<Mark, string>> = { bold: "**", italic: "*" };
const PLACEHOLDER = "texto";

function linePrefix(mark: Mark, n: number): string {
  if (mark === "heading") return "## ";
  if (mark === "list") return "- ";
  if (mark === "ordered") return `${n}. `;
  return "> ";
}

const ANY_PREFIX = /^(## |- |> |\d{1,9}\. )/;

export function insertMark(value: string, selStart: number, selEnd: number, mark: Mark): MarkResult {
  const start = Math.max(0, Math.min(selStart, value.length));
  const end = Math.max(start, Math.min(selEnd, value.length));
  const wrap = WRAP[mark];

  if (wrap) {
    const inner = value.slice(start, end) || PLACEHOLDER;
    const next = value.slice(0, start) + wrap + inner + wrap + value.slice(end);
    return { value: next, selStart: start + wrap.length, selEnd: start + wrap.length + inner.length };
  }

  const from = value.lastIndexOf("\n", start - 1) + 1;
  const toBreak = value.indexOf("\n", end);
  const to = toBreak === -1 ? value.length : toBreak;
  const lines = value.slice(from, to).split("\n");
  const marked = lines
    .map((line, i) => {
      const wanted = linePrefix(mark, i + 1);
      if (line.startsWith(wanted)) return line;
      return wanted + line.replace(ANY_PREFIX, "");
    })
    .join("\n");
  const next = value.slice(0, from) + marked + value.slice(to);
  return { value: next, selStart: from, selEnd: from + marked.length };
}
