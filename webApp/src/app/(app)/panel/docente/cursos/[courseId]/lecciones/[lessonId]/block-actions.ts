"use server";

// Editor de bloques de la lección (T-121, ADR-018, diseño §4 y §10). Crear, editar y mover van con
// la sesión de la docente (RLS de `lesson_blocks`); service_role solo para leer `file_path` antes de
// quitar un bloque y para vaciar `lessons.video_id` al quitar el video.

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireTeacher, assertOwnsCourse } from "@/lib/server/teacher";
import { cleanupDeletedBlockFile, getFileBlock } from "@/lib/server/lesson-files";
import { blockWriteError, detachLessonVideo, insertBlockAtEnd } from "@/lib/server/lesson-blocks";
import {
  BLOCK_ALT_MAX,
  BLOCK_BODY_MAX,
  BLOCK_CAPTION_MAX,
  blockIdSchema,
  createBlockSchema,
  imageFieldsSchema,
  moveBlockSchema,
  textFieldsSchema,
} from "@/lib/validation/lesson-blocks";
import type { TeacherActionState } from "@/lib/teacher/action-state";
import { withRateLimit } from "@/lib/server/rate-limit";
import { limitedState } from "@/lib/rate-limit/core";
import { actionError } from "@/lib/server/action-error";
import { log } from "@/lib/server/log";

const LESSON_PAGE = "/panel/docente/cursos/[courseId]/lecciones/[lessonId]";
const INVALID = "Datos inválidos.";
const NO_BLOCK = "No se encontró el bloque.";

const fail = (error: string): TeacherActionState => ({ error, success: null });
const field = (fd: FormData, name: string) => {
  const v = fd.get(name);
  return typeof v === "string" ? v : undefined;
};

export const createBlockAction = withRateLimit(
  "createBlockAction",
  async function createBlockAction(_prev: TeacherActionState, formData: FormData): Promise<TeacherActionState> {
    const parsed = createBlockSchema.safeParse({
      courseId: field(formData, "courseId"),
      lessonId: field(formData, "lessonId"),
      type: field(formData, "type"),
    });
    if (!parsed.success) return fail(INVALID);
    const { courseId, lessonId, type } = parsed.data;

    try {
      const teacher = await requireTeacher();
      await assertOwnsCourse(courseId, teacher.id);
      const supabase = await createClient();
      const { data: lesson, error } = await supabase
        .from("lessons")
        .select("id")
        .eq("id", lessonId)
        .eq("course_id", courseId)
        .maybeSingle();
      if (error) return fail(actionError(error, "No se pudo agregar el bloque."));
      if (!lesson) return fail("Esa lección no pertenece a este curso.");
      const { error: insertError } = await insertBlockAtEnd(supabase, { courseId, lessonId, type });
      if (insertError) return fail(blockWriteError(insertError, "No se pudo agregar el bloque."));
    } catch (err) {
      return fail(actionError(err, "No se pudo agregar el bloque."));
    }

    revalidatePath(LESSON_PAGE, "page");
    return { error: null, success: "Bloque agregado." };
  },
  limitedState,
);

/**
 * Lo que manda el formulario, con los topes de la base, antes de abrir sesión. Cuál se guarda lo
 * decide el tipo del bloque: un texto solo cambia `body`; una imagen, `alt` y `caption`.
 */
type BlockFields =
  | { error: string }
  | { text?: { body: string }; image?: { alt: string | null; caption: string | null } };

function readFields(formData: FormData): BlockFields {
  const body = field(formData, "body");
  const alt = field(formData, "alt");
  const caption = field(formData, "caption");
  let text: { body: string } | undefined;
  let image: { alt: string | null; caption: string | null } | undefined;
  if (body !== undefined) {
    const r = textFieldsSchema.safeParse({ body });
    if (!r.success) return { error: `El texto admite hasta ${BLOCK_BODY_MAX} caracteres.` };
    text = r.data;
  }
  if (alt !== undefined || caption !== undefined) {
    const r = imageFieldsSchema.safeParse({ alt: alt ?? "", caption: caption ?? "" });
    if (!r.success) {
      const altTooLong = (alt ?? "").trim().length > BLOCK_ALT_MAX;
      return {
        error: altTooLong
          ? `La descripción admite hasta ${BLOCK_ALT_MAX} caracteres.`
          : `El pie de imagen admite hasta ${BLOCK_CAPTION_MAX} caracteres.`,
      };
    }
    image = r.data;
  }
  if (!text && !image) return { error: INVALID };
  return { text, image };
}

export const updateBlockAction = withRateLimit(
  "updateBlockAction",
  async function updateBlockAction(_prev: TeacherActionState, formData: FormData): Promise<TeacherActionState> {
    const ids = blockIdSchema.safeParse({ courseId: field(formData, "courseId"), blockId: field(formData, "blockId") });
    if (!ids.success) return fail(INVALID);
    const { courseId, blockId } = ids.data;
    const fields = readFields(formData);
    if ("error" in fields) return fail(fields.error);

    try {
      const teacher = await requireTeacher();
      await assertOwnsCourse(courseId, teacher.id);
      const supabase = await createClient();
      const { data: block, error } = await supabase
        .from("lesson_blocks")
        .select("id, type, lesson_id")
        .eq("id", blockId)
        .eq("course_id", courseId)
        .maybeSingle();
      if (error) return fail(actionError(error, "No se pudo guardar el bloque."));
      if (!block) return fail(NO_BLOCK);

      let values: Record<string, string | null>;
      if (block.type === "text") {
        if (!fields.text) return fail(INVALID);
        values = { body: fields.text.body };
      } else if (block.type === "image") {
        if (!fields.image) return fail(INVALID);
        values = { alt: fields.image.alt, caption: fields.image.caption };
      } else {
        return fail("Ese bloque no tiene campos para editar.");
      }

      const { data: updated, error: updateError } = await supabase
        .from("lesson_blocks")
        .update(values)
        .eq("id", blockId)
        .eq("course_id", courseId)
        .select("id");
      if (updateError) return fail(blockWriteError(updateError, "No se pudo guardar el bloque."));
      if (!updated || updated.length === 0) return fail("No se pudo guardar el bloque.");
    } catch (err) {
      return fail(actionError(err, "No se pudo guardar el bloque."));
    }

    revalidatePath(LESSON_PAGE, "page");
    return { error: null, success: "Bloque guardado." };
  },
  limitedState,
);

export const moveBlockAction = withRateLimit(
  "moveBlockAction",
  async function moveBlockAction(_prev: TeacherActionState, formData: FormData): Promise<TeacherActionState> {
    const parsed = moveBlockSchema.safeParse({
      courseId: field(formData, "courseId"),
      blockId: field(formData, "blockId"),
      direction: field(formData, "direction"),
    });
    if (!parsed.success) return fail(INVALID);
    const { courseId, blockId, direction } = parsed.data;

    try {
      const teacher = await requireTeacher();
      await assertOwnsCourse(courseId, teacher.id);
      const supabase = await createClient();
      // Una sola sentencia en la base (0085): sin huecos ni posiciones temporales si algo se corta.
      const { data, error } = await supabase.rpc("move_lesson_block", {
        p_course_id: courseId,
        p_block_id: blockId,
        p_direction: direction,
      });
      if (error) return fail(actionError(error, "No se pudo reordenar."));
      if (data === -1) return fail(NO_BLOCK);
    } catch (err) {
      return fail(actionError(err, "No se pudo reordenar."));
    }

    revalidatePath(LESSON_PAGE, "page");
    return { error: null, success: null };
  },
  limitedState,
);

export const deleteBlockAction = withRateLimit(
  "deleteBlockAction",
  async function deleteBlockAction(_prev: TeacherActionState, formData: FormData): Promise<TeacherActionState> {
    const parsed = blockIdSchema.safeParse({ courseId: field(formData, "courseId"), blockId: field(formData, "blockId") });
    if (!parsed.success) return fail(INVALID);
    const { courseId, blockId } = parsed.data;

    let filePath: string | null;
    try {
      const teacher = await requireTeacher();
      await assertOwnsCourse(courseId, teacher.id);
      // service_role: la sesión no lee `file_path`, y hay que saber qué objeto borrar después.
      const block = await getFileBlock(courseId, blockId);
      if (!block) return fail(NO_BLOCK);
      filePath = block.file_path;

      // El video vive en la lección: se quita primero, así un rechazo (publicada sin lectura) deja todo igual.
      if (block.type === "video") {
        const videoError = await detachLessonVideo(courseId, block.lesson_id);
        if (videoError) return fail(blockWriteError(videoError, "No se pudo quitar el video."));
      }

      const supabase = await createClient();
      const { data: deleted, error } = await supabase
        .from("lesson_blocks")
        .delete()
        .eq("id", blockId)
        .eq("course_id", courseId)
        .select("id");
      if (error) return fail(blockWriteError(error, "No se pudo quitar el bloque."));
      if (!deleted || deleted.length === 0) return fail("No se pudo quitar el bloque.");
    } catch (err) {
      return fail(actionError(err, "No se pudo quitar el bloque."));
    }

    // Primero la fila, después el objeto (ADR-019 (10)). Storage no hace fallar lo que ya se borró.
    try {
      await cleanupDeletedBlockFile(filePath);
    } catch (err) {
      log.error("lesson_files_cleanup_failed", { block_id: blockId, err });
    }

    revalidatePath(LESSON_PAGE, "page");
    return { error: null, success: "Bloque quitado." };
  },
  limitedState,
);
