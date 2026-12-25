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
  STUDIO_SCRIPT_JSON_CONTRACT,
  extractReelJson,
  normalizeStudioVideoProps,
  type StudioVideoProps,
} from "@/lib/course-reel-schema";
import { log } from "@/lib/logger.server";
import { normalizeSlug } from "@/lib/universal-cache.server";

type Supabase = SupabaseClient<Database>;

const reelL1 = createLRUCache<StudioVideoProps>({ maxItems: 300, ttlMs: 24 * 60 * 60 * 1000 });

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
    { agent: "bespoke_motion_director", itemId, force },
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
  const normFocus = normalizeSlug(focus || "v5-motion-studio");
  const cacheKey = `${normTopic}:${normSubtopic}:${normFocus}`;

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

  const systemPrompt = `${remotionSkillMd}\n\n${STUDIO_SCRIPT_JSON_CONTRACT}`;
  const focusInstruction = focus.trim() ? `\nSpecial angle: "${focus.trim()}"\n` : "";

  const userPrompt = `Subject: ${subject}
Module / Phase: ${parent?.title ?? item.phase}
Lesson Title: ${item.title}
Summary: ${item.detail ?? ""}
${focusInstruction}
Source Lesson Material:
${item.content.slice(0, 5200)}

Direct a bespoke 5 to 6 scene 16:9 widescreen conceptual video tailored specifically to "${item.title}":
- Choose the exact simulation engines (particle_clustering, curve_landscape, data_transformation, network_attention, cycle_feedback, split_contrast, anatomy_layers, timeline_evolution) that best make THIS concept intuitive.
- Populate topic-specific clusterNames, curveShape, inputItems, diagramNodes, links, leftLabel/rightLabel, layers, and milestones directly from the lesson!
- NEVER repeat generic placeholder names and NEVER show code blocks.
- Include 2-3 actionBeats per scene with exact cuePhrase substrings copied verbatim from narration.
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
      "bespoke_motion_llm_failed",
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
    "bespoke_motion_ready",
    { itemId, durationMs: Date.now() - startedAt, scenes: finalReel.scenes.length },
    { traceId: params.traceId },
  );

  return { success: true, reel: finalReel, cached: false };
}
