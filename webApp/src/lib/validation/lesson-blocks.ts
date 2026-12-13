// Bloques de lección (T-121, ADR-018). Sin `server-only`: el editor usa los topes para avisar
// antes de mandar. Los topes son los CHECK de 0083; `lesson-blocks.test.ts` los compara.
import { z } from "@/lib/validation/zod";

export const BLOCK_TYPES = ["text", "image", "pdf", "video"] as const;
export type BlockType = (typeof BLOCK_TYPES)[number];

export const BLOCK_BODY_MAX = 20000;
export const BLOCK_ALT_MAX = 300;
export const BLOCK_CAPTION_MAX = 500;
/** Trigger `lesson_blocks_max` (0083). */
export const BLOCKS_PER_LESSON_MAX = 40;

const uuid = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
const optionalText = (max: number) =>
  z
    .string()
    .transform((s) => s.trim())
    .pipe(z.string().max(max))
    .transform((s) => (s === "" ? null : s));

export const createBlockSchema = z.object({ courseId: uuid, lessonId: uuid, type: z.enum(BLOCK_TYPES) });
export const blockIdSchema = z.object({ courseId: uuid, blockId: uuid });
export const moveBlockSchema = blockIdSchema.extend({ direction: z.enum(["up", "down"]) });

export const textFieldsSchema = z.object({ body: z.string().max(BLOCK_BODY_MAX) });
export const imageFieldsSchema = z.object({ alt: optionalText(BLOCK_ALT_MAX), caption: optionalText(BLOCK_CAPTION_MAX) });
