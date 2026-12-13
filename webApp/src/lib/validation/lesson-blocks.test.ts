import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  BLOCK_ALT_MAX,
  BLOCK_BODY_MAX,
  BLOCK_CAPTION_MAX,
  BLOCK_TYPES,
  blockIdSchema,
  createBlockSchema,
  imageFieldsSchema,
  moveBlockSchema,
  textFieldsSchema,
} from "./lesson-blocks";

const MIGRATION = readFileSync(
  join(__dirname, "../../../supabase/migrations/20261212120000_0083_lesson_blocks.sql"),
  "utf8",
);
const COURSE = "40000000-0000-4000-8000-00000000000a";
const LESSON = "60000000-0000-4000-8000-00000000000a";
const BLOCK = "c1000000-0000-4000-8000-00000000000a";

describe("topes de lesson_blocks", () => {
  it("son los mismos que los CHECK de 0083", () => {
    const max = (col: string) => Number(new RegExp(`char_length\\(${col}\\) <= (\\d+)`).exec(MIGRATION)?.[1]);
    expect(BLOCK_BODY_MAX).toBe(max("body"));
    expect(BLOCK_ALT_MAX).toBe(max("alt"));
    expect(BLOCK_CAPTION_MAX).toBe(max("caption"));
    expect(MIGRATION).toContain(`check (type in (${BLOCK_TYPES.map((t) => `'${t}'`).join(", ")}))`);
  });
});

describe("esquemas", () => {
  it("crear: uuid y tipo cerrado", () => {
    expect(createBlockSchema.safeParse({ courseId: COURSE, lessonId: LESSON, type: "pdf" }).success).toBe(true);
    expect(createBlockSchema.safeParse({ courseId: COURSE, lessonId: LESSON, type: "audio" }).success).toBe(false);
    expect(createBlockSchema.safeParse({ courseId: "x", lessonId: LESSON, type: "text" }).success).toBe(false);
  });

  it("texto: hasta el tope, uno más no", () => {
    expect(textFieldsSchema.safeParse({ body: "a".repeat(BLOCK_BODY_MAX) }).success).toBe(true);
    expect(textFieldsSchema.safeParse({ body: "a".repeat(BLOCK_BODY_MAX + 1) }).success).toBe(false);
  });

  it("imagen: alt y pie con sus topes; vacíos quedan en null", () => {
    expect(imageFieldsSchema.parse({ alt: "  Rueda  ", caption: "" })).toEqual({ alt: "Rueda", caption: null });
    expect(imageFieldsSchema.safeParse({ alt: "a".repeat(BLOCK_ALT_MAX + 1), caption: "" }).success).toBe(false);
    expect(imageFieldsSchema.safeParse({ alt: "a", caption: "c".repeat(BLOCK_CAPTION_MAX + 1) }).success).toBe(false);
    expect(imageFieldsSchema.parse({ alt: " ", caption: " " })).toEqual({ alt: null, caption: null });
  });

  it("mover: solo up o down", () => {
    expect(moveBlockSchema.safeParse({ courseId: COURSE, blockId: BLOCK, direction: "up" }).success).toBe(true);
    expect(moveBlockSchema.safeParse({ courseId: COURSE, blockId: BLOCK, direction: "left" }).success).toBe(false);
  });

  it("ids: uuid en minúsculas", () => {
    expect(blockIdSchema.safeParse({ courseId: COURSE, blockId: BLOCK }).success).toBe(true);
    expect(blockIdSchema.safeParse({ courseId: COURSE, blockId: BLOCK.toUpperCase() }).success).toBe(false);
  });
});
