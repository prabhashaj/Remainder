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
import { normalizeSlug } from "@/lib/universal-cache.server";

type Supabase = SupabaseClient<Database>;

const reelL1 = createLRUCache<LessonReel>({ maxItems: 300, ttlMs: 24 * 60 * 60 * 1000 });

const JSON_SHAPE_EXAMPLE = `
JSON SHAPE (return strictly valid JSON matching these keys):
{
  "title": "Episode Title (4-8 words)",
  "subtitle": "One crisp sentence capturing the core mental shift",
  "targetMinutes": 3,
  "skillUsed": "course-video-reel/SKILL.md",
  "scenes": [
    {
      "id": "scene-1",
      "kind": "title_hook",
      "badge": "The Hook",
      "title": "Short Headline",
      "hookQuestion": "Why does X behave surprisingly when Y changes?",
      "highlights": ["Mental model", "Core mechanism", "Edge case"],
      "narration": "Conversational spoken script matching the beats.",
      "keyTakeaway": "Crisp 1-sentence bottom caption."
    },
    {
      "id": "scene-2",
      "kind": "diagram_flow",
      "badge": "Architecture",
      "title": "How Data Flows",
      "nodes": [
        { "id": "n1", "label": "Input", "role": "Source", "detail": "Raw tokens arrive." },
        { "id": "n2", "label": "Encoder", "role": "Transform", "detail": "Maps to dense vector." }
      ],
      "edges": [{ "from": "n1", "to": "n2", "label": "embeds" }],
      "narration": "...",
      "keyTakeaway": "..."
    },
    {
      "id": "scene-3",
      "kind": "code_walkthrough",
      "badge": "Live Trace",
      "title": "Tracing the Loop",
      "language": "python",
      "code": "def step(x):\\n  return x * 2",
      "focusBeats": [
        { "lineStart": 1, "lineEnd": 1, "caption": "Accepts the current state." },
        { "lineStart": 2, "lineEnd": 2, "caption": "Doubles and returns immediately." }
      ],
      "narration": "...",
      "keyTakeaway": "..."
    },
    {
      "id": "scene-4",
      "kind": "split_compare",
      "badge": "Tradeoff",
      "title": "Naive vs Optimal",
      "leftTitle": "Naive Approach",
      "rightTitle": "Optimal Pattern",
      "rows": [
        { "dimension": "Complexity", "left": "O(n^2) nested scan", "right": "O(n) single pass" }
      ],
      "narration": "...",
      "keyTakeaway": "..."
    },
    {
      "id": "scene-5",
      "kind": "checkpoint_pause",
      "badge": "Predict First",
      "title": "Check Your Intuition",
      "question": "What happens if we double the batch size here?",
      "options": ["Option A", "Option B", "Option C", "Option D"],
      "correctIndex": 1,
      "explanation": "1 crisp sentence explaining why Option B holds.",
      "narration": "Pause for a quick prediction before we reveal the final takeaway.",
      "keyTakeaway": "Test intuition before moving on."
    },
    {
      "id": "scene-6",
      "kind": "concept_steps",
      "badge": "Takeaways",
      "title": "Mental Anchors",
      "steps": [
        { "label": "Anchor 1", "detail": "Concise synthesis rule." },
        { "label": "Anchor 2", "detail": "When to apply it." }
      ],
      "narration": "...",
      "keyTakeaway": "..."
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
    .select("id, title, detail, content, phase, parent_id, roadmap_id")
    .eq("id", itemId)
    .maybeSingle();

  if (itemErr) return { success: false, error: itemErr.message };
  if (!item) return { success: false, error: "Sub-topic not found." };
  if (!item.content) {
    return { success: false, error: "Generate the written lesson first before building a Course Reel." };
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
  const normFocus = normalizeSlug(focus);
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
      // Table may not be migrated yet; continue to generation cleanly
    }
  }

  const systemPrompt = `${courseReelSkillMd}\n\n${JSON_SHAPE_EXAMPLE}`;
  const focusInstruction = focus.trim()
    ? `\nSpecial learner request / focus angle: "${focus.trim()}"\n`
    : "";

  const userPrompt = `Subject: ${subject}
Module / Phase: ${parent?.title ?? item.phase}
Lesson Title: ${item.title}
Summary: ${item.detail ?? ""}
${focusInstruction}
Source Lesson Material:
${item.content.slice(0, 9500)}

Direct a crisp 6 to 7 scene interactive Course Reel strictly following the SKILL.md rules above. Include concrete diagrams, step sequences, or code traces grounded in this exact lesson.`;

  const gateway = createAiGatewayProvider(apiKey);
  const model = gateway(getAiModelName());

  let generatedReel: LessonReel | null = null;

  // Attempt 1: Structured generateObject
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

  // Attempt 2: Plain JSON text generation fallback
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
      error: "Could not direct a valid Course Reel storyboard right now. Please try again.",
    };
  }

  // Save in L1 + L2 cache (best-effort)
  reelL1.set(cacheKey, generatedReel);
  try {
    await supabase.from("lesson_reel_cache" as never).upsert(
      {
        topic_normalized: normTopic,
        subtopic_normalized: normSubtopic,
        focus_normalized: normFocus,
        reel: generatedReel,
        updated_at: new Date().toISOString(),
      } as never,
      { onConflict: "topic_normalized, subtopic_normalized, focus_normalized" },
    );
  } catch {
    // Graceful fallback when migration hasn't been applied
  }

  return { success: true, reel: generatedReel, cached: false };
}
