import { describe, expect, it } from "vitest";
import { BLOCK_TYPE_LABEL, formatFileSize } from "./labels";

describe("labels", () => {
  it("tamaños en es-AR", () => {
    expect(formatFileSize(820 * 1024)).toBe("820 KB");
    expect(formatFileSize(1.3 * 1024 * 1024)).toBe("1,3 MB");
    expect(formatFileSize(25 * 1024 * 1024)).toBe("25 MB");
    expect(formatFileSize(300)).toBe("1 KB");
  });

  it("nombres de tipo", () => {
    expect(BLOCK_TYPE_LABEL).toEqual({ text: "Texto", image: "Imagen", pdf: "PDF", video: "Video" });
  });
});

describe("etapas de subida", () => {
  it("texto y avance por etapa", async () => {
    const { uploadStageLabel, uploadStageProgress } = await import("./labels");
    expect(uploadStageLabel("preparing")).toBe("Preparando…");
    expect(uploadStageLabel("uploading")).toBe("Subiendo el archivo…");
    expect(uploadStageLabel("verifying")).toBe("Verificando…");
    expect(uploadStageLabel("done")).toBe("Archivo listo.");
    expect(uploadStageLabel("error")).toBeNull();
    expect([uploadStageProgress("preparing"), uploadStageProgress("uploading"), uploadStageProgress("verifying"), uploadStageProgress("done")]).toEqual([15, 50, 85, 100]);
  });
});
