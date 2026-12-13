import VideoAttachForm from "@/components/teacher/VideoAttachForm";
import { BLOCK_TYPE_LABEL } from "@/lib/lesson-blocks/labels";
import type { TeacherBlockView } from "@/lib/server/lesson-blocks";
import type { TeacherLessonPreview } from "@/lib/server/teacher";
import AddBlockBar from "./AddBlockBar";
import BlockControls from "./BlockControls";
import ImageBlockEditor from "./ImageBlockEditor";
import PdfBlockEditor from "./PdfBlockEditor";
import TextBlockEditor from "./TextBlockEditor";

interface Props {
  courseId: string;
  lessonId: string;
  blocks: TeacherBlockView[];
  video: { durationSeconds: number; preview: TeacherLessonPreview | null };
}

export default function LessonBlocksEditor({ courseId, lessonId, blocks, video }: Props) {
  const hasVideoBlock = blocks.some((b) => b.type === "video");
  // Lecciones anteriores a los bloques: el video vive en la lección sin bloque que lo ubique.
  const legacyVideo = !hasVideoBlock && video.durationSeconds > 0;

  return (
    <section aria-labelledby="bloques-titulo" className="space-y-4">
      <div>
        <h2 id="bloques-titulo" className="text-xl font-semibold text-bosque">Contenido de la lección</h2>
        <p className="text-sm text-suave">Las alumnas ven los bloques en este orden.</p>
      </div>

      {legacyVideo && (
        <article aria-labelledby="bloque-video-previo" className="tarjeta space-y-3 p-6">
          <h3 id="bloque-video-previo" className="text-lg font-semibold text-bosque">Video de la lección</h3>
          <p className="text-sm text-suave">Se muestra antes de los bloques. Para ubicarlo en otro lugar, agregá un bloque de video.</p>
          <VideoAttachForm courseId={courseId} lessonId={lessonId} durationSeconds={video.durationSeconds} preview={video.preview} embedded />
        </article>
      )}

      {blocks.length === 0 && !legacyVideo && (
        <p className="rounded-md border border-linea bg-fondo p-4 text-tinta">Esta lección todavía no tiene bloques.</p>
      )}

      <ol className="space-y-4">
        {blocks.map((block, i) => {
          const index = i + 1;
          return (
            <li key={block.id}>
              <article aria-labelledby={`bloque-${block.id}`} className="tarjeta space-y-4 p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <h3 id={`bloque-${block.id}`} className="text-lg font-semibold text-bosque">
                    Bloque {index} · {BLOCK_TYPE_LABEL[block.type]}
                  </h3>
                  <BlockControls courseId={courseId} blockId={block.id} index={index} isFirst={i === 0} isLast={i === blocks.length - 1} />
                </div>
                {block.type === "text" && <TextBlockEditor courseId={courseId} blockId={block.id} body={block.body ?? ""} index={index} />}
                {block.type === "image" && <ImageBlockEditor courseId={courseId} lessonId={lessonId} block={block} />}
                {block.type === "pdf" && <PdfBlockEditor courseId={courseId} lessonId={lessonId} block={block} />}
                {block.type === "video" && (
                  <VideoAttachForm courseId={courseId} lessonId={lessonId} durationSeconds={video.durationSeconds} preview={video.preview} embedded />
                )}
              </article>
            </li>
          );
        })}
      </ol>

      <AddBlockBar courseId={courseId} lessonId={lessonId} hasVideoBlock={hasVideoBlock} blockCount={blocks.length} />
    </section>
  );
}
