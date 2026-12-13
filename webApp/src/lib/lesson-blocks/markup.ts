// Texto de una lección (diseño §9): un subconjunto chico de marcas, sin enlaces, HTML ni imágenes.
// El intérprete devuelve un árbol de datos; `render.tsx` lo pasa a nodos de React. Lo que no se
// reconoce queda como texto, así que nada de lo que escriba la docente llega como HTML.

export type Inline =
  | { kind: "text"; text: string }
  | { kind: "strong"; children: Inline[] }
  | { kind: "em"; children: Inline[] };

export type TextNode =
  | { kind: "heading"; children: Inline[] }
  | { kind: "paragraph"; lines: Inline[][] }
  | { kind: "ul"; items: Inline[][] }
  | { kind: "ol"; start: number; items: Inline[][] }
  | { kind: "quote"; lines: Inline[][] };

export function parseInline(s: string): Inline[] {
  const out: Inline[] = [];
  let buf = "";
  const flush = () => {
    if (buf) out.push({ kind: "text", text: buf });
    buf = "";
  };
  let i = 0;
  while (i < s.length) {
    if (s.startsWith("**", i)) {
      const end = s.indexOf("**", i + 2);
      if (end > i + 2) {
        flush();
        out.push({ kind: "strong", children: parseInline(s.slice(i + 2, end)) });
        i = end + 2;
      } else {
        buf += "**";
        i += 2;
      }
      continue;
    }
    if (s[i] === "*") {
      // El cierre es el próximo `*` suelto: los `**` del medio son negrita dentro de la cursiva.
      let end = s.indexOf("*", i + 1);
      while (end !== -1 && s.startsWith("**", end)) end = s.indexOf("*", end + 2);
      if (end > i + 1) {
        flush();
        out.push({ kind: "em", children: parseInline(s.slice(i + 1, end)) });
        i = end + 1;
      } else {
        buf += "*";
        i += 1;
      }
      continue;
    }
    buf += s[i];
    i += 1;
  }
  flush();
  return out;
}

type LineKind = { kind: "heading" | "ul" | "quote" | "paragraph"; text: string } | { kind: "ol"; text: string; n: number };

const OL_RE = /^(\d{1,9})\. (.*)$/;

function classify(line: string): LineKind {
  if (line.startsWith("## ")) return { kind: "heading", text: line.slice(3) };
  if (line.startsWith("- ")) return { kind: "ul", text: line.slice(2) };
  if (line.startsWith("> ")) return { kind: "quote", text: line.slice(2) };
  const ol = OL_RE.exec(line);
  if (ol) return { kind: "ol", text: ol[2], n: Number(ol[1]) };
  return { kind: "paragraph", text: line };
}

export function parseLessonText(src: string): TextNode[] {
  const nodes: TextNode[] = [];
  let current: TextNode | null = null;
  const close = () => {
    if (current) nodes.push(current);
    current = null;
  };

  for (const raw of src.replace(/\r\n?/g, "\n").split("\n")) {
    if (raw.trim() === "") {
      close();
      continue;
    }
    const line = classify(raw.trimEnd());
    const inline = parseInline(line.text);
    const open = current as TextNode | null;
    if (line.kind === "heading") {
      close();
      nodes.push({ kind: "heading", children: inline });
    } else if (line.kind === "ul") {
      if (open?.kind === "ul") open.items.push(inline);
      else {
        close();
        current = { kind: "ul", items: [inline] };
      }
    } else if (line.kind === "ol") {
      if (open?.kind === "ol") open.items.push(inline);
      else {
        close();
        current = { kind: "ol", start: line.n, items: [inline] };
      }
    } else if (line.kind === "quote") {
      if (open?.kind === "quote") open.lines.push(inline);
      else {
        close();
        current = { kind: "quote", lines: [inline] };
      }
    } else {
      if (open?.kind === "paragraph") open.lines.push(inline);
      else {
        close();
        current = { kind: "paragraph", lines: [inline] };
      }
    }
  }
  close();
  return nodes;
}
