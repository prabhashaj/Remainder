import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { analyzePromptIntent, OFF_TOPIC_REFUSAL_MESSAGE } from "@/lib/agent-guardrails";
import { generateCourseReel, generateCustomCourseVideo } from "@/lib/agents/course-reel.server";
import { getAiApiKey } from "@/lib/ai-gateway.server";
import { checkRateLimit } from "@/lib/rate-limit.server";

export type RenderedVideoStatus = {
  status: "none" | "queued" | "rendering" | "ready" | "failed";
  videoUrl?: string | null;
  durationSeconds?: number | null;
  title?: string | null;
  errorMessage?: string | null;
};

export const generateLessonReel = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) =>
    z
      .object({
        itemId: z.string().min(1).max(100),
        force: z.boolean().optional(),
        focus: z.string().max(240).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    try {
      await checkRateLimit(context.supabase, context.userId, "generate_lesson_reel", 40, 60);
    } catch {
      return { success: false, error: "Too many requests. Please try again in a moment." };
    }

    const key = getAiApiKey();
    if (!key) return { success: false, error: "AI is not configured." };

    return generateCourseReel({
      itemId: data.itemId,
      force: data.force ?? false,
      focus: data.focus ?? "",
      apiKey: key,
      supabase: context.supabase,
    });
  });

/** Generate an interactive 16:9 concept video from any user topic on the Videos Studio page. */
export const generateStudioVideo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) =>
    z
      .object({
        topic: z.string().min(2).max(200),
        focus: z.string().max(300).optional(),
        depth: z.enum(["intuition", "deep_dive", "exam_prep"]).optional(),
        notes: z.string().max(4000).optional(),
        force: z.boolean().optional(),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const intent = analyzePromptIntent(data.topic);
    if (intent.scope === "off_topic") {
      return { success: false, error: OFF_TOPIC_REFUSAL_MESSAGE };
    }

    try {
      await checkRateLimit(context.supabase, context.userId, "generate_lesson_reel", 40, 60);
    } catch {
      return { success: false, error: "Too many requests. Please try again in a moment." };
    }

    const key = getAiApiKey();
    if (!key) return { success: false, error: "AI is not configured." };

    return generateCustomCourseVideo({
      topic: data.topic,
      ...(data.focus ? { focus: data.focus } : {}),
      ...(data.depth ? { depth: data.depth } : {}),
      ...(data.notes ? { notes: data.notes } : {}),
      force: data.force ?? false,
      apiKey: key,
      supabase: context.supabase,
    });
  });

/** Check whether a 1920x1080 rendered MP4 exists or is currently rendering in background_jobs. */
export const fetchLessonVideoStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => z.object({ itemId: z.string().min(1).max(100) }).parse(data))
  .handler(async ({ data, context }): Promise<RenderedVideoStatus> => {
    try {
      const { data: row, error } = await context.supabase
        .from("lesson_videos" as never)
        .select("status, video_url, duration_seconds, title, error_message")
        .eq("roadmap_item_id", data.itemId)
        .maybeSingle();

      if (!error && row) {
        const r = row as {
          status?: string;
          video_url?: string | null;
          duration_seconds?: number | null;
          title?: string | null;
          error_message?: string | null;
        };
        const validStatus =
          r.status === "queued" ||
          r.status === "rendering" ||
          r.status === "ready" ||
          r.status === "failed"
            ? r.status
            : "none";
        return {
          status: validStatus,
          videoUrl: r.video_url ?? null,
          durationSeconds: r.duration_seconds ?? null,
          title: r.title ?? null,
          errorMessage: r.error_message ?? null,
        };
      }
    } catch {
      // Table not migrated yet; gracefully report none
    }
    return { status: "none" };
  });

/** Queue a headless 1920x1080 Remotion MP4 render job for the background video worker. */
export const requestRenderedLessonVideo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) =>
    z.object({ itemId: z.string().min(1).max(100), force: z.boolean().optional() }).parse(data),
  )
  .handler(async ({ data, context }): Promise<RenderedVideoStatus> => {
    try {
      // Check existing video status first
      if (!data.force) {
        const { data: existing } = await context.supabase
          .from("lesson_videos" as never)
          .select("status, video_url, duration_seconds, title")
          .eq("roadmap_item_id", data.itemId)
          .maybeSingle();
        if (existing) {
          const ex = existing as {
            status?: string;
            video_url?: string | null;
            duration_seconds?: number | null;
            title?: string | null;
          };
          if (ex.status === "ready" || ex.status === "queued" || ex.status === "rendering") {
            return {
              status: ex.status,
              videoUrl: ex.video_url ?? null,
              durationSeconds: ex.duration_seconds ?? null,
              title: ex.title ?? null,
            };
          }
        }
      }

      // Deduplicate pending job
      const { data: pendingJob } = await context.supabase
        .from("background_jobs")
        .select("id")
        .eq("job_type", "render_lesson_video")
        .eq("resource_id", data.itemId)
        .in("status", ["pending", "running"])
        .maybeSingle();

      if (!pendingJob) {
        await context.supabase.from("background_jobs").insert({
          user_id: context.userId,
          job_type: "render_lesson_video",
          resource_id: data.itemId,
          status: "pending",
        });
      }

      await context.supabase.from("lesson_videos" as never).upsert(
        {
          roadmap_item_id: data.itemId,
          user_id: context.userId,
          status: "queued",
          updated_at: new Date().toISOString(),
        } as never,
        { onConflict: "roadmap_item_id" },
      );

      return { status: "queued" };
    } catch {
      return { status: "none" };
    }
  });
