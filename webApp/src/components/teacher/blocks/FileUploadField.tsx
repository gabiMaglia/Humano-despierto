"use client";

import { useRef } from "react";
import Button from "@/components/atoms/Button";
import StatusMessage from "@/components/panel/StatusMessage";
import { useBlockUpload } from "@/hooks/useBlockUpload";
import { uploadStageLabel, uploadStageProgress } from "@/lib/lesson-blocks/labels";
import { LESSON_FILE_ACCEPT, type FileBlockType } from "@/lib/validation/lesson-files";

interface Props {
  courseId: string;
  blockId: string;
  blockType: FileBlockType;
  label: string;
  disabled?: boolean;
  disabledHint?: string;
}

export default function FileUploadField({ courseId, blockId, blockType, label, disabled, disabledHint }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const { stage, error, busy, upload } = useBlockUpload(courseId, blockId, blockType);
  const stageText = stage ? uploadStageLabel(stage) : null;

  return (
    <div className="space-y-2">
      <input
        ref={inputRef}
        type="file"
        accept={LESSON_FILE_ACCEPT[blockType]}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          const file = e.currentTarget.files?.[0];
          e.currentTarget.value = "";
          if (file) void upload(file);
        }}
      />
      <Button variant="outline" size="sm" disabled={disabled || busy} aria-busy={busy} onClick={() => inputRef.current?.click()}>
        {label}
      </Button>
      {disabled && disabledHint && <p className="text-sm text-suave">{disabledHint}</p>}
      {stageText && (
        <div role="status" className="space-y-1">
          <p className="text-sm font-medium text-tinta">{stageText}</p>
          <div className="h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-salvia-100" aria-hidden="true">
            <div className="h-full rounded-full bg-bosque transition-[width]" style={{ width: `${uploadStageProgress(stage!)}%` }} />
          </div>
        </div>
      )}
      <StatusMessage error={error} />
    </div>
  );
}
