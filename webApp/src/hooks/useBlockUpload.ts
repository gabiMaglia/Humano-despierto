"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import {
  finalizeBlockUploadAction,
  requestBlockUploadAction,
} from "@/app/(app)/panel/docente/cursos/[courseId]/lecciones/[lessonId]/block-file-actions";
import { putToSignedUrl, runBlockUpload, type UploadStage } from "@/lib/lesson-blocks/upload-flow";
import type { FileBlockType } from "@/lib/validation/lesson-files";

const DEPS = { request: requestBlockUploadAction, put: (url: string, file: File) => putToSignedUrl(url, file), finalize: finalizeBlockUploadAction };

/** Sube el archivo de un bloque (pedir URL firmada → PUT a Storage → confirmar) y refresca la página. */
export function useBlockUpload(courseId: string, blockId: string, blockType: FileBlockType) {
  const router = useRouter();
  const [stage, setStage] = useState<UploadStage | null>(null);
  const [error, setError] = useState<string | null>(null);

  const upload = useCallback(
    async (file: File) => {
      setError(null);
      const result = await runBlockUpload({ courseId, blockId, blockType, file }, DEPS, setStage);
      if (result.ok) router.refresh();
      else setError(result.error);
    },
    [courseId, blockId, blockType, router],
  );

  const busy = stage === "preparing" || stage === "uploading" || stage === "verifying";
  return { stage, error, busy, upload };
}
