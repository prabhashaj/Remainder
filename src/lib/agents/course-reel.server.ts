import { generateText } from "ai";
import type { SupabaseClient } from "@supabase/supabase-js";

import remotionSkillMd from "../../../skills/remotion-3d-course/SKILL.md?raw";
import type { Database } from "@/integrations/supabase/types";
import {
  createAiGatewayProvider,
  getAiModelName,
  getAiProviderOptions,
} from "@/lib/ai-gateway.server";
import { createLRUCache } from "@/lib/cache.server";
import {
  extractReelJson,
  normalizeStudioVideoProps,
  type StudioVideoProps,
} from "@/lib/course-reel-schema";
import { log } from "@/lib/logger.server";
import { normalizeSlug } from "@/lib/universal-cache.server";

type Supabase = SupabaseClient<Database>;

const reelL1 = createLRUCache<StudioVideoProps>({ maxItems: 300, ttlMs: 24 * 60 * 60 * 1000 });

const SCRIPT_JSON_CONTRACT = `
Return ONLY valid raw JSON matching this schema (NO source code scenes; pure conceptual 3D visual storytelling):
{
  "title": "Episode Title (4-8 words)",
  "subtitle": "One crisp conceptual takeaway sentence",
  "scenes": [
    {
      "id": "scene-1",
      "kind": "scenario_stage",
      "chapterTitle": "The Problem",
      "headline": "Short Bold Headline",
      "subheadline": "1 crisp intuition sentence.",
      "environment": "server_hall",
      "propKind": "database",
      "characterMood": "thinking",
      "narration": "35-48 words of natural spoken voiceover without markdown.",
      "actionBeats": [
        { "cuePhrase": "exact words from narration", "action": "focus", "label": "Short Beat Card 1" },
        { "cuePhrase": "later exact phrase", "action": "pulse", "label": "Short Beat Card 2" }
      ]
    },
    {
      "id": "scene-2",
      "kind": "cutaway_mechanism",
      "chapterTitle": "Inside Look",
      "headline": "Beneath the Surface Layer",
      "subheadline": "How internal layers absorb and transform work.",
      "environment": "server_hall",
      "propKind": "database",
      "characterMood": "pointing",
      "cutawayTopLabel": "Top Interface Layer",
      "cutawayBottomLabel": "Internal Buffer Mechanism",
      "narration": "...",
      "actionBeats": [
        { "cuePhrase": "...", "action": "focus", "label": "..." },
        { "cuePhrase": "...", "action": "accelerate", "label": "..." }
      ]
    },
    {
      "id": "scene-3",
      "kind": "anatomy_orbit",
      "chapterTitle": "Core Anatomy",
      "headline": "Inspecting Every Layer",
      "subheadline": "Watch how sub-components separate and interact.",
      "environment": "neural_cosmos",
      "propKind": "neural",
      "characterMood": "inspecting",
      "narration": "...",
      "actionBeats": [
        { "cuePhrase": "...", "action": "explode", "label": "..." },
        { "cuePhrase": "...", "action": "pulse", "label": "..." }
      ]
    },
    {
      "id": "scene-4",
      "kind": "flow_highway",
      "chapterTitle": "Causal Flow",
      "headline": "How Signals Travel End-to-End",
      "environment": "optics_lab",
      "propKind": "network",
      "diagramNodes": [
        { "id": "n1", "label": "Stage 1", "role": "Intake" },
        { "id": "n2", "label": "Stage 2", "role": "Transform" },
        { "id": "n3", "label": "Stage 3", "role": "Output" }
      ],
      "narration": "...",
      "actionBeats": [
        { "cuePhrase": "...", "action": "focus", "label": "Stage 1" },
        { "cuePhrase": "...", "action": "accelerate", "label": "Stage 2" },
        { "cuePhrase": "...", "action": "pulse", "label": "Stage 3" }
      ]
    },
    {
      "id": "scene-5",
      "kind": "scale_comparison",
      "chapterTitle": "Why It Wins",
      "headline": "Old Way vs Better Way",
      "environment": "optics_lab",
      "propKind": "scale",
      "leftLabel": "Naive Approach",
      "rightLabel": "Optimized Mechanism",
      "narration": "...",
      "actionBeats": [
        { "cuePhrase": "...", "action": "focus", "label": "Naive Bottleneck" },
        { "cuePhrase": "...", "action": "compare_tip", "label": "Scalable Gain" }
      ]
    },
    {
      "id": "scene-6",
      "kind": "synthesis_finale",
      "chapterTitle": "Key Takeaway",
      "headline": "Remember This Mental Model",
      "environment": "studio_desk",
      "propKind": "rocket",
      "characterMood": "celebrating",
      "narration": "...",
      "actionBeats": [
        { "cuePhrase": "...", "action": "focus", "label": "Anchor 1" },
        { "cuePhrase": "...", "action": "pulse", "label": "Anchor 2" }
      ]
    }
  ]
}`;

export async function generateCourseReel(params: {
  itemId: string;
  force?: boolean;
  focus?: string;
  apiKey: string;
  supabase: Supabase;
  traceId?: string;
}): Promise<{
  success: boolean;
  reel?: StudioVideoProps;
  cached?: boolean;
  error?: string;
}> {
  const startedAt = Date.now();
  const { supabase, itemId, apiKey, force = false, focus = "" } = params;
  log(
    "info",
    "agent_start",
    { agent: "remotion_3d_director", itemId, force },
    { traceId: params.traceId },
  );

  const { data: item, error: itemErr } = await supabase
    .from("roadmap_items")
    .select("id, title, detail, content, phase, parent_id, roadmap_id")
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
  const normFocus = normalizeSlug(focus || "v3-3d-theory");
  const cacheKey = `${normTopic}:${normSubtopic}:${normFocus}`;

  // 1. Check L1 + L2 cache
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
        const normalized = normalizeStudioVideoProps((dbHit as { reel: unknown }).reel, item.title);
        if (normalized) {
          reelL1.set(cacheKey, normalized);
          return { success: true, reel: normalized, cached: true };
        }
      }
    } catch {
      // Cache table optional
    }
  }

  const systemPrompt = `${remotionSkillMd}\n\n${SCRIPT_JSON_CONTRACT}`;
  const focusInstruction = focus.trim() ? `\nSpecial angle: "${focus.trim()}"\n` : "";

  const userPrompt = `Subject: ${subject}
Module / Phase: ${parent?.title ?? item.phase}
Lesson Title: ${item.title}
Summary: ${item.detail ?? ""}
${focusInstruction}
Source Lesson Material:
${item.content.slice(0, 5000)}

Create a 5 to 6 scene 16:9 widescreen pure-theory 3D explainer video following SKILL.md.
- NEVER show code blocks or syntax; explain intuition, physical analogies, mechanisms, and causal flow visually in 3D.
- Match environment and propKind strictly to ${subject} / ${item.title}.
- Include 2-3 actionBeats per scene using exact cuePhrase substrings from that scene's narration.
Output ONLY raw valid JSON starting with { and ending with }.`;

  const gateway = createAiGatewayProvider(apiKey);
  const modelName = getAiModelName();
  const model = gateway(modelName);
  const providerOptions = getAiProviderOptions(modelName, "fast");

  let finalReel: StudioVideoProps | null = null;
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
    finalReel = normalizeStudioVideoProps(parsedJson, item.title);
  } catch (err) {
    log(
      "warn",
      "remotion_3d_llm_failed",
      { error: String(err), model: modelName },
      { traceId: params.traceId },
    );
  }

  if (!finalReel) {
    return {
      success: false,
      error: "Video preparation timed out. Tap Retry to load.",
    };
  }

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
    "remotion_3d_ready",
    { itemId, durationMs: Date.now() - startedAt, scenes: finalReel.scenes.length },
    { traceId: params.traceId },
  );

  return { success: true, reel: finalReel, cached: false };
}
