import { z } from "zod";

export const ReelStepSchema = z.object({
  label: z.string().min(1),
  detail: z.string().min(1),
});

export const ReelNodeSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  role: z.string().default(""),
  detail: z.string().default(""),
});

export const ReelEdgeSchema = z.object({
  from: z.string().min(1),
  to: z.string().min(1),
  label: z.string().default(""),
});

export const ReelCodeFocusSchema = z.object({
  lineStart: z.number().int().min(1),
  lineEnd: z.number().int().min(1),
  caption: z.string().min(1),
});

export const ReelCompareRowSchema = z.object({
  dimension: z.string().min(1),
  left: z.string().min(1),
  right: z.string().min(1),
});

export const ReelSceneObjectSchema = z.enum([
  "database",
  "server",
  "neural",
  "tree",
  "code",
  "network",
  "scale",
  "science",
  "document",
  "rocket",
]);

export const ReelSceneKindSchema = z.enum([
  "title_hook",
  "visual_story",
  "concept_steps",
  "code_walkthrough",
  "diagram_flow",
  "split_compare",
  "checkpoint_pause",
]);

export const ReelSceneSchema = z.object({
  id: z.string().min(1),
  kind: ReelSceneKindSchema,
  badge: z.string().default("Scene"),
  title: z.string().min(1),
  narration: z.string().min(1),
  keyTakeaway: z.string().min(1),
  durationSeconds: z.number().min(4).max(60).optional(),

  // Realistic visual media + object props
  visualQuery: z.string().optional(),
  imageUrl: z.string().optional(),
  sceneObject: ReelSceneObjectSchema.optional(),

  // title_hook / visual_story
  hookQuestion: z.string().optional(),
  highlights: z.array(z.string()).optional(),
  callouts: z.array(ReelStepSchema).optional(),

  // concept_steps
  steps: z.array(ReelStepSchema).optional(),

  // code_walkthrough
  language: z.string().optional(),
  code: z.string().optional(),
  focusBeats: z.array(ReelCodeFocusSchema).optional(),

  // diagram_flow
  nodes: z.array(ReelNodeSchema).optional(),
  edges: z.array(ReelEdgeSchema).optional(),

  // split_compare
  leftTitle: z.string().optional(),
  rightTitle: z.string().optional(),
  rows: z.array(ReelCompareRowSchema).optional(),

  // checkpoint_pause
  question: z.string().optional(),
  options: z.array(z.string()).optional(),
  correctIndex: z.number().int().min(0).max(5).optional(),
  explanation: z.string().optional(),
});

export const LessonReelSchema = z.object({
  title: z.string().min(1),
  subtitle: z.string().min(1),
  targetMinutes: z.number().min(1).max(15).default(3),
  scenes: z.array(ReelSceneSchema).min(3).max(10),
});

export type ReelStep = z.infer<typeof ReelStepSchema>;
export type ReelNode = z.infer<typeof ReelNodeSchema>;
export type ReelEdge = z.infer<typeof ReelEdgeSchema>;
export type ReelCodeFocus = z.infer<typeof ReelCodeFocusSchema>;
export type ReelCompareRow = z.infer<typeof ReelCompareRowSchema>;
export type ReelSceneObject = z.infer<typeof ReelSceneObjectSchema>;
export type ReelSceneKind = z.infer<typeof ReelSceneKindSchema>;
export type ReelScene = z.infer<typeof ReelSceneSchema>;
export type LessonReel = z.infer<typeof LessonReelSchema>;

/** Estimate natural speaking duration in seconds from narration word count. */
export function estimateSceneDuration(scene: ReelScene): number {
  if (typeof scene.durationSeconds === "number" && Number.isFinite(scene.durationSeconds)) {
    return Math.max(6, Math.min(45, Math.round(scene.durationSeconds)));
  }
  const words = scene.narration.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(7, Math.min(40, Math.round(words / 2.4 + 1.5)));
}

/** Normalize partial/loose model output into a valid LessonReel object. */
export function normalizeLessonReel(raw: unknown): LessonReel | null {
  const direct = LessonReelSchema.safeParse(raw);
  if (direct.success) {
    return {
      ...direct.data,
      scenes: direct.data.scenes.map((scene, idx) => ({
        ...scene,
        id: scene.id || `scene-${idx + 1}`,
        durationSeconds: estimateSceneDuration(scene),
      })),
    };
  }

  // Tolerant coercion for minor LLM omissions (missing badge/keyTakeaway or un-clamped numbers)
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj["scenes"]) || obj["scenes"].length < 3) return null;

  const coercedScenes = obj["scenes"].slice(0, 10).map((s, idx) => {
    const rec = s && typeof s === "object" ? (s as Record<string, unknown>) : {};
    const title = typeof rec["title"] === "string" && rec["title"].trim() ? rec["title"].trim() : `Part ${idx + 1}`;
    const narration =
      typeof rec["narration"] === "string" && rec["narration"].trim()
        ? rec["narration"].trim()
        : title;
    const rawDuration = typeof rec["durationSeconds"] === "number" ? rec["durationSeconds"] : undefined;
    const rawCorrect = typeof rec["correctIndex"] === "number" ? Math.max(0, Math.min(5, Math.round(rec["correctIndex"]))) : undefined;
    return {
      ...rec,
      id: typeof rec["id"] === "string" && rec["id"].trim() ? rec["id"].trim() : `scene-${idx + 1}`,
      badge: typeof rec["badge"] === "string" && rec["badge"].trim() ? rec["badge"].trim() : `Scene ${idx + 1}`,
      title,
      narration,
      keyTakeaway:
        typeof rec["keyTakeaway"] === "string" && rec["keyTakeaway"].trim()
          ? rec["keyTakeaway"].trim()
          : title,
      ...(rawDuration !== undefined ? { durationSeconds: Math.max(4, Math.min(60, rawDuration)) } : {}),
      ...(rawCorrect !== undefined ? { correctIndex: rawCorrect } : {}),
    };
  });

  const retry = LessonReelSchema.safeParse({
    title: typeof obj["title"] === "string" && obj["title"].trim() ? obj["title"].trim() : "Lesson Walkthrough",
    subtitle:
      typeof obj["subtitle"] === "string" && obj["subtitle"].trim()
        ? obj["subtitle"].trim()
        : "Interactive visual lesson overview",
    targetMinutes:
      typeof obj["targetMinutes"] === "number"
        ? Math.max(1, Math.min(15, obj["targetMinutes"]))
        : 3,
    scenes: coercedScenes,
  });

  if (!retry.success) return null;

  return {
    ...retry.data,
    scenes: retry.data.scenes.map((scene, idx) => ({
      ...scene,
      id: scene.id || `scene-${idx + 1}`,
      durationSeconds: estimateSceneDuration(scene),
    })),
  };
}

/** Extract JSON payload from raw markdown or text response. */
export function extractReelJson(text: string): unknown {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced && fenced[1] ? fenced[1].trim() : trimmed;
  const firstBrace = candidate.indexOf("{");
  const lastBrace = candidate.lastIndexOf("}");
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
  }
  return JSON.parse(candidate);
}
