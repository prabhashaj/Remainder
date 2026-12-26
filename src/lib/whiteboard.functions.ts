import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  analyzePromptIntent,
  OFF_TOPIC_REFUSAL_MESSAGE,
} from "@/lib/agent-guardrails";
import {
  WhiteboardStoryboardSchema,
  WhiteboardToneSchema,
} from "@/lib/whiteboard-schema";

export const generateWhiteboardDraftFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) =>
    z
      .object({
        topic: z.string().min(2).max(200),
        durationSec: z.number().int().min(15).max(90).default(30),
        tone: WhiteboardToneSchema.default("clear"),
        language: z.string().min(2).max(16).default("en"),
        voice: z.string().min(2).max(80).default("en-US-AndrewNeural"),
        focusNotes: z.string().max(320).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const intent = analyzePromptIntent(data.topic);
    if (intent.scope === "off_topic") {
      return {
        success: false as const,
        error: OFF_TOPIC_REFUSAL_MESSAGE,
      };
    }

    try {
      const { createDynamicWhiteboardDraft } = await import(
        "@/lib/whiteboard-service.server"
      );
      const video = await createDynamicWhiteboardDraft({
        supabase: context.supabase,
        userId: context.userId,
        topic: data.topic.trim(),
        durationSec: data.durationSec,
        tone: data.tone,
        language: data.language,
        voice: data.voice,
        ...(data.focusNotes?.trim() ? { focusNotes: data.focusNotes.trim() } : {}),
      });
      return { success: true as const, video };
    } catch (err) {
      return {
        success: false as const,
        error: err instanceof Error ? err.message : "Failed to generate whiteboard storyboard.",
      };
    }
  });

export const saveWhiteboardStoryboardFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) =>
    z
      .object({
        videoId: z.string().uuid(),
        storyboard: WhiteboardStoryboardSchema,
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    try {
      const { saveEditedStoryboard } = await import(
        "@/lib/whiteboard-service.server"
      );
      const video = await saveEditedStoryboard({
        supabase: context.supabase,
        userId: context.userId,
        videoId: data.videoId,
        storyboard: data.storyboard,
      });
      return { success: true as const, video };
    } catch (err) {
      return {
        success: false as const,
        error: err instanceof Error ? err.message : "Failed to save storyboard changes.",
      };
    }
  });

export const regenerateWhiteboardSceneFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) =>
    z
      .object({
        videoId: z.string().uuid(),
        sceneId: z.string().min(1),
        instruction: z.string().max(240).optional(),
        fallbackStoryboard: WhiteboardStoryboardSchema.optional(),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    try {
      const { regenerateSingleSceneForUser } = await import(
        "@/lib/whiteboard-service.server"
      );
      const video = await regenerateSingleSceneForUser({
        supabase: context.supabase,
        userId: context.userId,
        videoId: data.videoId,
        sceneId: data.sceneId,
        ...(data.instruction?.trim()
          ? { instruction: data.instruction.trim() }
          : {}),
        ...(data.fallbackStoryboard
          ? { fallbackStoryboard: data.fallbackStoryboard }
          : {}),
      });
      return { success: true as const, video };
    } catch (err) {
      return {
        success: false as const,
        error: err instanceof Error ? err.message : "Failed to regenerate scene.",
      };
    }
  });

export const synthesizeWhiteboardTtsFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) =>
    z
      .object({
        videoId: z.string().uuid(),
        fallbackStoryboard: WhiteboardStoryboardSchema.optional(),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    try {
      const { synthesizePreviewVoiceoverForUser } = await import(
        "@/lib/whiteboard-service.server"
      );
      const result = await synthesizePreviewVoiceoverForUser({
        supabase: context.supabase,
        userId: context.userId,
        videoId: data.videoId,
        ...(data.fallbackStoryboard
          ? { fallbackStoryboard: data.fallbackStoryboard }
          : {}),
      });
      return { success: true as const, ...result };
    } catch (err) {
      return {
        success: false as const,
        error: err instanceof Error ? err.message : "Failed to synthesize voiceover.",
      };
    }
  });

export const enqueueWhiteboardRenderFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) =>
    z
      .object({
        videoId: z.string().uuid(),
        forceRerender: z.boolean().optional(),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    try {
      const { enqueueWhiteboardMp4Render } = await import(
        "@/lib/whiteboard-service.server"
      );
      const video = await enqueueWhiteboardMp4Render({
        supabase: context.supabase,
        userId: context.userId,
        videoId: data.videoId,
        ...(data.forceRerender !== undefined
          ? { forceRerender: data.forceRerender }
          : {}),
      });
      return { success: true as const, video };
    } catch (err) {
      return {
        success: false as const,
        error: err instanceof Error ? err.message : "Failed to queue MP4 render.",
      };
    }
  });

export const getWhiteboardStatusFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) =>
    z.object({ videoId: z.string().uuid() }).parse(data),
  )
  .handler(async ({ data, context }) => {
    try {
      const { getUserWhiteboardStatus } = await import(
        "@/lib/whiteboard-service.server"
      );
      const video = await getUserWhiteboardStatus({
        supabase: context.supabase,
        userId: context.userId,
        videoId: data.videoId,
      });
      return { success: true as const, video };
    } catch (err) {
      return {
        success: false as const,
        error: err instanceof Error ? err.message : "Failed to load render status.",
      };
    }
  });

export const listUserWhiteboardsFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    try {
      const { listUserWhiteboardsAndQuota } = await import(
        "@/lib/whiteboard-service.server"
      );
      const data = await listUserWhiteboardsAndQuota({
        supabase: context.supabase,
        userId: context.userId,
      });
      return { success: true as const, ...data };
    } catch (err) {
      return {
        success: false as const,
        error: err instanceof Error ? err.message : "Failed to fetch whiteboard videos.",
        items: [],
        limits: { maxGenerationsPerDay: 8, maxRendersPerDay: 4, isPremium: false },
      };
    }
  });

export const saveWhiteboardToLibraryFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) =>
    z
      .object({
        videoId: z.string().min(1),
        storyboard: WhiteboardStoryboardSchema,
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    try {
      const { saveWhiteboardVideoToLibrary } = await import(
        "@/lib/whiteboard-service.server"
      );
      const saved = await saveWhiteboardVideoToLibrary({
        supabase: context.supabase,
        userId: context.userId,
        videoId: data.videoId,
        storyboard: data.storyboard,
      });
      return { success: true as const, ...saved };
    } catch (err) {
      return {
        success: false as const,
        error: err instanceof Error ? err.message : "Failed to save video to Library.",
      };
    }
  });
