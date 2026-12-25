import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

import { loadWorkspaceEnv, renderLessonToMp4 } from "./render-lesson";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const STUDIO_ROOT = path.resolve(__dirname, "..");

function parseArgs() {
  const args = process.argv.slice(2);
  const map = new Map<string, string>();
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a?.startsWith("--")) {
      const next = args[i + 1];
      if (next && !next.startsWith("--")) {
        map.set(a.slice(2), next);
        i++;
      } else {
        map.set(a.slice(2), "true");
      }
    }
  }
  return map;
}

async function main() {
  loadWorkspaceEnv();
  const args = parseArgs();

  const itemId = args.get("itemId");
  const customTitle = args.get("title");
  const customTopic = args.get("topic") || "Computer Science";
  const customContent = args.get("content");

  const jobId = itemId ? `item-${itemId.slice(0, 8)}-${Date.now()}` : `demo-${Date.now()}`;
  const outMp4 = path.resolve(
    args.get("out") || path.join(STUDIO_ROOT, "out", `${jobId}.mp4`),
  );

  let title = customTitle || "How LSM-Trees Speed Up Writes";
  let topic = customTopic;
  let content =
    customContent ||
    `Databases built for heavy write throughput use Log-Structured Merge-Trees (LSM-Trees) instead of updating B-Tree pages in place.
Every incoming write first hits an append-only Write-Ahead Log and an in-memory sorted MemTable.
When the MemTable fills, it flushes sequentially to disk as an immutable Sorted String Table (SSTable).
Background compaction merges overlapping SSTables in sorted order so reads stay fast while writes avoid random disk seeks.`;

  if (itemId) {
    const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !serviceKey) {
      throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY required for --itemId");
    }
    const supabase = createClient(url, serviceKey);
    const { data: item, error } = await supabase
      .from("roadmap_items")
      .select("title, content, phase, roadmap_id")
      .eq("id", itemId)
      .maybeSingle();
    if (error || !item || !item.content) {
      throw new Error(`Could not load lesson ${itemId}: ${error?.message || "no content"}`);
    }
    const { data: roadmap } = await supabase
      .from("roadmaps")
      .select("topic")
      .eq("id", item.roadmap_id)
      .maybeSingle();
    title = item.title;
    topic = roadmap?.topic || item.phase || customTopic;
    content = item.content;
  }

  console.log(`[Remotion Studio] Rendering 1920x1080 MP4 for "${title}"...`);
  const result = await renderLessonToMp4({
    jobId,
    title,
    topic,
    content,
    outputMp4Path: outMp4,
  });
  console.log(
    `[Remotion Studio] Rendered ${result.scenesCount} scenes (${result.durationSec}s) -> ${result.outputMp4Path}`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
