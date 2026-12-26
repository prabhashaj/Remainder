import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { loadWorkspaceEnv, renderLessonToMp4 } from "./render-lesson";
import { processWhiteboardJob } from "./cli-render-whiteboard";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const STUDIO_ROOT = path.resolve(__dirname, "..");

const POLL_INTERVAL_MS = 4000;

async function processOneJob(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: SupabaseClient<any>,
  job: { id: string; user_id: string; resource_id: string | null },
) {
  const itemId = job.resource_id;
  if (!itemId) {
    await supabase
      .from("background_jobs")
      .update({ status: "failed", error_message: "Missing lesson itemId", completed_at: new Date().toISOString() })
      .eq("id", job.id);
    return;
  }

  await supabase.from("background_jobs").update({ status: "running" }).eq("id", job.id);
  await supabase.from("lesson_videos").upsert(
    {
      roadmap_item_id: itemId,
      user_id: job.user_id,
      status: "rendering",
      updated_at: new Date().toISOString(),
    },
    { onConflict: "roadmap_item_id" },
  );

  const outMp4 = path.join(STUDIO_ROOT, "out", `job-${job.id}.mp4`);

  try {
    const { data: item, error: itemErr } = await supabase
      .from("roadmap_items")
      .select("id, title, phase, content, roadmap_id")
      .eq("id", itemId)
      .maybeSingle();

    if (itemErr || !item || !item.content) {
      throw new Error("Lesson content not found");
    }

    const { data: roadmap } = await supabase
      .from("roadmaps")
      .select("topic")
      .eq("id", item.roadmap_id)
      .maybeSingle();

    const topic = roadmap?.topic || item.phase || "Course Lesson";
    console.log(`[Video Worker] Rendering job ${job.id} (${item.title})...`);

    const rendered = await renderLessonToMp4({
      jobId: job.id,
      title: item.title,
      topic,
      content: item.content,
      outputMp4Path: outMp4,
    });

    const storagePath = `${itemId}/${job.id}.mp4`;
    const fileBuf = fs.readFileSync(rendered.outputMp4Path);

    const { error: uploadErr } = await supabase.storage
      .from("lesson-videos")
      .upload(storagePath, fileBuf, {
        contentType: "video/mp4",
        upsert: true,
      });

    if (uploadErr) {
      throw new Error(`Storage upload failed: ${uploadErr.message}`);
    }

    const { data: publicUrlData } = supabase.storage
      .from("lesson-videos")
      .getPublicUrl(storagePath);

    await supabase.from("lesson_videos").upsert(
      {
        roadmap_item_id: itemId,
        user_id: job.user_id,
        status: "ready",
        video_url: publicUrlData.publicUrl,
        storage_path: storagePath,
        duration_seconds: rendered.durationSec,
        title: item.title,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "roadmap_item_id" },
    );

    await supabase
      .from("background_jobs")
      .update({ status: "done", completed_at: new Date().toISOString() })
      .eq("id", job.id);

    console.log(`[Video Worker] Completed job ${job.id} -> ${publicUrlData.publicUrl}`);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[Video Worker] Job ${job.id} failed:`, message);

    await supabase
      .from("lesson_videos")
      .upsert(
        {
          roadmap_item_id: itemId,
          user_id: job.user_id,
          status: "failed",
          error_message: message,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "roadmap_item_id" },
      );

    await supabase
      .from("background_jobs")
      .update({
        status: "failed",
        error_message: message,
        completed_at: new Date().toISOString(),
      })
      .eq("id", job.id);
  } finally {
    fs.rmSync(outMp4, { force: true });
  }
}

async function main() {
  loadWorkspaceEnv();
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceKey) {
    throw new Error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY for video worker.");
  }

  const supabase = createClient<any>(url, serviceKey);
  console.log(
    "[Video Worker] Polling background_jobs for render_lesson_video & render_whiteboard_video...",
  );

  while (true) {
    try {
      const { data: jobs, error } = await supabase
        .from("background_jobs")
        .select("id, user_id, resource_id, job_type")
        .in("job_type", ["render_lesson_video", "render_whiteboard_video"])
        .eq("status", "pending")
        .order("created_at", { ascending: true })
        .limit(1);

      if (!error && jobs && jobs.length > 0 && jobs[0]) {
        const job = jobs[0];
        if (job.job_type === "render_whiteboard_video") {
          await processWhiteboardJob(supabase, job);
        } else {
          await processOneJob(supabase, job);
        }
      }
    } catch (err) {
      console.error("[Video Worker] Poll error:", err);
    }

    await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
