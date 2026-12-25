import { z } from "zod";

export const VIDEO_WIDTH = 1920;
export const VIDEO_HEIGHT = 1080;
export const VIDEO_FPS = 30;

export const WordCaptionSchema = z.object({
  text: z.string(),
  startMs: z.number(),
  endMs: z.number(),
});

export const SceneKindSchema = z.enum([
  "scenario_stage",
  "cutaway_mechanism",
  "flow_highway",
  "scale_comparison",
  "anatomy_orbit",
  "synthesis_finale",
]);

export const EnvironmentThemeSchema = z.enum([
  "server_hall",
  "neural_cosmos",
  "nature_lab",
  "optics_lab",
  "studio_desk",
]);

export const PropKindSchema = z.enum([
  "database",
  "btree",
  "server",
  "neural",
  "attention",
  "cell",
  "atom",
  "network",
  "scale",
  "rocket",
  "document",
]);

export const ActionBeatSchema = z.object({
  cuePhrase: z.string().min(1),
  action: z
    .enum(["focus", "pulse", "accelerate", "explode", "compare_tip", "point"])
    .default("focus"),
  label: z.string().min(1),
  cueMs: z.number().optional(),
});

export const DiagramNodeSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  role: z.string().default(""),
});

export const StudioSceneSchema = z.object({
  id: z.string().min(1),
  kind: SceneKindSchema,
  chapterTitle: z.string().default("Concept"),
  headline: z.string().min(1),
  subheadline: z.string().default(""),
  narration: z.string().min(1),
  environment: EnvironmentThemeSchema.default("studio_desk"),
  propKind: PropKindSchema.default("network"),
  characterMood: z
    .enum(["explaining", "pointing", "thinking", "inspecting", "celebrating"])
    .default("explaining"),

  actionBeats: z.array(ActionBeatSchema).default([]),
  cutawayTopLabel: z.string().optional(),
  cutawayBottomLabel: z.string().optional(),
  leftLabel: z.string().optional(),
  rightLabel: z.string().optional(),
  diagramNodes: z.array(DiagramNodeSchema).optional(),
  highlights: z.array(z.string()).optional(),

  startMs: z.number().default(0),
  durationMs: z.number().default(8000),
});

export const StudioVideoPropsSchema = z.object({
  title: z.string().min(1),
  subtitle: z.string().min(1),
  topic: z.string().default("Remispace Lesson"),
  audioSrc: z.string().optional(),
  whooshSrc: z.string().optional(),
  showCaptions: z.boolean().optional(),
  totalDurationMs: z.number().default(30000),
  captions: z.array(WordCaptionSchema).default([]),
  scenes: z.array(StudioSceneSchema).min(3).max(8),
});

export type WordCaption = z.infer<typeof WordCaptionSchema>;
export type SceneKind = z.infer<typeof SceneKindSchema>;
export type EnvironmentTheme = z.infer<typeof EnvironmentThemeSchema>;
export type PropKind = z.infer<typeof PropKindSchema>;
export type ActionBeat = z.infer<typeof ActionBeatSchema>;
export type StudioScene = z.infer<typeof StudioSceneSchema>;
export type StudioVideoProps = z.infer<typeof StudioVideoPropsSchema>;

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

/** Match each scene's cuePhrase against spoken word captions so 3D actions fire on the exact spoken word. */
export function alignActionBeatsToCaptions(
  beats: ActionBeat[],
  sceneStartMs: number,
  sceneDurationMs: number,
  sceneCaptions: WordCaption[],
): ActionBeat[] {
  if (beats.length === 0) return [];

  const normWords = sceneCaptions.map((c) =>
    c.text.toLowerCase().replace(/[^a-z0-9]/g, ""),
  );

  return beats.map((beat, idx) => {
    const cueTokens = beat.cuePhrase
      .toLowerCase()
      .split(/\s+/)
      .map((w) => w.replace(/[^a-z0-9]/g, ""))
      .filter(Boolean);

    let matchedMs: number | undefined;
    if (cueTokens.length > 0 && normWords.length > 0) {
      for (let i = 0; i <= normWords.length - cueTokens.length; i++) {
        let allMatch = true;
        for (let k = 0; k < cueTokens.length; k++) {
          if (normWords[i + k] !== cueTokens[k]) {
            allMatch = false;
            break;
          }
        }
        if (allMatch) {
          matchedMs = sceneCaptions[i]?.startMs;
          break;
        }
      }
      if (matchedMs === undefined) {
        const firstToken = cueTokens[0];
        const hitIdx = normWords.findIndex((w) => w === firstToken);
        if (hitIdx >= 0) {
          matchedMs = sceneCaptions[hitIdx]?.startMs;
        }
      }
    }

    const fallbackMs = Math.round(
      sceneStartMs + (sceneDurationMs * idx) / Math.max(1, beats.length),
    );
    return {
      ...beat,
      cueMs: matchedMs ?? fallbackMs,
    };
  });
}

/**
 * Computes natural spoken timelines & word captions for browser live `<Player>` playback
 * when no pre-baked MP3 manifest is present.
 */
export function buildBrowserTimedVideoProps(props: StudioVideoProps): StudioVideoProps {
  let cursorMs = 0;
  const allCaptions: WordCaption[] = [];
  const msPerWord = 390; // ~153 WPM conversational studio narration

  const timedScenes = props.scenes.map((scene, idx) => {
    const words = scene.narration.trim().split(/\s+/).filter(Boolean);
    const spokenMs = Math.max(5500, words.length * msPerWord + 650);
    const pauseMs = idx < props.scenes.length - 1 ? 350 : 500;
    const durationMs = spokenMs + pauseMs;
    const startMs = cursorMs;

    const sceneCaptions: WordCaption[] = words.map((word, wIdx) => ({
      text: word,
      startMs: startMs + Math.round(wIdx * ((spokenMs - 400) / Math.max(1, words.length))),
      endMs: startMs + Math.round((wIdx + 1) * ((spokenMs - 400) / Math.max(1, words.length))),
    }));

    allCaptions.push(...sceneCaptions);
    const alignedBeats = alignActionBeatsToCaptions(
      scene.actionBeats ?? [],
      startMs,
      durationMs,
      sceneCaptions,
    );

    cursorMs += durationMs;

    return {
      ...scene,
      actionBeats: alignedBeats,
      startMs,
      durationMs,
    };
  });

  return {
    ...props,
    totalDurationMs: Math.max(9000, cursorMs),
    captions: allCaptions,
    scenes: timedScenes,
  };
}

/** Tolerant coercion of raw AI JSON into a validated StudioVideoProps payload. */
export function normalizeStudioVideoProps(
  raw: unknown,
  fallbackTitle = "Lesson Walkthrough",
): StudioVideoProps | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const rawScenes = obj["scenes"];
  if (!Array.isArray(rawScenes) || rawScenes.length < 3) return null;

  const coercedScenes = rawScenes.slice(0, 7).map((s, idx) => {
    const rec = s && typeof s === "object" ? (s as Record<string, unknown>) : {};
    const headline =
      typeof rec["headline"] === "string" && rec["headline"].trim()
        ? rec["headline"].trim()
        : typeof rec["title"] === "string" && rec["title"].trim()
          ? rec["title"].trim()
          : fallbackTitle;
    const narration =
      typeof rec["narration"] === "string" && rec["narration"].trim()
        ? rec["narration"].trim()
        : `Let us explore ${headline} step by step.`;

    const parsed = StudioSceneSchema.safeParse({
      ...rec,
      id: typeof rec["id"] === "string" && rec["id"].trim() ? rec["id"].trim() : `scene-${idx + 1}`,
      chapterTitle:
        typeof rec["chapterTitle"] === "string" && rec["chapterTitle"].trim()
          ? rec["chapterTitle"].trim()
          : `Part ${idx + 1}`,
      headline,
      narration,
    });

    if (parsed.success) return parsed.data;

    return {
      id: `scene-${idx + 1}`,
      kind: "scenario_stage" as const,
      chapterTitle: `Part ${idx + 1}`,
      headline,
      subheadline: "",
      narration,
      environment: "studio_desk" as const,
      propKind: "network" as const,
      characterMood: "explaining" as const,
      actionBeats: [],
      startMs: 0,
      durationMs: 8000,
    };
  });

  const result = StudioVideoPropsSchema.safeParse({
    title:
      typeof obj["title"] === "string" && obj["title"].trim()
        ? obj["title"].trim()
        : fallbackTitle,
    subtitle:
      typeof obj["subtitle"] === "string" && obj["subtitle"].trim()
        ? obj["subtitle"].trim()
        : `Visual theory walkthrough of ${fallbackTitle}`,
    topic:
      typeof obj["topic"] === "string" && obj["topic"].trim()
        ? obj["topic"].trim()
        : "Remispace Lesson",
    scenes: coercedScenes,
  });

  if (!result.success) return null;
  return buildBrowserTimedVideoProps(result.data);
}
