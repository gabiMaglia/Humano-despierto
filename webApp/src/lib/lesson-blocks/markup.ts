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
  | { kind: "quote"; paragraphs: Inline[][][] };

// Un carácter ya leído: `lit` es un escape con barra invertida y nunca abre ni cierra una marca.
interface Tok {
  c: string;
  lit: boolean;
}

const ESCAPABLE = "\\*#>-.";

function tokenize(s: string): Tok[] {
  const toks: Tok[] = [];
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "\\" && i + 1 < s.length && ESCAPABLE.includes(s[i + 1])) {
      toks.push({ c: s[i + 1], lit: true });
      i += 1;
    } else toks.push({ c: s[i], lit: false });
  }
  return toks;
}

const isStar = (t: Tok | undefined) => t !== undefined && !t.lit && t.c === "*";

function runLen(toks: Tok[], p: number): number {
  let n = 0;
  while (isStar(toks[p + n])) n += 1;
  return n;
}

// Cierre de una negrita: dos `*` que no pertenezcan a una cursiva abierta adentro. En una corrida de
// 3 o más, si hay una cursiva abierta el primer `*` la cierra y los dos últimos cierran la negrita.
function findStrongEnd(toks: Tok[], from: number): number {
  let inEm = false;
  for (let p = from; p < toks.length; ) {
    if (!isStar(toks[p])) {
      p += 1;
      continue;
    }
    const r = runLen(toks, p);
    if (r === 1) {
      inEm = !inEm;
      p += 1;
      continue;
    }
    return inEm && r >= 3 ? p + r - 2 : p;
  }
  return -1;
}

// Cierre de una cursiva: el próximo `*` suelto. Un par `**` del medio es una negrita adentro; en una
// corrida de 3 o más cierra la cursiva el primer `*`, salvo que haya una negrita abierta (entonces
// los dos primeros la cierran y el tercero cierra la cursiva).
function findEmEnd(toks: Tok[], from: number): number {
  let inStrong = false;
  for (let p = from; p < toks.length; ) {
    if (!isStar(toks[p])) {
      p += 1;
      continue;
    }
    const r = runLen(toks, p);
    if (!inStrong) {
      if (r !== 2) return p;
      inStrong = true;
      p += 2;
    } else if (r === 1) return p;
    else if (r === 2) {
      inStrong = false;
      p += 2;
    } else return p + 2;
  }
  return -1;
}

function parseToks(toks: Tok[]): Inline[] {
  const out: Inline[] = [];
  let buf = "";
  const flush = () => {
    if (buf) out.push({ kind: "text", text: buf });
    buf = "";
  };
  let i = 0;
  while (i < toks.length) {
    if (isStar(toks[i]) && isStar(toks[i + 1])) {
      const end = findStrongEnd(toks, i + 2);
      if (end > i + 2) {
        flush();
        out.push({ kind: "strong", children: parseToks(toks.slice(i + 2, end)) });
        i = end + 2;
      } else {
        buf += "**";
        i += 2;
      }
    } else if (isStar(toks[i])) {
      const end = findEmEnd(toks, i + 1);
      if (end > i + 1) {
        flush();
        out.push({ kind: "em", children: parseToks(toks.slice(i + 1, end)) });
        i = end + 1;
      } else {
        buf += "*";
        i += 1;
      }
    } else {
      buf += toks[i].c;
      i += 1;
    }
  }
  flush();
  return out;
}

export function parseInline(s: string): Inline[] {
  return parseToks(tokenize(s));
}

type LineKind = { kind: "heading" | "ul" | "quote" | "paragraph"; text: string; sep?: boolean } | { kind: "ol"; text: string; n: number };

const OL_RE = /^(\d{1,9})\. (.*)$/;

function classify(line: string): LineKind {
  if (line.startsWith("## ")) return { kind: "heading", text: line.slice(3) };
  if (line.startsWith("- ")) return { kind: "ul", text: line.slice(2) };
  if (line.startsWith("> ")) return { kind: "quote", text: line.slice(2) };
  if (line === ">") return { kind: "quote", text: "", sep: true };
  const ol = OL_RE.exec(line);
  if (ol) return { kind: "ol", text: ol[2], n: Number(ol[1]) };
  return { kind: "paragraph", text: line };
}

export function parseLessonText(src: string): TextNode[] {
  const nodes: TextNode[] = [];
  let newQuotePara = false;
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
      // Un `>` solo separa párrafos dentro de la cita; sin cita abierta corta el bloque y nada más.
      if (line.sep) {
        if (open?.kind === "quote") newQuotePara = true;
        else close();
      } else if (open?.kind === "quote") {
        if (newQuotePara) open.paragraphs.push([inline]);
        else open.paragraphs[open.paragraphs.length - 1].push(inline);
        newQuotePara = false;
      } else {
        close();
        current = { kind: "quote", paragraphs: [[inline]] };
        newQuotePara = false;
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
