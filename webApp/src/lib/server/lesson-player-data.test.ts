import { beforeEach, describe, expect, it, vi } from "vitest";

const { createClient, createServiceRoleClient, getStudentCourseAccess, getCourseBySlug, getReaderBlocks } = vi.hoisted(() => ({
  createClient: vi.fn(), createServiceRoleClient: vi.fn(), getStudentCourseAccess: vi.fn(), getCourseBySlug: vi.fn(), getReaderBlocks: vi.fn(),
}));
vi.mock("react", async (orig) => ({ ...(await orig<typeof import("react")>()), cache: <T,>(fn: T) => fn }));
vi.mock("@/lib/supabase/server", () => ({ createClient }));
vi.mock("@/lib/supabase/service", () => ({ createServiceRoleClient }));
vi.mock("@/lib/server/enrollment", () => ({ getStudentCourseAccess }));
vi.mock("@/lib/server/courses", () => ({ getCourseBySlug }));
vi.mock("@/lib/server/lesson-qa", () => ({ getLessonQa: vi.fn(async () => ({})) }));
vi.mock("@/lib/server/lesson-reading", () => ({ getReaderBlocks }));

import { getLessonPlayerData } from "./lesson-player";

const LESSON = "11111111-1111-4111-8111-111111111111";
const COURSE = "22222222-2222-4222-8222-222222222222";

function wire(opts: { duration: number; video: { video_id: string | null; video_provider: string | null }; hasReading: boolean; progress?: unknown }) {
  const tables: Record<string, unknown> = {
    lessons: { id: LESSON, course_id: COURSE, module_id: "m", position: 1, title: "T", description: null, duration_seconds: opts.duration, is_preview: false, is_published: true, module: { title: "M", position: 1 }, has_reading: opts.hasReading },
    courses: { slug: "c", title: "C", teacher_id: "x" },
    profiles: { role: "student" },
    lesson_progress: opts.progress ?? null,
  };
  const list = { lesson_chapters: [], lesson_resources: [], lesson_notes: [] } as Record<string, unknown[]>;
  createClient.mockResolvedValue({
    auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) },
    from: (t: string) => {
      const b: Record<string, unknown> = {
        select: () => b, eq: () => b, order: () => Promise.resolve({ data: list[t] ?? [], error: null }),
        maybeSingle: async () => ({ data: tables[t] ?? null, error: null }),
      };
      return b;
    },
  });
  createServiceRoleClient.mockReturnValue({
    from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: opts.video, error: null }) }) }) }),
  });
  getStudentCourseAccess.mockResolvedValue({ hasAccess: true, completedLessonIds: new Set() });
  getCourseBySlug.mockResolvedValue({ modules: [] });
  getReaderBlocks.mockResolvedValue({ blocks: [{ id: "t", type: "text", body: "x" }], lockedBlocks: 0 });
}

describe("getLessonPlayerData (T-122)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("una lección de solo lectura no lanza: sin video, con lectura y bloques", async () => {
    wire({ duration: 0, video: { video_id: null, video_provider: null }, hasReading: true });
    const d = await getLessonPlayerData(LESSON);
    expect(d).toMatchObject({ videoId: null, hasVideo: false, hasReading: true, readConfirmed: false, durationSeconds: 0 });
    expect(d!.blocks).toHaveLength(1);
    expect(getReaderBlocks).toHaveBeenCalledWith(expect.anything(), false);
  });

  it("una lección con video: videoId, hasVideo y confirmación leída de la base", async () => {
    wire({
      duration: 600, video: { video_id: "abc", video_provider: "youtube" }, hasReading: true,
      progress: { seconds_watched: 10, completed: false, read_confirmed_at: "2026-12-13T10:00:00Z" },
    });
    const d = await getLessonPlayerData(LESSON);
    expect(d).toMatchObject({ videoId: "abc", hasVideo: true, readConfirmed: true });
    expect(getReaderBlocks).toHaveBeenCalledWith(expect.anything(), true);
  });

  it("un video de otro proveedor sigue siendo un error", async () => {
    wire({ duration: 600, video: { video_id: "abc", video_provider: "vimeo" }, hasReading: false });
    await expect(getLessonPlayerData(LESSON)).rejects.toThrow();
  });
});
