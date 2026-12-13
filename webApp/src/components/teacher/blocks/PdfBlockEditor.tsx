import { buttonClass } from "@/components/atoms/Button";
import { formatFileSize } from "@/lib/lesson-blocks/labels";
import FileUploadField from "./FileUploadField";
import { ownerFileHref } from "./fileRoute";
import type { TeacherBlockView } from "@/lib/server/lesson-blocks";

interface Props {
  courseId: string;
  lessonId: string;
  block: TeacherBlockView;
}

export default function PdfBlockEditor({ courseId, lessonId, block }: Props) {
  return (
    <div className="space-y-3">
      {block.hasFile ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md border border-linea bg-fondo px-4 py-3">
          <p className="min-w-0 flex-1 text-tinta [overflow-wrap:anywhere]">
            <span className="font-semibold">{block.fileName ?? "Documento PDF"}</span>
            {block.sizeBytes !== null && <span className="text-suave"> · {formatFileSize(block.sizeBytes)}</span>}
          </p>
          <a
            href={ownerFileHref(courseId, lessonId, block.id)}
            target="_blank"
            rel="noopener"
            className={buttonClass({ variant: "outline", size: "sm" })}
          >
            Abrir PDF
          </a>
        </div>
      ) : (
        <p className="text-sm text-suave">Todavía no subiste el PDF. Hasta 25 MB.</p>
      )}
      <FileUploadField courseId={courseId} blockId={block.id} blockType="pdf" label={block.hasFile ? "Cambiar archivo" : "Subir PDF"} />
    </div>
  );
}
