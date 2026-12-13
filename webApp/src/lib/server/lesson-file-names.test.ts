import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { objectNameFor } from "./lesson-file-names";
import { buildLessonFilePath, isLessonFilePath } from "@/lib/validation/lesson-files";

const BLOCK = "c1000000-0000-4000-8000-00000000000a";
const OTHER = "c1000000-0000-4000-8000-00000000000b";
const NONCE = "a1b2c3d4-0000-4000-8000-00000000000a";
const NONCE2 = "a1b2c3d4-0000-4000-8000-00000000000b";

describe("objectNameFor: el nombre del objeto sale del bloque y del fileId, sin estado", () => {
  it("es deterministico: la confirmacion recalcula el mismo nombre que firmo el pedido", () => {
    expect(objectNameFor(BLOCK, NONCE, "pdf")).toBe(objectNameFor(BLOCK, NONCE, "pdf"));
  });

  it("otro bloque con el mismo fileId da otro objeto", () => {
    expect(objectNameFor(OTHER, NONCE, "pdf")).not.toBe(objectNameFor(BLOCK, NONCE, "pdf"));
  });

  it("otro fileId en el mismo bloque da otro objeto", () => {
    expect(objectNameFor(BLOCK, NONCE2, "pdf")).not.toBe(objectNameFor(BLOCK, NONCE, "pdf"));
  });

  it("no es el fileId: quien lo conoce no nombra el objeto de otro bloque", () => {
    expect(objectNameFor(BLOCK, NONCE, "pdf").startsWith(NONCE)).toBe(false);
  });

  it("tiene la forma que exige el CHECK de 0084 (<uuid minusculas>.<ext>)", () => {
    for (const kind of ["pdf", "jpg", "png", "webp"] as const) {
      const name = objectNameFor(BLOCK, NONCE, kind);
      expect(name).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|jpg|png|webp)$/);
      expect(name.endsWith(`.${kind}`)).toBe(true);
      expect(isLessonFilePath(buildLessonFilePath("40000000-0000-4000-8000-00000000000a", "60000000-0000-4000-8000-00000000000a", name))).toBe(true);
    }
  });
});
