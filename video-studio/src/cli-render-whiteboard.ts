import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { loadWorkspaceEnv } from "./render-lesson";
import { renderWhiteboardToMp4 } from "./render-whiteboard";
import { WhiteboardStoryboardSchema } from "../../src/lib/whiteboard-schema";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const STUDIO_ROOT = path.resolve(__dirname, "..");

export async function processWhiteboardJob(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: SupabaseClient<any>,
  job: { id: string; user_id: string; resource_id: string | null },
): Promise<void> {
  const videoId = job.resource_id;
  if (!videoId) {
    await supabase
      .from("background_jobs")
      .update({
        status: "failed",
        error_message: "Missing whiteboard video ID",
        completed_at: new Date().toISOString(),
      })
      .eq("id", job.id);
    return;
  }

  // Atomic optimistic claim: only 1 worker/runner executes a pending job
  const { data: claimed } = await supabase
    .from("background_jobs")
    .update({ status: "running" })
    .eq("id", job.id)
    .eq("status", "pending")
    .select("id")
    .maybeSingle();

  if (!claimed) {
    return;
  }

  const outMp4 = path.join(STUDIO_ROOT, "out", `wb-${job.id}.mp4`);
  fs.mkdirSync(path.dirname(outMp4), { recursive: true });

  try {
    const { data: row, error: fetchErr } = await supabase
      .from("whiteboard_videos")
      .select("id, user_id, storyboard_json, render_hash, attempt_count")
      .eq("id", videoId)
      .eq("user_id", job.user_id)
      .single();

    if (fetchErr || !row) {
      throw new Error(fetchErr?.message || "Whiteboard video record not found or unauthorized.");
    }

    await supabase
      .from("whiteboard_videos")
      .update({
        status: "rendering",
        progress: 5,
        error_message: null,
        attempt_count: (row.attempt_count ?? 0) + 1,
        updated_at: new Date().toISOString(),
      })
      .eq("id", videoId)
      .eq("user_id", job.user_id);

    const parsedStoryboard = WhiteboardStoryboardSchema.parse(row.storyboard_json);

    let lastReportedPct = 5;
    const rendered = await renderWhiteboardToMp4({
      storyboard: parsedStoryboard,
      outputPath: outMp4,
      onProgress: (pct) => {
        if (pct - lastReportedPct >= 8 || pct === 100) {
          lastReportedPct = pct;
          void supabase
            .from("whiteboard_videos")
            .update({ progress: pct, updated_at: new Date().toISOString() })
            .eq("id", videoId)
            .eq("user_id", job.user_id);
        }
      },
    });

    const storagePath = `${job.user_id}/${videoId}.mp4`;
    const fileBuf = fs.readFileSync(rendered.outputPath);

    const { error: uploadErr } = await supabase.storage
      .from("whiteboard-videos")
      .upload(storagePath, fileBuf, {
        contentType: "video/mp4",
        upsert: true,
      });

    if (uploadErr) {
      throw new Error(`Storage upload failed: ${uploadErr.message}`);
    }

    // Remove audioUrls from persisted storyboard json to keep DB small
    const cleanedStoryboard = {
      ...rendered.storyboard,
      scenes: rendered.storyboard.scenes.map(({ audioUrl: _omit, ...rest }) => rest),
    };
    delete cleanedStoryboard.audioUrl;

    await supabase
      .from("whiteboard_videos")
      .update({
        status: "ready",
        progress: 100,
        storage_path: storagePath,
        duration_seconds: rendered.durationSeconds,
        storyboard_json: cleanedStoryboard,
        error_message: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", videoId)
      .eq("user_id", job.user_id);

    await supabase
      .from("background_jobs")
      .update({
        status: "done",
        completed_at: new Date().toISOString(),
      })
      .eq("id", job.id);

    if (fs.existsSync(outMp4)) {
      fs.unlinkSync(outMp4);
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await supabase
      .from("whiteboard_videos")
      .update({
        status: "failed",
        error_message: message.slice(0, 500),
        updated_at: new Date().toISOString(),
      })
      .eq("id", videoId)
      .eq("user_id", job.user_id);

    await supabase
      .from("background_jobs")
      .update({
        status: "failed",
        error_message: message.slice(0, 500),
        completed_at: new Date().toISOString(),
      })
      .eq("id", job.id);

    if (fs.existsSync(outMp4)) {
      fs.unlinkSync(outMp4);
    }
  }
}

async function runCli() {
  const args = process.argv.slice(2);
  const idx = args.indexOf("--job-id");
  if (idx === -1) return;

  const jobId = args[idx + 1];
  if (!jobId) throw new Error("Missing value for --job-id");

  loadWorkspaceEnv();
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  }

  const supabase = createClient<any>(url, serviceKey);
  const { data: job, error } = await supabase
    .from("background_jobs")
    .select("id, user_id, resource_id")
    .eq("id", jobId)
    .single();

  if (error || !job) {
    throw new Error(error?.message || `Job ${jobId} not found`);
  }

  await processWhiteboardJob(supabase, job);
}

// Only auto-execute CLI mode if explicitly invoked as cli-render-whiteboard.ts
if (process.argv[1]?.includes("cli-render-whiteboard")) {
  runCli().catch((err) => {
    console.error("[Whiteboard CLI Render Error]", err);
    process.exit(1);
  });
}
