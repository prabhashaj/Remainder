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
  cuePhrase: z.string(),
  action: z
    .enum(["focus", "pulse", "accelerate", "explode", "compare_tip", "point"])
    .default("focus"),
  label: z.string(),
  /** Exact audio-aligned millisecond offset relative to the video start (injected after TTS) */
  cueMs: z.number().optional(),
});

export const DiagramNodeSchema = z.object({
  id: z.string(),
  label: z.string(),
  role: z.string().default(""),
});

export const StudioSceneSchema = z.object({
  id: z.string(),
  kind: SceneKindSchema,
  chapterTitle: z.string(),
  headline: z.string(),
  subheadline: z.string().default(""),
  narration: z.string(),
  environment: EnvironmentThemeSchema.default("studio_desk"),
  propKind: PropKindSchema.default("network"),
  characterMood: z
    .enum(["explaining", "pointing", "thinking", "inspecting", "celebrating"])
    .default("explaining"),

  // Theory visual details & audio-synced cues
  actionBeats: z.array(ActionBeatSchema).default([]),
  cutawayTopLabel: z.string().optional(),
  cutawayBottomLabel: z.string().optional(),
  leftLabel: z.string().optional(),
  rightLabel: z.string().optional(),
  diagramNodes: z.array(DiagramNodeSchema).optional(),
  highlights: z.array(z.string()).optional(),

  // Frame-accurate audio timing injected after TTS synthesis
  startMs: z.number().default(0),
  durationMs: z.number().default(6000),
});

export const StudioVideoPropsSchema = z.object({
  title: z.string(),
  subtitle: z.string(),
  topic: z.string().default("Remispace Lesson"),
  audioSrc: z.string().optional(),
  whooshSrc: z.string().optional(),
  totalDurationMs: z.number().default(30000),
  captions: z.array(WordCaptionSchema).default([]),
  scenes: z.array(StudioSceneSchema).min(3),
});

export type WordCaption = z.infer<typeof WordCaptionSchema>;
export type SceneKind = z.infer<typeof SceneKindSchema>;
export type EnvironmentTheme = z.infer<typeof EnvironmentThemeSchema>;
export type PropKind = z.infer<typeof PropKindSchema>;
export type ActionBeat = z.infer<typeof ActionBeatSchema>;
export type StudioScene = z.infer<typeof StudioSceneSchema>;
export type StudioVideoProps = z.infer<typeof StudioVideoPropsSchema>;
