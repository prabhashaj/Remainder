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
import { tavilySearch } from "@/lib/tavily.server";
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

async function buildBespokeMotionReel(params: {
  subject: string;
  phaseOrModule: string;
  title: string;
  summary: string;
  material: string;
  focus: string;
  force: boolean;
  apiKey: string;
  supabase: Supabase;
  traceId?: string | undefined;
}): Promise<{
  success: boolean;
  reel?: StudioVideoProps;
  cached?: boolean;
  error?: string;
}> {
  const startedAt = Date.now();
  const { supabase, apiKey, force, focus } = params;
  const normTopic = normalizeSlug(params.subject);
  const normSubtopic = normalizeSlug(params.title);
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
        const normalized = normalizeStudioVideoProps((dbHit as { reel: unknown }).reel, params.title);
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

  const userPrompt = `Subject: ${params.subject}
Module / Phase: ${params.phaseOrModule}
Lesson Title: ${params.title}
Summary: ${params.summary}
${focusInstruction}
Source Lesson Material:
${params.material.slice(0, 5200)}

Direct a bespoke 5 to 6 scene 16:9 widescreen conceptual video tailored specifically to "${params.title}":
- Choose the exact simulation engines (particle_clustering, curve_landscape, data_transformation, network_attention, cycle_feedback, split_contrast, anatomy_layers, timeline_evolution) that best make THIS concept intuitive.
- Populate topic-specific clusterNames, curveShape, inputItems, diagramNodes, links, leftLabel/rightLabel, layers, and milestones directly from the concept!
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
    finalReel = normalizeStudioVideoProps(parsedJson, params.title);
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
    { title: params.title, durationMs: Date.now() - startedAt, scenes: finalReel.scenes.length },
    { traceId: params.traceId },
  );

  return { success: true, reel: finalReel, cached: false };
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
  reel?: StudioVideoProps;
  cached?: boolean;
  error?: string;
}> {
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

  return buildBespokeMotionReel({
    subject: roadmap?.topic ?? item.phase ?? "General",
    phaseOrModule: parent?.title ?? item.phase,
    title: item.title,
    summary: item.detail ?? "",
    material: item.content,
    focus,
    force,
    apiKey,
    supabase,
    traceId: params.traceId,
  });
}

/**
 * Generates a standalone 16:9 interactive explainer video from any user topic,
 * depth preset, and optional study notes (used by the dedicated Videos Studio page).
 */
export async function generateCustomCourseVideo(params: {
  topic: string;
  focus?: string;
  depth?: "intuition" | "deep_dive" | "exam_prep";
  notes?: string;
  force?: boolean;
  apiKey: string;
  supabase: Supabase;
  traceId?: string;
}): Promise<{
  success: boolean;
  reel?: StudioVideoProps;
  cached?: boolean;
  error?: string;
}> {
  const cleanTopic = params.topic.trim();
  const depth = params.depth ?? "intuition";
  const depthGuidance =
    depth === "deep_dive"
      ? "Focus on internal mechanics, tradeoffs, bottlenecks, and how edge cases behave."
      : depth === "exam_prep"
        ? "Highlight key distinctions, core definitions, contrast scenarios, and crisp recall anchors."
        : "Focus on intuitive first-principles visualization and progressive mental models.";

  const combinedFocus = [depth, params.focus?.trim(), "v5-motion-studio"].filter(Boolean).join(":");

  let material = (params.notes ?? "").trim();
  if (material.length < 200) {
    const webBlock = await Promise.race([
      tavilySearch(`${cleanTopic} visual intuition core mechanism explained`, {
        maxResults: 4,
        depth: "basic",
      })
        .then((res) =>
          res.results
            .slice(0, 4)
            .map((r) => `${r.title}: ${r.content.slice(0, 320)}`)
            .join("\n\n"),
        )
        .catch(() => ""),
      new Promise<string>((resolve) => setTimeout(() => resolve(""), 3200)),
    ]);
    if (webBlock) {
      material = material ? `${material}\n\nBackground Research:\n${webBlock}` : webBlock;
    }
  }

  return buildBespokeMotionReel({
    subject: "Videos Studio",
    phaseOrModule: depthGuidance,
    title: cleanTopic,
    summary: params.focus?.trim() || depthGuidance,
    material: material || `Explain the core intuition and mechanisms behind ${cleanTopic}.`,
    focus: combinedFocus,
    force: params.force ?? false,
    apiKey: params.apiKey,
    supabase: params.supabase,
    traceId: params.traceId,
  });
}
