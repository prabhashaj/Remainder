import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/integrations/supabase/types";
import { getAiApiKey } from "@/lib/ai-gateway.server";
import {
  generateWhiteboardStoryboard,
  regenerateWhiteboardScene,
} from "@/lib/agents/whiteboard-director.server";
import { LIMITS, isSubscriptionPremium } from "@/lib/limits";
import { checkRateLimit } from "@/lib/rate-limit.server";
import { synthesizeAndSyncStoryboardTts } from "@/lib/tts-sync.server";
import { resolveSceneLayout, validateSceneLayout } from "@/lib/whiteboard-layout";
import {
  WhiteboardStoryboardSchema,
  recomputeStoryboardTiming,
  type FlaggedClaim,
  type WhiteboardStoryboard,
  type WhiteboardTone,
} from "@/lib/whiteboard-schema";

export interface WhiteboardVideoSummary {
  id: string;
  topic: string;
  title: string;
  durationSec: number;
  tone: string;
  language: string;
  voice: string;
  status: "draft" | "queued" | "rendering" | "ready" | "failed";
  progress: number;
  durationSeconds: number | null;
  errorMessage: string | null;
  attemptCount: number;
  signedDownloadUrl: string | null;
  createdAt: string;
  updatedAt: string;
  storyboard: WhiteboardStoryboard;
  flaggedClaims: FlaggedClaim[];
}

export function computeStoryboardRenderHash(storyboard: WhiteboardStoryboard): string {
  const canonical = {
    palette: storyboard.palette,
    voice: storyboard.voice,
    language: storyboard.language,
    scenes: storyboard.scenes.map((s) => ({
      id: s.id,
      title: s.title,
      narration: s.narration.trim(),
      elements: s.elements,
    })),
  };
  return createHash("sha256").update(JSON.stringify(canonical)).digest("hex").slice(0, 32);
}

async function getUserDailyLimits(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<{
  isPremium: boolean;
  maxGenerationsPerDay: number;
  maxRendersPerDay: number;
}> {
  const { data: sub } = await supabase
    .from("subscriptions")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();

  const premium = isSubscriptionPremium(sub);
  const cfg = premium ? LIMITS.PREMIUM : LIMITS.FREE;
  return {
    isPremium: premium,
    maxGenerationsPerDay: cfg.WHITEBOARD_VIDEOS_PER_DAY,
    maxRendersPerDay: cfg.WHITEBOARD_RENDERS_PER_DAY,
  };
}

function stripAudioUrlsForStorage(sb: WhiteboardStoryboard): WhiteboardStoryboard {
  const cleaned = {
    ...sb,
    scenes: sb.scenes.map(({ audioUrl: _drop, ...rest }) => rest),
  };
  delete cleaned.audioUrl;
  return cleaned;
}

async function buildSignedDownloadUrl(
  supabase: SupabaseClient<Database>,
  storagePath: string | null,
): Promise<string | null> {
  if (!storagePath) return null;
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin.storage
      .from("whiteboard-videos")
      .createSignedUrl(storagePath, 3600);
    if (error || !data?.signedUrl) {
      // Fallback to authenticated RLS client signed URL
      const { data: userData } = await supabase.storage
        .from("whiteboard-videos")
        .createSignedUrl(storagePath, 3600);
      return userData?.signedUrl ?? null;
    }
    return data.signedUrl;
  } catch {
    return null;
  }
}

function toSummary(
  row: Database["public"]["Tables"]["whiteboard_videos"]["Row"],
  signedUrl: string | null,
): WhiteboardVideoSummary {
  const storyboard = WhiteboardStoryboardSchema.parse(row.storyboard_json);
  const flaggedClaims = Array.isArray(row.flagged_claims)
    ? (row.flagged_claims as unknown as FlaggedClaim[])
    : storyboard.flaggedClaims;

  return {
    id: row.id,
    topic: row.topic,
    title: row.title,
    durationSec: row.duration_sec,
    tone: row.tone,
    language: row.language,
    voice: row.voice,
    status: row.status as WhiteboardVideoSummary["status"],
    progress: row.progress,
    durationSeconds: row.duration_seconds,
    errorMessage: row.error_message,
    attemptCount: row.attempt_count,
    signedDownloadUrl: signedUrl,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    storyboard,
    flaggedClaims,
  };
}

export async function createDynamicWhiteboardDraft(params: {
  supabase: SupabaseClient<Database>;
  userId: string;
  topic: string;
  durationSec: number;
  tone: WhiteboardTone;
  language: string;
  voice: string;
  focusNotes?: string;
}): Promise<WhiteboardVideoSummary> {
  const { supabase, userId } = params;
  const { maxGenerationsPerDay } = await getUserDailyLimits(supabase, userId);

  // Per-minute burst protection + daily cost cap
  await checkRateLimit(supabase, userId, "whiteboard_burst", 6, 5);
  await checkRateLimit(supabase, userId, "whiteboard_generate_daily", maxGenerationsPerDay, 1440);

  if (!getAiApiKey()) {
    throw new Error("Server AI key is not configured.");
  }

  // Generate dynamic storyboard with zero visual caching
  const storyboard = await generateWhiteboardStoryboard({
    topic: params.topic,
    durationSec: params.durationSec,
    tone: params.tone,
    language: params.language,
    voice: params.voice,
    ...(params.focusNotes ? { focusNotes: params.focusNotes } : {}),
  });

  const renderHash = computeStoryboardRenderHash(storyboard);

  const { data: inserted, error } = await supabase
    .from("whiteboard_videos")
    .insert({
      user_id: userId,
      topic: params.topic,
      title: storyboard.title,
      duration_sec: params.durationSec,
      tone: params.tone,
      language: params.language,
      voice: params.voice,
      storyboard_json: stripAudioUrlsForStorage(storyboard) as unknown as Json,
      flagged_claims: storyboard.flaggedClaims as unknown as Json,
      render_hash: renderHash,
      status: "draft",
      progress: 0,
    })
    .select("*")
    .single();

  if (error || !inserted) {
    throw new Error(error?.message || "Failed to save whiteboard storyboard.");
  }

  return toSummary(inserted, null);
}

export async function saveEditedStoryboard(params: {
  supabase: SupabaseClient<Database>;
  userId: string;
  videoId: string;
  storyboard: WhiteboardStoryboard;
}): Promise<WhiteboardVideoSummary> {
  const { supabase, userId, videoId } = params;
  const validated = WhiteboardStoryboardSchema.parse(params.storyboard);

  for (const scene of validated.scenes) {
    const violations = validateSceneLayout(resolveSceneLayout(scene.elements));
    if (violations.length > 0) {
      throw new Error(violations[0]?.message || "Scene elements overlap or overflow.");
    }
  }

  const timed = recomputeStoryboardTiming(validated);
  const cleaned = stripAudioUrlsForStorage(timed);
  const renderHash = computeStoryboardRenderHash(cleaned);

  const { data: updated, error } = await supabase
    .from("whiteboard_videos")
    .update({
      title: cleaned.title,
      tone: cleaned.tone,
      language: cleaned.language,
      voice: cleaned.voice,
      storyboard_json: cleaned as unknown as Json,
      flagged_claims: cleaned.flaggedClaims as unknown as Json,
      render_hash: renderHash,
      status: "draft",
      progress: 0,
      error_message: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", videoId)
    .eq("user_id", userId)
    .select("*")
    .single();

  if (error || !updated) {
    throw new Error(error?.message || "Failed to update storyboard (unauthorized or missing).");
  }

  return toSummary(updated, null);
}

export async function regenerateSingleSceneForUser(params: {
  supabase: SupabaseClient<Database>;
  userId: string;
  videoId: string;
  sceneId: string;
  instruction?: string;
}): Promise<WhiteboardVideoSummary> {
  const { supabase, userId, videoId, sceneId, instruction } = params;
  await checkRateLimit(supabase, userId, "whiteboard_scene_regen", 25, 60);

  const { data: row, error } = await supabase
    .from("whiteboard_videos")
    .select("*")
    .eq("id", videoId)
    .eq("user_id", userId)
    .single();

  if (error || !row) {
    throw new Error("Whiteboard project not found or access denied.");
  }

  const currentStoryboard = WhiteboardStoryboardSchema.parse(row.storyboard_json);
  const regenerated = await regenerateWhiteboardScene({
    storyboard: currentStoryboard,
    sceneId,
    ...(instruction ? { instruction } : {}),
  });

  return saveEditedStoryboard({
    supabase,
    userId,
    videoId,
    storyboard: regenerated,
  });
}

export async function synthesizePreviewVoiceoverForUser(params: {
  supabase: SupabaseClient<Database>;
  userId: string;
  videoId: string;
}): Promise<{
  storyboard: WhiteboardStoryboard;
  cacheHits: number;
  synthesizedCount: number;
}> {
  const { supabase, userId, videoId } = params;
  await checkRateLimit(supabase, userId, "whiteboard_tts_preview", 30, 60);

  const { data: row, error } = await supabase
    .from("whiteboard_videos")
    .select("*")
    .eq("id", videoId)
    .eq("user_id", userId)
    .single();

  if (error || !row) {
    throw new Error("Whiteboard project not found or access denied.");
  }

  const sb = WhiteboardStoryboardSchema.parse(row.storyboard_json);
  const ttsResult = await synthesizeAndSyncStoryboardTts(sb, {
    includeDataUrlAudio: true,
  });

  const persisted = stripAudioUrlsForStorage(ttsResult.storyboard);
  await supabase
    .from("whiteboard_videos")
    .update({
      storyboard_json: persisted as unknown as Json,
      render_hash: computeStoryboardRenderHash(persisted),
      updated_at: new Date().toISOString(),
    })
    .eq("id", videoId)
    .eq("user_id", userId);

  return {
    storyboard: ttsResult.storyboard,
    cacheHits: ttsResult.cacheHits,
    synthesizedCount: ttsResult.synthesizedCount,
  };
}

function triggerBackgroundCliRenderer(jobId: string): void {
  const cliScript = path.resolve(
    process.cwd(),
    "video-studio",
    "src",
    "cli-render-whiteboard.ts",
  );
  if (!fs.existsSync(cliScript)) {
    console.warn(`[Whiteboard] Missing CLI renderer script at ${cliScript}`);
    return;
  }

  const child = spawn("bun", ["run", cliScript, "--job-id", jobId], {
    cwd: process.cwd(),
    detached: true,
    stdio: "ignore",
  });
  child.unref();
}

export async function enqueueWhiteboardMp4Render(params: {
  supabase: SupabaseClient<Database>;
  userId: string;
  videoId: string;
  forceRerender?: boolean;
}): Promise<WhiteboardVideoSummary> {
  const { supabase, userId, videoId, forceRerender } = params;

  const { data: row, error } = await supabase
    .from("whiteboard_videos")
    .select("*")
    .eq("id", videoId)
    .eq("user_id", userId)
    .single();

  if (error || !row) {
    throw new Error("Whiteboard project not found or access denied.");
  }

  if (row.status === "queued" || row.status === "rendering") {
    return toSummary(row, null);
  }

  const sb = WhiteboardStoryboardSchema.parse(row.storyboard_json);
  const renderHash = computeStoryboardRenderHash(sb);

  // Check per-user render cache for identical storyboard content
  if (!forceRerender) {
    const { data: cached } = await supabase
      .from("whiteboard_videos")
      .select("storage_path, duration_seconds")
      .eq("user_id", userId)
      .eq("render_hash", renderHash)
      .eq("status", "ready")
      .not("storage_path", "is", null)
      .limit(1)
      .maybeSingle();

    if (cached?.storage_path) {
      const signed = await buildSignedDownloadUrl(supabase, cached.storage_path);
      if (signed) {
        const { data: reusedRow } = await supabase
          .from("whiteboard_videos")
          .update({
            status: "ready",
            progress: 100,
            storage_path: cached.storage_path,
            duration_seconds: cached.duration_seconds,
            error_message: null,
            updated_at: new Date().toISOString(),
          })
          .eq("id", videoId)
          .eq("user_id", userId)
          .select("*")
          .single();

        if (reusedRow) {
          return toSummary(reusedRow, signed);
        }
      }
    }
  }

  // Enforce per-user daily MP4 render cost limit before enqueuing
  const { maxRendersPerDay } = await getUserDailyLimits(supabase, userId);
  await checkRateLimit(supabase, userId, "whiteboard_render_daily", maxRendersPerDay, 1440);

  await supabase
    .from("whiteboard_videos")
    .update({
      status: "queued",
      progress: 2,
      render_hash: renderHash,
      error_message: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", videoId)
    .eq("user_id", userId);

  const { data: jobRow, error: jobErr } = await supabase
    .from("background_jobs")
    .insert({
      user_id: userId,
      job_type: "render_whiteboard_video",
      resource_id: videoId,
      status: "pending",
    })
    .select("id")
    .single();

  if (jobErr || !jobRow) {
    throw new Error(jobErr?.message || "Failed to enqueue render job.");
  }

  if (process.env["WHITEBOARD_EXTERNAL_WORKER_ONLY"] !== "true") {
    triggerBackgroundCliRenderer(jobRow.id);
  }

  const { data: refreshed } = await supabase
    .from("whiteboard_videos")
    .select("*")
    .eq("id", videoId)
    .eq("user_id", userId)
    .single();

  return toSummary(refreshed ?? row, null);
}

export async function getUserWhiteboardStatus(params: {
  supabase: SupabaseClient<Database>;
  userId: string;
  videoId: string;
}): Promise<WhiteboardVideoSummary> {
  const { data: row, error } = await supabase
    .from("whiteboard_videos")
    .select("*")
    .eq("id", params.videoId)
    .eq("user_id", params.userId)
    .single();

  if (error || !row) {
    throw new Error("Whiteboard project not found or access denied.");
  }

  const signed =
    row.status === "ready"
      ? await buildSignedDownloadUrl(params.supabase, row.storage_path)
      : null;

  return toSummary(row, signed);
}

export async function listUserWhiteboardsAndQuota(params: {
  supabase: SupabaseClient<Database>;
  userId: string;
}): Promise<{
  items: WhiteboardVideoSummary[];
  limits: { maxGenerationsPerDay: number; maxRendersPerDay: number; isPremium: boolean };
}> {
  const { supabase, userId } = params;
  const [rowsRes, quota] = await Promise.all([
    supabase
      .from("whiteboard_videos")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(12),
    getUserDailyLimits(supabase, userId),
  ]);

  const rows = rowsRes.data ?? [];
  const items = await Promise.all(
    rows.map(async (row) => {
      const signed =
        row.status === "ready"
          ? await buildSignedDownloadUrl(supabase, row.storage_path)
          : null;
      return toSummary(row, signed);
    }),
  );

  return { items, limits: quota };
}
