import { formatFileSize } from "./labels";

// Bloques tal como los ve la alumna. Nunca llevan `file_path`: los archivos salen por la ruta
// autorizada `/leccion/<id>/archivo/<bloque>` (ADR-019).

export interface ReaderBlockRow {
  id: string;
  position: number;
  type: "text" | "image" | "pdf" | "video";
  body: string | null;
  alt: string | null;
  caption: string | null;
  file_name: string | null;
  size_bytes: number | null;
  updated_at: string;
}

export type ReaderBlock =
  | { id: string; type: "text"; body: string }
  | { id: string; type: "image"; src: string; alt: string; caption: string | null }
  | { id: string; type: "pdf"; name: string; sizeLabel: string | null; openHref: string; downloadHref: string | null }
  | { id: string; type: "video" };

interface Options {
  lessonId: string;
  hasVideo: boolean;
  signedIn: boolean;
  downloadEnabled: boolean;
}

export function toReaderBlocks(rows: ReaderBlockRow[], o: Options): { blocks: ReaderBlock[]; lockedBlocks: number } {
  const blocks: ReaderBlock[] = [];
  let lockedBlocks = 0;
  const route = (id: string) => `/leccion/${o.lessonId}/archivo/${id}`;

  for (const r of [...rows].sort((a, b) => a.position - b.position)) {
    if (r.type === "text") {
      if (r.body && r.body.trim()) blocks.push({ id: r.id, type: "text", body: r.body });
    } else if (r.type === "video") {
      if (o.hasVideo) blocks.push({ id: r.id, type: "video" });
    } else if (r.size_bytes !== null) {
      if (!o.signedIn) {
        lockedBlocks++;
      } else if (r.type === "image") {
        if (r.alt) {
          // `?v=` cambia al reemplazar el archivo: el navegador no se queda con la imagen vieja.
          blocks.push({ id: r.id, type: "image", src: `${route(r.id)}?v=${encodeURIComponent(r.updated_at)}`, alt: r.alt, caption: r.caption });
        }
      } else {
        blocks.push({
          id: r.id,
          type: "pdf",
          name: r.file_name ?? "Documento PDF",
          sizeLabel: formatFileSize(r.size_bytes),
          openHref: route(r.id),
          downloadHref: o.downloadEnabled ? `${route(r.id)}?descargar=1` : null,
        });
      }
    }
  }

  // Defensa ante datos viejos (diseño §5.1): video sin bloque se trata como si fuera el primero.
  if (o.hasVideo && !blocks.some((b) => b.type === "video")) blocks.unshift({ id: "video", type: "video" });
  return { blocks, lockedBlocks };
}

export function splitLeadingVideo(blocks: ReaderBlock[]): { leadingVideo: boolean; rest: ReaderBlock[] } {
  const leadingVideo = blocks[0]?.type === "video";
  return { leadingVideo, rest: leadingVideo ? blocks.slice(1) : blocks };
}
