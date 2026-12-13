import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/supabase/service";
import { getStudentCourseAccess } from "@/lib/server/enrollment";
import type { StudentCourseAccess } from "@/lib/server/enrollment";
import { getCourseBySlug } from "@/lib/server/courses";
import { nextLesson, type NextLesson } from "@/lib/player/navigation";
import { resolvePlayerAccess, type PlayerAccess } from "@/lib/player/access";
import { getLessonQa } from "@/lib/server/lesson-qa";
import type { LessonQaData } from "@/lib/lesson-qa/types";
import { getReaderBlocks } from "@/lib/server/lesson-reading";
import type { ReaderBlock } from "@/lib/lesson-blocks/reader";

export interface PlayerChapter {
  id: string;
  position: number;
  startSeconds: number;
  label: string;
}

export interface PlayerResource {
  id: string;
  position: number;
  type: string;
  name: string;
  sizeLabel: string | null;
  /** Ruta del handler que verifica acceso y redirige; nunca el localizador (ADR-003). */
  href: string;
}

export interface PlayerNote {
  id: string;
  atSeconds: number;
  body: string;
  createdAt: string;
}

export type PlayerLessonState = "done" | "current" | "pending" | "preview" | "locked";

export interface PlayerModuleLesson {
  id: string;
  position: number;
  title: string;
  durationSeconds: number;
  hasReading: boolean;
  state: PlayerLessonState;
}

export interface PlayerModule {
  position: number;
  title: string;
  lessons: PlayerModuleLesson[];
}

export interface LessonPlayerData {
  lessonId: string;
  courseId: string;
  courseSlug: string;
  courseTitle: string;
  moduleTitle: string;
  modulePosition: number;
  lessonPosition: number;
  title: string;
  description: string | null;
  durationSeconds: number;
  videoProvider: "youtube";
  /** null en una lección de solo lectura (T-122). */
  videoId: string | null;
  hasVideo: boolean;
  /** `lessons.has_reading`: la lectura cuenta para completar y hay botón «Marcar como completada». */
  hasReading: boolean;
  /** `lesson_progress.read_confirmed_at` no nulo. */
  readConfirmed: boolean;
  /** En el orden de la docente; el video, si hay, ya está en su posición. Sin localizadores. */
  blocks: ReaderBlock[];
  /** Imágenes y PDF que un visitante sin sesión no ve (la preview pide sesión para ellos). */
  lockedBlocks: number;
  chapters: PlayerChapter[];
  resources: PlayerResource[];
  notes: PlayerNote[];
  initialSecondsWatched: number;
  completed: boolean;
  modules: PlayerModule[];
  /** Primera lección siguiente no bloqueada (orden módulo, posición); null en la última. */
  nextLesson: NextLesson | null;
  // T-006 (rechazo 1): un anónimo puede llegar acá para una lección `is_preview` (ADR-003) —
  // `lesson_progress`/`lesson_notes` exigen sesión (`saveLessonProgress`/`saveLessonNote`
  // tiran si no hay `user`). El cliente usa esto para no intentar persistir nada sin sesión, en
  // vez de fallar en silencio contra el server action cada `THROTTLE_MS`.
  isAuthenticated: boolean;
  // T-030 · la docente dueña y el admin ven el player pero no cursan: progreso y notas exigen
  // inscripción o preview en RLS (0004), así que el cliente no intenta escribirlos.
  canTrackProgress: boolean;
  /** `is_preview`: el Q&A de la lección lo lee cualquier sesión, no solo la cohorte (S-06). */
  isPreview: boolean;
  qa: LessonQaData;
}

export interface LessonRow {
  id: string;
  course_id: string;
  module_id: string;
  position: number;
  title: string;
  description: string | null;
  duration_seconds: number;
  is_preview: boolean;
  is_published: boolean;
  module: { title: string; position: number } | { title: string; position: number }[] | null;
}

function firstOf<T>(value: T | T[] | null): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

export interface LessonAccess {
  lessonId: string;
  courseId: string;
  isPreview: boolean;
  /** `is_preview`, inscripción activa, o (T-030) docente dueña con rol teacher o admin. */
  hasAccess: boolean;
  /** Qué puede hacer en el player quien llama; `hasAccess` es `player.canView`. */
  player: PlayerAccess;
  userId: string | null;
  enrollment: StudentCourseAccess;
  lesson: LessonRow;
  moduleInfo: { title: string; position: number };
  course: { slug: string; title: string };
}

/**
 * Única función que decide el acceso a una lección (ADR-003): inscripción activa o `is_preview`,
 * y desde T-030 también la docente dueña y el admin (ampliación de ADR-003).
 * La usan el player (video) y el handler de recursos, para que video y material no puedan
 * divergir. Sólo cliente de sesión; el llamador recién después puede usar service_role.
 * `null` y `hasAccess: false` se distinguen acá pero nunca hacia afuera: los dos callers los
 * responden igual (404 el player, 403 el handler).
 */
export const getLessonAccess = cache(async function getLessonAccess(
  lessonId: string,
): Promise<LessonAccess | null> {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  // `lessons.course_id` no es FK simple a `courses.id` — sólo existe como parte de la FK
  // COMPUESTA hacia `course_modules` (ADR-005: `course_id` viaja denormalizado para RLS, no para
  // que PostgREST arme un embed directo). Por eso `course:courses(...)` no resuelve
  // (PGRST200, "no matches were found") y el curso se pide aparte; `module:course_modules(...)`
  // sí resuelve porque esa FK compuesta apunta a `course_modules`.
  const { data: lessonRow, error: lessonError } = await supabase
    .from("lessons")
    .select(
      `id, course_id, module_id, position, title, description, duration_seconds, is_preview, is_published,
       module:course_modules(title, position)`
    )
    .eq("id", lessonId)
    .maybeSingle();

  if (lessonError) {
    throw new Error(`No se pudo leer la lección: ${lessonError.message}`);
  }
  if (!lessonRow || !lessonRow.is_published) return null;

  const row = lessonRow as unknown as LessonRow;
  const moduleInfo = firstOf(row.module);
  if (!moduleInfo) return null;

  const { data: course, error: courseError } = await supabase
    .from("courses")
    .select("slug, title, teacher_id")
    .eq("id", row.course_id)
    .maybeSingle();
  if (courseError) {
    throw new Error(`No se pudo leer el curso de la lección: ${courseError.message}`);
  }
  if (!course) return null;

  const enrollment = await getStudentCourseAccess(row.course_id);

  // T-030 · la dueña y el admin se deciden por `profiles.role` y `courses.teacher_id`, nunca por el
  // claim del JWT (R-2). Dueña exige además rol teacher (E3, D-16): `teacher_id` solo no alcanza.
  let role: string | null = null;
  if (user) {
    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();
    if (profileError) throw new Error(`No se pudo leer el perfil: ${profileError.message}`);
    role = profile?.role ?? null;
  }
  const player = resolvePlayerAccess({
    isAuthenticated: Boolean(user),
    isPreview: row.is_preview,
    isEnrolled: enrollment.hasAccess,
    isOwner: Boolean(user) && course.teacher_id === user?.id && role === "teacher",
    isAdmin: role === "admin",
  });

  return {
    lessonId: row.id,
    courseId: row.course_id,
    isPreview: row.is_preview,
    hasAccess: player.canView,
    player,
    userId: user?.id ?? null,
    enrollment,
    lesson: row,
    moduleInfo,
    course: { slug: course.slug as string, title: course.title as string },
  };
});

/**
 * Datos completos para renderizar `/leccion/[id]`, con el control de acceso de ADR-003 ya
 * resuelto por `getLessonAccess`: si el llamador no tiene inscripción activa en el curso, no es la
 * docente dueña ni admin, y la lección no es `is_preview`, devuelve `null` — el caller responde con `notFound()`, sin distinguir
 * "no existe" de "no tenés acceso" (misma respuesta para las dos, no hay nada que confirmar).
 *
 * `video_id` es la ÚNICA columna que se lee con el cliente de service_role (ADR-003 regla A:
 * columna localizadora, exclusiva de service_role en lectura y escritura) y sólo se pide DESPUÉS
 * de que el acceso ya se verificó con el cliente de sesión — nunca antes, nunca para decidir el
 * acceso.
 *
 * Envuelta en `cache()` porque el layout del segmento la llama para decidir el 404 y la pagina
 * la vuelve a llamar para renderizar: con la deduplicacion de React es una sola resolucion por
 * request, incluida la lectura con service_role.
 */
export const getLessonPlayerData = cache(async function getLessonPlayerData(
  lessonId: string,
): Promise<LessonPlayerData | null> {
  const lessonAccess = await getLessonAccess(lessonId);
  if (!lessonAccess || !lessonAccess.hasAccess) return null;
  const { lesson: row, moduleInfo, course, enrollment, userId, player: access } = lessonAccess;

  const supabase = await createClient();

  // Único punto de todo el flujo que usa service_role — recién acá, con el acceso ya resuelto
  // por el cliente de sesión de arriba.
  const service = createServiceRoleClient();
  const { data: locator, error: locatorError } = await service
    .from("lessons")
    .select("video_provider, video_id")
    .eq("id", lessonId)
    .single();

  if (locatorError) {
    throw new Error(`No se pudo resolver el video de la lección: ${locatorError.message}`);
  }
  // Sin video es una lección de lectura (T-122); solo un localizador de otro proveedor es un error.
  if (locator?.video_id && locator.video_provider !== "youtube") {
    throw new Error("La lección tiene un video de un proveedor que no se puede reproducir.");
  }
  const videoId = locator?.video_id ?? null;
  const hasVideo = videoId !== null && row.duration_seconds > 0;

  const [chaptersRes, resourcesRes, notesRes, progressRes, courseDetail, qa, readingRes, reader] = await Promise.all([
    supabase
      .from("lesson_chapters")
      .select("id, position, start_seconds, label")
      .eq("lesson_id", lessonId)
      .order("position"),
    supabase
      .from("lesson_resources")
      .select("id, position, type, name, size_label")
      .eq("lesson_id", lessonId)
      .order("position"),
    userId
      ? supabase
          .from("lesson_notes")
          .select("id, at_seconds, body, created_at")
          .eq("lesson_id", lessonId)
          .eq("user_id", userId)
          .order("at_seconds")
      : Promise.resolve({ data: [], error: null }),
    userId
      ? supabase
          .from("lesson_progress")
          .select("seconds_watched, completed, read_confirmed_at")
          .eq("lesson_id", lessonId)
          .eq("user_id", userId)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    getCourseBySlug(course.slug),
    getLessonQa(supabase, {
      lessonId,
      viewerId: userId,
      canReadQa: access.canReadQa,
      canAsk: access.canAsk,
      canModerate: access.canModerate,
    }),
    supabase.from("lessons").select("has_reading").eq("id", lessonId).maybeSingle(),
    getReaderBlocks(lessonAccess, hasVideo),
  ]);

  if (readingRes.error) {
    throw new Error(`No se pudo leer el formato de la lección: ${readingRes.error.message}`);
  }

  if (chaptersRes.error) {
    throw new Error(`No se pudieron leer los capítulos: ${chaptersRes.error.message}`);
  }
  if (resourcesRes.error) {
    throw new Error(`No se pudieron leer los recursos: ${resourcesRes.error.message}`);
  }
  if (notesRes.error) {
    throw new Error(`No se pudieron leer las notas: ${notesRes.error.message}`);
  }
  if (progressRes.error) {
    throw new Error(`No se pudo leer el progreso: ${progressRes.error.message}`);
  }

  // Mismo modelo de estados que CurriculumAccordion (T-004): sin inscripción, sólo se ve
  // preview/locked — acá además se marca "current" a la lección que se está reproduciendo.
  const modules: PlayerModule[] = (courseDetail?.modules ?? []).map((m) => ({
    position: m.position,
    title: m.title,
    lessons: m.lessons.map((l) => {
      let state: PlayerLessonState;
      if (l.id === lessonId) {
        state = "current";
      } else if (!access.fullCurriculum) {
        state = l.isPreview ? "preview" : "locked";
      } else {
        state = enrollment.completedLessonIds.has(l.id) ? "done" : "pending";
      }
      return {
        id: l.id,
        position: l.position,
        title: l.title,
        durationSeconds: l.durationSeconds,
        hasReading: l.hasReading,
        state,
      };
    }),
  }));

  return {
    lessonId: row.id,
    courseId: row.course_id,
    courseSlug: course.slug,
    courseTitle: course.title,
    moduleTitle: moduleInfo.title,
    modulePosition: moduleInfo.position,
    lessonPosition: row.position,
    title: row.title,
    description: row.description,
    durationSeconds: row.duration_seconds,
    videoProvider: "youtube",
    videoId,
    hasVideo,
    hasReading: readingRes.data?.has_reading === true,
    readConfirmed: progressRes.data?.read_confirmed_at != null,
    blocks: reader.blocks,
    lockedBlocks: reader.lockedBlocks,
    chapters: (chaptersRes.data ?? []).map((c) => ({
      id: c.id,
      position: c.position,
      startSeconds: c.start_seconds,
      label: c.label,
    })),
    resources: (resourcesRes.data ?? []).map((r) => ({
      id: r.id,
      position: r.position,
      type: r.type,
      name: r.name,
      sizeLabel: r.size_label,
      href: `/leccion/${row.id}/recurso/${r.id}`,
    })),
    notes: (notesRes.data ?? []).map((n) => ({
      id: n.id,
      atSeconds: n.at_seconds,
      body: n.body,
      createdAt: n.created_at,
    })),
    initialSecondsWatched: progressRes.data?.seconds_watched ?? 0,
    completed: progressRes.data?.completed ?? false,
    modules,
    nextLesson: nextLesson(modules, row.id),
    isAuthenticated: userId !== null,
    canTrackProgress: access.canTrackProgress,
    isPreview: row.is_preview,
    qa,
  };
});
