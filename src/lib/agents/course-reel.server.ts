import { generateObject, generateText } from "ai";
import type { SupabaseClient } from "@supabase/supabase-js";

import courseReelSkillMd from "../../../skills/course-video-reel/SKILL.md?raw";
import type { Database } from "@/integrations/supabase/types";
import { createAiGatewayProvider, getAiModelName } from "@/lib/ai-gateway.server";
import { createLRUCache } from "@/lib/cache.server";
import {
  LessonReelSchema,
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
      "visualQuery": "server rack data center",
      "sceneObject": "database",
      "hookQuestion": "Why does X behave surprisingly when Y changes?",
      "highlights": ["Mental model", "Core mechanism", "Real tradeoff"],
      "narration": "Conversational spoken script matching the beats.",
      "keyTakeaway": "Crisp 1-sentence bottom caption."
    },
    {
      "id": "scene-2",
      "kind": "visual_story",
      "badge": "Real-World Analogy",
      "title": "Visual Intuition",
      "visualQuery": "library archive shelves",
      "sceneObject": "document",
      "callouts": [
        { "label": "Fast Intake", "detail": "Write new notes directly onto the front pad." },
        { "label": "Sorted Merge", "detail": "Periodically file sorted batches into main shelves." }
      ],
      "narration": "...",
      "keyTakeaway": "..."
    },
    {
      "id": "scene-3",
      "kind": "diagram_flow",
      "badge": "Architecture",
      "title": "How Data Flows",
      "visualQuery": "network topology nodes",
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
      "visualQuery": "software terminal code monitor",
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
    lower.endsWith(".svg")
  ) {
    return false;
  }
  return true;
}

/** Fast Wikimedia Commons fallback when Tavily returns no suitable image. */
async function searchWikimediaImage(query: string): Promise<string | null> {
  try {
    const endpoint = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
      query,
    )}&gsrnamespace=6&gsrlimit=4&prop=imageinfo&iiprop=url|mime&iiurlwidth=1024&format=json`;
    const res = await fetch(endpoint, { signal: AbortSignal.timeout(2500) });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      query?: {
        pages?: Record<
          string,
          {
            imageinfo?: Array<{
              url?: string;
              thumburl?: string;
              mime?: string;
            }>;
          }
        >;
      };
    };
    const pages = Object.values(data.query?.pages ?? {});
    for (const page of pages) {
      const info = page.imageinfo?.[0];
      if (!info?.mime) continue;
      if (
        info.mime === "image/jpeg" ||
        info.mime === "image/png" ||
        info.mime === "image/webp"
      ) {
        const candidate = info.thumburl || info.url;
        if (candidate && isSafeVisualUrl(candidate)) {
          return candidate;
        }
      }
    }
    return null;
  } catch {
    return null;
  }
}

async function resolveSceneImage(
  query: string,
  fallbackPool: string[],
  fallbackIndex: number,
): Promise<string | undefined> {
  const clean = query.trim();
  if (clean) {
    try {
      const res = await tavilySearch(clean, {
        maxResults: 3,
        includeImages: true,
        depth: "basic",
      });
      const hit = res.images.find((img) => isSafeVisualUrl(img.url));
      if (hit?.url) return hit.url;
    } catch {
      // Fall through to Wikimedia / lesson images
    }

    const wikiHit = await searchWikimediaImage(clean);
    if (wikiHit) return wikiHit;
  }

  return fallbackPool[fallbackIndex % Math.max(1, fallbackPool.length)];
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
  const { supabase, itemId, apiKey, force = false, focus = "" } = params;
  log(
    "info",
    "agent_start",
    { agent: "course_reel_director", itemId, force, hasFocus: Boolean(focus) },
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
    ? `\nSpecial learner focus angle: "${focus.trim()}"\n`
    : "";

  const userPrompt = `Subject: ${subject}
Module / Phase: ${parent?.title ?? item.phase}
Lesson Title: ${item.title}
Summary: ${item.detail ?? ""}
${focusInstruction}
Source Lesson Material:
${item.content.slice(0, 9500)}

Direct a crisp 6 to 7 scene interactive course episode grounded in this lesson, including concrete visualQuery terms for realistic photographic/diagram backdrops and realistic sceneObject props.`;

  const gateway = createAiGatewayProvider(apiKey);
  const model = gateway(getAiModelName());

  let generatedReel: LessonReel | null = null;

  try {
    const res = await generateObject({
      model,
      system: systemPrompt,
      prompt: userPrompt,
      schema: LessonReelSchema,
    });
    generatedReel = normalizeLessonReel(res.object);
  } catch (err) {
    log("warn", "course_reel_generate_object_failed", { error: String(err) }, { traceId: params.traceId });
  }

  if (!generatedReel) {
    try {
      const textRes = await generateText({
        model,
        system: systemPrompt,
        prompt: `${userPrompt}\n\nReturn ONLY raw JSON starting with { and ending with }.`,
      });
      const parsedJson = extractReelJson(textRes.text);
      generatedReel = normalizeLessonReel(parsedJson);
    } catch (err) {
      log("warn", "course_reel_generate_text_failed", { error: String(err) }, { traceId: params.traceId });
    }
  }

  if (!generatedReel) {
    return {
      success: false,
      error: "Could not prepare the lesson video right now.",
    };
  }

  // Enrich scenes with real photographic / diagram visuals in parallel (best-effort)
  const existingLessonImages = Array.isArray(item.images)
    ? (item.images as Array<{ url?: string }>)
        .map((img) => (typeof img?.url === "string" ? img.url : ""))
        .filter(isSafeVisualUrl)
    : [];

  const enrichedScenes = await Promise.all(
    generatedReel.scenes.map(async (scene, idx) => {
      // Only fetch photos for scenes that benefit visually (title_hook, visual_story, diagram_flow, or first 3 scenes)
      const wantsImage =
        scene.kind === "title_hook" ||
        scene.kind === "visual_story" ||
        (idx < 4 && Boolean(scene.visualQuery));

      if (!wantsImage || scene.imageUrl) {
        return scene;
      }

      const resolvedUrl = await resolveSceneImage(
        scene.visualQuery || `${item.title} ${subject}`,
        existingLessonImages,
        idx,
      );

      return resolvedUrl ? { ...scene, imageUrl: resolvedUrl } : scene;
    }),
  );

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

  return { success: true, reel: finalReel, cached: false };
}
