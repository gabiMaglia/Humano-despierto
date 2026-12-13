"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { revalidateLanding } from "@/lib/server/landing-cache";
import { createClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/supabase/service";
import { requireTeacher, assertOwnsCourse } from "@/lib/server/teacher";
import { UPLOADS_BUCKET } from "@/lib/server/uploads";
import {
  courseFormSchema,
  priceToCents,
  includesToArray,
  firstIssue,
} from "@/lib/validation/teacher";
import type { TeacherActionState } from "@/lib/teacher/action-state";
import { insertWithUniqueSlug, slugFromTitle } from "@/lib/teacher/slug";
import { log } from "@/lib/server/log";
import { withRateLimit } from "@/lib/server/rate-limit";
import { limitedState } from "@/lib/rate-limit/core";
import { actionError } from "@/lib/server/action-error";
import { cleanupDeletedLessonFiles } from "@/lib/server/lesson-files";

function invalid(error: Parameters<typeof firstIssue>[0]): TeacherActionState {
  const { field, message } = firstIssue(error);
  return { error: message, success: null, ...(field ? { field } : {}) };
}

function readCourseForm(formData: FormData) {
  return courseFormSchema.safeParse({
    title: String(formData.get("title") ?? ""),
    titleEm: String(formData.get("titleEm") ?? ""),
    subtitle: String(formData.get("subtitle") ?? ""),
    intro: String(formData.get("intro") ?? ""),
    discipline: String(formData.get("discipline") ?? ""),
    level: String(formData.get("level") ?? ""),
    price: String(formData.get("price") ?? ""),
    currency: String(formData.get("currency") ?? "ARS"),
    moonGlyph: String(formData.get("moonGlyph") ?? ""),
    includes: String(formData.get("includes") ?? ""),
    description: String(formData.get("description") ?? ""),
    learningObjectives: String(formData.get("learningObjectives") ?? ""),
    prerequisites: String(formData.get("prerequisites") ?? ""),
    language: String(formData.get("language") ?? "es"),
    promoVideoId: String(formData.get("promoVideoId") ?? ""),
    includesRecorded: formData.get("includesRecorded") === "on",
    includesPdf: formData.get("includesPdf") === "on",
    includesDownloads: formData.get("includesDownloads") === "on",
    includesLive: formData.get("includesLive") === "on",
    accessTerms: String(formData.get("accessTerms") ?? ""),
    issuesCertificate: formData.get("issuesCertificate") === "on",
    pdfDownloadEnabled: formData.get("pdfDownloadEnabled") === "on",
  });
}

type CourseFormValues = Extract<ReturnType<typeof readCourseForm>, { success: true }>["data"];

function modalityColumns(v: CourseFormValues) {
  return {
    includes_recorded: v.includesRecorded,
    includes_pdf: v.includesPdf,
    includes_downloads: v.includesDownloads,
    includes_live: v.includesLive,
    access_terms: v.accessTerms || null,
    issues_certificate: v.issuesCertificate,
  };
}

// Criterio 2: crear curso. `teacher_id` viaja en el INSERT (0003 lo permite) pero
// `courses_insert_own` (RLS) exige `teacher_id = auth.uid()`, y `guard_courses_insert`
// (0006) rechaza cualquier `status` que no sea 'draft' — nace en borrador sin que este
// código tenga que declararlo dos veces.
export const createCourseAction = withRateLimit(
  "createCourseAction",
  async function createCourseAction(
    _prevState: TeacherActionState,
    formData: FormData
  ): Promise<TeacherActionState> {
    const teacher = await requireTeacher();
    const parsed = readCourseForm(formData);
    if (!parsed.success) return invalid(parsed.error);
    const v = parsed.data;

    let newCourseId: string | null = null;
    try {
      const supabase = await createClient();
      const { data, error } = await insertWithUniqueSlug(slugFromTitle(`${v.title} ${v.titleEm ?? ""}`, "curso"), (slug) =>
        supabase
          .from("courses")
          .insert({
            slug,
            title: v.title,
            title_em: v.titleEm || null,
            subtitle: v.subtitle || null,
            intro: v.intro || null,
            discipline: v.discipline,
            level: v.level,
            price_cents: priceToCents(v.price),
            currency: v.currency,
            moon_glyph: v.moonGlyph || null,
            includes: includesToArray(v.includes),
            description: v.description || null,
            learning_objectives: includesToArray(v.learningObjectives),
            prerequisites: includesToArray(v.prerequisites),
            language: v.language,
            promo_video_id: v.promoVideoId || null,
            teacher_id: teacher.id,
            ...modalityColumns(v),
          })
          .select("id")
          .single(),
      );

      if (error) {
        // El 42501 lo levanta `guard_locator_exacto` (0025), no Zod: la coincidencia EXACTA de
        // ADR-009 necesita CONSULTAR `lessons`, asi que ningun schema del cliente puede replicarla.
        // Sin esta traduccion la docente ve un error crudo del motor.
        if (error.code === "42501") {
          return { error: "Alguno de los campos públicos del curso contiene el identificador de un video o de un archivo de una lección. Ese dato es de contenido pago y no puede aparecer en la ficha, que se lee sin inscripción.", success: null };
        }

        return { error: actionError(error, "No se pudo crear el curso."), success: null };
      }
      newCourseId = data.id;
    } catch (err) {
      return { error: actionError(err, "No se pudo crear el curso."), success: null };
    }

    revalidatePath("/panel/docente");
    redirect(`/panel/docente/cursos/${newCourseId}`);
  },
  limitedState,
);

export const updateCourseAction = withRateLimit(
  "updateCourseAction",
  async function updateCourseAction(
    _prevState: TeacherActionState,
    formData: FormData
  ): Promise<TeacherActionState> {
    const teacher = await requireTeacher();
    const courseId = String(formData.get("courseId") ?? "");
    if (!courseId) return { error: "Falta el curso.", success: null };

    const parsed = readCourseForm(formData);
    if (!parsed.success) return invalid(parsed.error);
    const v = parsed.data;

    try {
      await assertOwnsCourse(courseId, teacher.id);
      const supabase = await createClient();
      const { error } = await supabase
        .from("courses")
        .update({
          title: v.title,
          title_em: v.titleEm || null,
          subtitle: v.subtitle || null,
          intro: v.intro || null,
          discipline: v.discipline,
          level: v.level,
          price_cents: priceToCents(v.price),
          currency: v.currency,
          moon_glyph: v.moonGlyph || null,
          includes: includesToArray(v.includes),
          description: v.description || null,
          learning_objectives: includesToArray(v.learningObjectives),
          prerequisites: includesToArray(v.prerequisites),
          language: v.language,
          promo_video_id: v.promoVideoId || null,
          pdf_download_enabled: v.pdfDownloadEnabled,
          ...modalityColumns(v),
        })
        .eq("id", courseId);

      if (error) {
        // El 42501 lo levanta `guard_locator_exacto` (0025), no Zod: la coincidencia EXACTA de
        // ADR-009 necesita CONSULTAR `lessons`, asi que ningun schema del cliente puede replicarla.
        // Sin esta traduccion la docente ve un error crudo del motor.
        if (error.code === "42501") {
          return { error: "Alguno de los campos públicos del curso contiene el identificador de un video o de un archivo de una lección. Ese dato es de contenido pago y no puede aparecer en la ficha, que se lee sin inscripción.", success: null };
        }

        return { error: actionError(error, "No se pudo guardar."), success: null };
      }
    } catch (err) {
      return { error: actionError(err, "No se pudo guardar el curso."), success: null };
    }

    revalidatePath(`/panel/docente/cursos/${courseId}`);
    revalidatePath("/panel/docente");
    // Disciplina y título de un publicado salen en la portada (disciplinas, firma de testimonios).
    revalidateLanding();
    revalidatePath("/cursos/[slug]", "page");
    return { error: null, success: "Curso actualizado." };
  },
  limitedState,
);

export const deleteCourseAction = withRateLimit(
  "deleteCourseAction",
  async function deleteCourseAction(
    _prevState: TeacherActionState,
    formData: FormData
  ): Promise<TeacherActionState> {
    const teacher = await requireTeacher();
    const courseId = String(formData.get("courseId") ?? "");
    if (!courseId) return { error: "Falta el curso.", success: null };

    try {
      await assertOwnsCourse(courseId, teacher.id);
      const supabase = await createClient();
      const { data: current } = await supabase.from("courses").select("cover_path").eq("id", courseId).maybeSingle();
      // RLS `courses_delete_own_draft` (0004) solo deja borrar en 'draft': un curso publicado
      // no se borra desde acá (tendría inscripciones colgando) — el error de Postgres ya lo dice.
      const { error } = await supabase.from("courses").delete().eq("id", courseId);
      if (error) {
        return {
          error: actionError(error, "No se pudo borrar el curso (¿está publicado?)."),
          success: null,
        };
      }
      // Borrado el curso, `owns_course` da falso y la sesion ya no puede borrar el objeto. El path
      // salio de la fila propia que se acaba de borrar y el CHECK lo ata a `covers/<courseId>/`.
      if (current?.cover_path) {
        const { error: removeError } = await createServiceRoleClient()
          .storage.from(UPLOADS_BUCKET)
          .remove([current.cover_path]);
        if (removeError) log.error("cover_storage_orphan", { reason: "course_deleted", path: current.cover_path, message: removeError.message });
      }
    } catch (err) {
      return { error: actionError(err, "No se pudo borrar el curso."), success: null };
    }
    // T-121: archivos de los bloques, con el curso ya borrado (ADR-019 (10)). Nunca rompe el borrado.
    try {
      await cleanupDeletedLessonFiles(courseId);
    } catch (err) {
      log.error("lesson_files_cleanup_failed", { course_id: courseId, err });
    }

    revalidatePath("/panel/docente");
    redirect("/panel/docente");
  },
  limitedState,
);

// Criterio 7: publicar/despublicar un curso propio, con la validación de que no
// se publica un curso sin al menos un módulo con una lección. `courses.status` está
// fuera del grant/guard del cliente (0003 + 0005 `guard_courses`): esto SIEMPRE es
// service_role, tras verificar acá que quien pide el cambio es la dueña.
export const setCoursePublishedAction = withRateLimit(
  "setCoursePublishedAction",
  async function setCoursePublishedAction(
    _prevState: TeacherActionState,
    formData: FormData
  ): Promise<TeacherActionState> {
    const teacher = await requireTeacher();
    const courseId = String(formData.get("courseId") ?? "");
    const nextStatus = String(formData.get("nextStatus") ?? "");
    if (!courseId || (nextStatus !== "published" && nextStatus !== "draft")) {
      return { error: "Datos inválidos.", success: null };
    }

    try {
      await assertOwnsCourse(courseId, teacher.id);

      if (nextStatus === "published") {
        const supabase = await createClient();
        const { count, error } = await supabase
          .from("lessons")
          .select("id", { count: "exact", head: true })
          .eq("course_id", courseId);
        if (error) return { error: actionError(error, "No se pudo validar el curso."), success: null };
        if (!count) {
          return {
            error: "No se puede publicar: el curso necesita al menos un módulo con una lección.",
            success: null,
          };
        }
      }

      const service = createServiceRoleClient();
      const { error: updateError } = await service
        .from("courses")
        .update({ status: nextStatus })
        .eq("id", courseId);
      if (updateError) {
        return { error: actionError(updateError, "No se pudo actualizar el estado."), success: null };
      }
    } catch (err) {
      return { error: actionError(err, "No se pudo actualizar el curso."), success: null };
    }

    revalidatePath(`/panel/docente/cursos/${courseId}`);
    revalidatePath("/panel/docente");
    revalidatePath("/cursos");
    revalidateLanding();
    return {
      error: null,
      success: nextStatus === "published" ? "Curso publicado." : "Curso pasado a borrador.",
    };
  },
  limitedState,
);
