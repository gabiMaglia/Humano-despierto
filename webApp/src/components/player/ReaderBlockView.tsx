import { buttonClass } from "@/components/atoms/Button";
import Icon from "@/components/atoms/Icon";
import SignedImage from "@/components/atoms/SignedImage";
import { LessonText } from "@/lib/lesson-blocks/render";
import { LESSON_READER } from "@/content/lesson-reader";
import type { ReaderBlock } from "@/lib/lesson-blocks/reader";

type FileOrTextBlock = Exclude<ReaderBlock, { type: "video" }>;

// Sin estado: sirve igual desde un Server Component. La imagen y el PDF solo llevan la ruta
// autorizada (ADR-019); ninguna URL de Storage ni `file_path` llegan acá.
export default function ReaderBlockView({ block }: { block: FileOrTextBlock }) {
  if (block.type === "text") return <LessonText body={block.body} />;

  if (block.type === "image") {
    return (
      <figure className="space-y-2">
        <SignedImage src={block.src} alt={block.alt} className="h-auto w-full rounded-md border border-linea" />
        {block.caption && <figcaption className="text-sm text-suave">{block.caption}</figcaption>}
      </figure>
    );
  }

  return (
    <div className="tarjeta flex flex-wrap items-center gap-4 p-4">
      <Icon name="file" className="h-6 w-6 flex-none text-musgo" />
      <div className="min-w-0 flex-1">
        <p className="break-words text-base font-semibold text-bosque">{block.name}</p>
        {block.sizeLabel && <p className="text-sm text-suave">PDF · {block.sizeLabel}</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        {/* Enlace común: una ruta que redirige no se precarga ni se navega como página. */}
        <a href={block.openHref} target="_blank" rel="noopener noreferrer" className={buttonClass({ size: "sm" })}>
          {LESSON_READER.openPdf}
        </a>
        {block.downloadHref && (
          <a href={block.downloadHref} className={buttonClass({ variant: "outline", size: "sm" })}>
            {LESSON_READER.downloadPdf}
          </a>
        )}
      </div>
    </div>
  );
}
