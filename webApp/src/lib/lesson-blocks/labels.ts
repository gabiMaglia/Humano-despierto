import type { BlockType } from "@/lib/validation/lesson-blocks";
import type { UploadStage } from "./upload-flow";

export const BLOCK_TYPE_LABEL: Record<BlockType, string> = { text: "Texto", image: "Imagen", pdf: "PDF", video: "Video" };

const KB = 1024;
const MB = 1024 * 1024;

export function formatFileSize(bytes: number): string {
  if (bytes < MB) return `${Math.max(1, Math.round(bytes / KB))} KB`;
  const mb = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 }).format(bytes / MB);
  return `${mb} MB`;
}

const STAGE_LABEL: Record<UploadStage, string | null> = {
  preparing: "Preparando…",
  uploading: "Subiendo el archivo…",
  verifying: "Verificando…",
  done: "Archivo listo.",
  error: null,
};

// `fetch` no informa cuánto subió, así que la barra avanza por etapa y no por bytes.
const STAGE_PROGRESS: Record<UploadStage, number> = { preparing: 15, uploading: 50, verifying: 85, done: 100, error: 0 };

export const uploadStageLabel = (stage: UploadStage): string | null => STAGE_LABEL[stage];
export const uploadStageProgress = (stage: UploadStage): number => STAGE_PROGRESS[stage];
