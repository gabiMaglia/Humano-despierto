import type { ReactNode } from "react";
import { parseLessonText, type Inline } from "./markup";

// Mismo render para la vista previa del editor y para la vista del alumno (pieza 4). Todo pasa por
// JSX: React escapa el texto, así que lo que no es marca se ve tal cual se escribió.

function inline(nodes: Inline[]): ReactNode[] {
  return nodes.map((n, i) => {
    if (n.kind === "text") return n.text;
    if (n.kind === "strong") return <strong key={i}>{inline(n.children)}</strong>;
    return <em key={i}>{inline(n.children)}</em>;
  });
}

function lines(rows: Inline[][]): ReactNode[] {
  return rows.flatMap((row, i) => (i === 0 ? inline(row) : [<br key={`br${i}`} />, ...inline(row)]));
}

export function LessonText({ body }: { body: string }) {
  const nodes = parseLessonText(body);
  if (nodes.length === 0) return null;
  return (
    <div className="space-y-4 text-tinta leading-relaxed [overflow-wrap:anywhere]">
      {nodes.map((n, i) => {
        if (n.kind === "heading") return <h3 key={i} className="text-lg font-semibold text-bosque">{inline(n.children)}</h3>;
        if (n.kind === "paragraph") return <p key={i}>{lines(n.lines)}</p>;
        if (n.kind === "ul")
          return (
            <ul key={i} className="list-disc space-y-1 pl-6">
              {n.items.map((it, j) => <li key={j}>{inline(it)}</li>)}
            </ul>
          );
        if (n.kind === "ol")
          return (
            <ol key={i} start={n.start} className="list-decimal space-y-1 pl-6">
              {n.items.map((it, j) => <li key={j}>{inline(it)}</li>)}
            </ol>
          );
        return (
          <blockquote key={i} className="space-y-2 border-l-4 border-salvia pl-4 italic">
            {n.paragraphs.length === 1 ? lines(n.paragraphs[0]) : n.paragraphs.map((p, j) => <p key={j}>{lines(p)}</p>)}
          </blockquote>
        );
      })}
    </div>
  );
}
