import { generateText } from "ai";
import type { SupabaseClient } from "@supabase/supabase-js";

import courseReelSkillMd from "../../../skills/course-video-reel/SKILL.md?raw";
import type { Database } from "@/integrations/supabase/types";
import {
  createAiGatewayProvider,
  getAiModelName,
  getAiProviderOptions,
} from "@/lib/ai-gateway.server";
import { createLRUCache } from "@/lib/cache.server";
import {
  extractReelJson,
  normalizeLessonReel,
  type LessonReel,
} from "@/lib/course-reel-schema";
import { log } from "@/lib/logger.server";
import { tavilySearch } from "@/lib/tavily.server";
import { normalizeSlug } from "@/lib/universal-cache.server";

type Supabase = SupabaseClient<Database>;

const reelL1 = createLRUCache<LessonReel>({ maxItems: 300, ttlMs: 24 * 60 * 60 * 1000 });

const JSON_SHAPE_EXAMPLE = `
JSON SHAPE (return strictly valid JSON matching these keys):
{
  "title": "Episode Title (4-8 words)",
  "subtitle": "One crisp sentence capturing the core insight",
  "targetMinutes": 3,
  "scenes": [
    {
      "id": "scene-1",
      "kind": "title_hook",
      "badge": "Introduction",
      "title": "Short Headline",
      "sceneObject": "database",
      "hookQuestion": "Why does X behave surprisingly when Y changes?",
      "highlights": ["Mental model", "Core mechanism", "Real tradeoff"],
      "narration": "Conversational spoken script matching the beats.",
      "keyTakeaway": "Crisp 1-sentence bottom caption."
    },
    {
      "id": "scene-2",
      "kind": "visual_story",
      "badge": "Visual Intuition",
      "title": "How It Works",
      "sceneObject": "document",
      "callouts": [
        { "label": "Step A", "detail": "Write new entries to fast memory." },
        { "label": "Step B", "detail": "Merge sorted segments asynchronously." }
      ],
      "narration": "...",
      "keyTakeaway": "..."
    },
    {
      "id": "scene-3",
      "kind": "diagram_flow",
      "badge": "Architecture",
      "title": "Data Flow",
      "sceneObject": "network",
      "nodes": [
        { "id": "n1", "label": "Input", "role": "Source", "detail": "Raw request arrives." },
        { "id": "n2", "label": "Processor", "role": "Transform", "detail": "Validates and routes." }
      ],
      "edges": [{ "from": "n1", "to": "n2", "label": "streams" }],
      "narration": "...",
      "keyTakeaway": "..."
    },
    {
      "id": "scene-4",
      "kind": "code_walkthrough",
      "badge": "Code Trace",
      "title": "Tracing the Logic",
      "sceneObject": "code",
      "language": "python",
      "code": "def step(x):\\n  return x * 2",
      "focusBeats": [
        { "lineStart": 1, "lineEnd": 1, "caption": "Accepts the current state." },
        { "lineStart": 2, "lineEnd": 2, "caption": "Doubles and returns cleanly." }
      ],
      "narration": "...",
      "keyTakeaway": "..."
    },
    {
      "id": "scene-5",
      "kind": "checkpoint_pause",
      "badge": "Quick Check",
      "title": "Test Your Intuition",
      "sceneObject": "scale",
      "question": "What happens if write rate doubles?",
      "options": ["Option A", "Option B", "Option C", "Option D"],
      "correctIndex": 1,
      "explanation": "1 crisp sentence explaining why Option B holds.",
      "narration": "Take a second to predict what happens next before continuing.",
      "keyTakeaway": "Predict behavior before revealing the answer."
    },
    {
      "id": "scene-6",
      "kind": "concept_steps",
      "badge": "Key Takeaways",
      "title": "Remember This",
      "sceneObject": "rocket",
      "steps": [
        { "label": "Anchor 1", "detail": "Concise synthesis rule." },
        { "label": "Anchor 2", "detail": "When to apply it." }
      ],
      "narration": "...",
      "keyTakeaway": "..."
    }
  ]
}`;

function isSafeVisualUrl(url: string): boolean {
  if (!url.startsWith("https://")) return false;
  const lower = url.toLowerCase();
  if (
    lower.includes("avatar") ||
    lower.includes("favicon") ||
    lower.includes("logo") ||
    lower.includes("sprite") ||
    lower.includes("placeholder") ||
    lower.includes("dreamstime") ||
    lower.includes("shutterstock") ||
    lower.includes("istockphoto") ||
    lower.includes("gettyimages") ||
    lower.includes("alamy") ||
    lower.includes("123rf") ||
    lower.includes("depositphotos") ||
    lower.includes("vecteezy") ||
    lower.endsWith(".svg")
  ) {
    return false;
  }
  return true;
}

export async function generateCourseReel(params: {
  itemId: string;
  force?: boolean;
  focus?: string;
  apiKey: string;
  supabase: Supabase;
  traceId?: string;
}): Promise<{
  success: boolean;
  reel?: LessonReel;
  cached?: boolean;
  error?: string;
}> {
  const startedAt = Date.now();
  const { supabase, itemId, apiKey, force = false, focus = "" } = params;
  log(
    "info",
    "agent_start",
    { agent: "course_reel_director", itemId, force },
    { traceId: params.traceId },
  );

  const { data: item, error: itemErr } = await supabase
    .from("roadmap_items")
    .select("id, title, detail, content, phase, parent_id, roadmap_id, images")
    .eq("id", itemId)
    .maybeSingle();

  if (itemErr) return { success: false, error: itemErr.message };
  if (!item) return { success: false, error: "Sub-topic not found." };
  if (!item.content) {
    return { success: false, error: "Lesson content is not ready yet." };
  }

  const [{ data: roadmap }, { data: parent }] = await Promise.all([
    supabase.from("roadmaps").select("topic").eq("id", item.roadmap_id).maybeSingle(),
    item.parent_id
      ? supabase.from("roadmap_items").select("title").eq("id", item.parent_id).maybeSingle()
      : Promise.resolve({ data: null as { title: string } | null }),
  ]);

  const subject = roadmap?.topic ?? item.phase ?? "General";
  const normTopic = normalizeSlug(subject);
  const normSubtopic = normalizeSlug(item.title);
  const normFocus = normalizeSlug(focus || "v2");
  const cacheKey = `${normTopic}:${normSubtopic}:${normFocus}`;

  // 1. Check L1 + L2 cache when not forcing regeneration
  if (!force) {
    const l1Hit = reelL1.get(cacheKey);
    if (l1Hit) {
      return { success: true, reel: l1Hit, cached: true };
    }

    try {
      const { data: dbHit, error: dbErr } = await supabase
        .from("lesson_reel_cache" as never)
        .select("reel")
        .eq("topic_normalized", normTopic)
        .eq("subtopic_normalized", normSubtopic)
        .eq("focus_normalized", normFocus)
        .maybeSingle();

      if (!dbErr && dbHit && typeof (dbHit as { reel?: unknown }).reel === "object") {
        const normalized = normalizeLessonReel((dbHit as { reel: unknown }).reel);
        if (normalized) {
          reelL1.set(cacheKey, normalized);
          return { success: true, reel: normalized, cached: true };
        }
      }
    } catch {
      // Table may not be migrated yet; continue cleanly
    }
  }

  const systemPrompt = `${courseReelSkillMd}\n\n${JSON_SHAPE_EXAMPLE}`;
  const focusInstruction = focus.trim()
    ? `\nSpecial angle: "${focus.trim()}"\n`
    : "";

  const userPrompt = `Subject: ${subject}
Module / Phase: ${parent?.title ?? item.phase}
Lesson Title: ${item.title}
Summary: ${item.detail ?? ""}
${focusInstruction}
Source Lesson Material:
${item.content.slice(0, 4800)}

Output ONLY raw valid JSON matching the schema starting with { and ending with }. Create 5 to 6 tight, rich visual scenes with realistic sceneObject props.`;

  const gateway = createAiGatewayProvider(apiKey);
  const modelName = getAiModelName();
  const model = gateway(modelName);
  const providerOptions = getAiProviderOptions(modelName, "fast");

  // Run fast Tavily image search IN PARALLEL with LLM storyboard generation (zero extra image latency)
  const existingImages = Array.isArray(item.images)
    ? (item.images as Array<{ url?: string }>)
        .map((img) => (typeof img?.url === "string" ? img.url : ""))
        .filter(isSafeVisualUrl)
    : [];

  const tavilyImagesPromise = process.env["TAVILY_API_KEY"]
    ? tavilySearch(`${item.title} ${subject} diagram`, {
        maxResults: 4,
        includeImages: true,
        depth: "basic",
      })
        .then((res) => res.images.map((i) => i.url).filter(isSafeVisualUrl))
        .catch(() => [] as string[])
    : Promise.resolve([] as string[]);

  const llmPromise = (async (): Promise<LessonReel | null> => {
    try {
      const textRes = await generateText({
        model,
        system: systemPrompt,
        prompt: userPrompt,
        maxRetries: 1,
        abortSignal: AbortSignal.timeout(22000),
        ...(providerOptions ? { providerOptions } : {}),
      });
      const parsedJson = extractReelJson(textRes.text);
      return normalizeLessonReel(parsedJson);
    } catch (err) {
      log(
        "warn",
        "course_reel_llm_failed",
        { error: String(err), model: modelName },
        { traceId: params.traceId },
      );
      return null;
    }
  })();

  const [generatedReel, tavilyImagePool] = await Promise.all([
    llmPromise,
    tavilyImagesPromise,
  ]);

  if (!generatedReel) {
    return {
      success: false,
      error: "Video generation timed out or failed. Tap Retry to try again.",
    };
  }

  // Merge Tavily web visuals + lesson visuals into visual scenes
  const imagePool = Array.from(new Set([...tavilyImagePool, ...existingImages]));
  const enrichedScenes = generatedReel.scenes.map((scene, idx) => {
    if (scene.imageUrl || imagePool.length === 0) return scene;
    const wantsBackdrop =
      scene.kind === "title_hook" ||
      scene.kind === "visual_story" ||
      scene.kind === "diagram_flow";
    if (!wantsBackdrop) return scene;

    const picked = imagePool[idx % imagePool.length];
    return picked ? { ...scene, imageUrl: picked } : scene;
  });

  const finalReel: LessonReel = {
    ...generatedReel,
    scenes: enrichedScenes,
  };

  reelL1.set(cacheKey, finalReel);
  try {
    await supabase.from("lesson_reel_cache" as never).upsert(
      {
        topic_normalized: normTopic,
        subtopic_normalized: normSubtopic,
        focus_normalized: normFocus,
        reel: finalReel,
        updated_at: new Date().toISOString(),
      } as never,
      { onConflict: "topic_normalized, subtopic_normalized, focus_normalized" },
    );
  } catch {
    // Graceful fallback
  }

  log(
    "info",
    "course_reel_ready",
    { itemId, durationMs: Date.now() - startedAt, scenes: finalReel.scenes.length, images: imagePool.length },
    { traceId: params.traceId },
  );

  return { success: true, reel: finalReel, cached: false };
}
