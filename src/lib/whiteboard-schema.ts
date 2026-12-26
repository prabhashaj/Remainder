import { z } from "zod";

export const WB_WIDTH = 1920;
export const WB_HEIGHT = 1080;
export const WB_FPS = 30;
export const WB_BACKGROUND = "#09090b";
export const WB_CHALK_COLOR = "#f4f4f5";
export const WB_MUTED_CHALK = "#a1a1aa";

/**
 * Safe landscape drawing area (1920x1080):
 * - Top margin (84px) reserves room for subtle chapter header.
 * - Right margin (136px clear, right=1784) avoids right-side UI overlays.
 * - Bottom margin (236px clear, bottom=844) reserves space for captions + player controls.
 */
export const WB_SAFE_STAGE = {
  left: 72,
  top: 84,
  right: 1784,
  bottom: 844,
  width: 1712,
  height: 760,
} as const;

export const WB_ELEMENT_KINDS = [
  "stick_figure",
  "robot",
  "box",
  "arrow",
  "code_card",
  "flow_diagram",
  "bullet_list",
  "cross",
  "checkmark",
  "big_text",
] as const;

export type WhiteboardElementKind = (typeof WB_ELEMENT_KINDS)[number];

export const HexColorSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, "Expected 6-digit hex color like #f59e0b");

export const ColorSlotSchema = z.enum(["chalk", "accent1", "accent2", "accent3"]);
export type ColorSlot = z.infer<typeof ColorSlotSchema>;

export const AnimationCueSchema = z.enum(["draw", "pop", "fade", "pulse"]);
export type AnimationCue = z.infer<typeof AnimationCueSchema>;

export const WhiteboardToneSchema = z.enum([
  "clear",
  "energetic",
  "storytelling",
  "academic",
]);
export type WhiteboardTone = z.infer<typeof WhiteboardToneSchema>;

export const WordTimingSchema = z.object({
  text: z.string().min(1),
  startMs: z.number().min(0),
  endMs: z.number().min(0),
});
export type WordTiming = z.infer<typeof WordTimingSchema>;

const BaseElementFields = {
  id: z.string().min(1).max(64),
  x: z.number().min(0).max(95),
  y: z.number().min(0).max(95),
  w: z.number().min(6).max(100),
  h: z.number().min(6).max(100),
  colorSlot: ColorSlotSchema.default("chalk"),
  animation: AnimationCueSchema.default("draw"),
  enterMs: z.number().min(0).default(0),
  drawDurationMs: z.number().min(200).max(3000).default(750),
  cuePhrase: z.string().max(80).optional(),
};

export const StickFigureElementSchema = z.object({
  ...BaseElementFields,
  kind: z.literal("stick_figure"),
  label: z.string().max(60).optional(),
  pose: z
    .enum(["standing", "pointing", "thinking", "celebrating"])
    .default("standing"),
});

export const RobotElementSchema = z.object({
  ...BaseElementFields,
  kind: z.literal("robot"),
  label: z.string().max(60).optional(),
  mood: z.enum(["friendly", "thinking", "alert"]).default("friendly"),
});

export const BoxElementSchema = z.object({
  ...BaseElementFields,
  kind: z.literal("box"),
  title: z.string().min(1).max(80),
  body: z.string().max(220).optional(),
  fillStyle: z.enum(["hachure", "solid", "none"]).default("hachure"),
});

export const ArrowElementSchema = z.object({
  ...BaseElementFields,
  kind: z.literal("arrow"),
  fromX: z.number().min(0).max(100),
  fromY: z.number().min(0).max(100),
  toX: z.number().min(0).max(100),
  toY: z.number().min(0).max(100),
  fromElementId: z.string().max(64).optional(),
  toElementId: z.string().max(64).optional(),
  label: z.string().max(48).optional(),
  curved: z.boolean().default(true),
});

export const CodeCardElementSchema = z.object({
  ...BaseElementFields,
  kind: z.literal("code_card"),
  title: z.string().min(1).max(60),
  language: z.string().min(1).max(24).default("ts"),
  code: z.string().min(1).max(420),
});

export const FlowDiagramElementSchema = z.object({
  ...BaseElementFields,
  kind: z.literal("flow_diagram"),
  nodes: z
    .array(
      z.object({
        id: z.string().min(1).max(32),
        label: z.string().min(1).max(40),
      }),
    )
    .min(2)
    .max(5),
  direction: z.enum(["horizontal", "vertical"]).default("horizontal"),
});

export const BulletListElementSchema = z.object({
  ...BaseElementFields,
  kind: z.literal("bullet_list"),
  title: z.string().max(60).optional(),
  items: z.array(z.string().min(1).max(90)).min(2).max(5),
});

export const CrossElementSchema = z.object({
  ...BaseElementFields,
  kind: z.literal("cross"),
  label: z.string().max(60).optional(),
});

export const CheckmarkElementSchema = z.object({
  ...BaseElementFields,
  kind: z.literal("checkmark"),
  label: z.string().max(60).optional(),
});

export const BigTextElementSchema = z.object({
  ...BaseElementFields,
  kind: z.literal("big_text"),
  text: z.string().min(1).max(90),
  subtext: z.string().max(140).optional(),
  underline: z.boolean().default(true),
});

export const WhiteboardElementSchema = z.discriminatedUnion("kind", [
  StickFigureElementSchema,
  RobotElementSchema,
  BoxElementSchema,
  ArrowElementSchema,
  CodeCardElementSchema,
  FlowDiagramElementSchema,
  BulletListElementSchema,
  CrossElementSchema,
  CheckmarkElementSchema,
  BigTextElementSchema,
]);

export type WhiteboardElement = z.infer<typeof WhiteboardElementSchema>;

export const FlaggedClaimSchema = z.object({
  id: z.string().min(1),
  sceneId: z.string().min(1),
  claim: z.string().min(1).max(260),
  reason: z.string().min(1).max(200),
  confidence: z.enum(["verify", "approximate", "opinion"]).default("verify"),
});
export type FlaggedClaim = z.infer<typeof FlaggedClaimSchema>;

export const WhiteboardSceneSchema = z.object({
  id: z.string().min(1).max(64),
  title: z.string().min(1).max(80),
  oneIdea: z.string().min(1).max(140),
  narration: z.string().min(5).max(800),
  startMs: z.number().min(0),
  durationMs: z.number().min(1200).max(45000),
  elements: z.array(WhiteboardElementSchema).min(1).max(8),
  audioUrl: z.string().optional(),
  wordTimings: z.array(WordTimingSchema).optional(),
});
export type WhiteboardScene = z.infer<typeof WhiteboardSceneSchema>;

export interface WhiteboardVoicePreset {
  id: string;
  label: string;
  language: string;
}

export const WHITEBOARD_VOICE_PRESETS: WhiteboardVoicePreset[] = [
  { id: "en-US-AndrewNeural", label: "Andrew (English US · Warm)", language: "en" },
  { id: "en-US-AriaNeural", label: "Aria (English US · Crisp)", language: "en" },
  { id: "en-GB-RyanNeural", label: "Ryan (English UK · Clear)", language: "en" },
  { id: "hi-IN-MadhurNeural", label: "Madhur (Hindi · Natural)", language: "hi" },
  { id: "es-ES-AlvaroNeural", label: "Alvaro (Spanish · Clear)", language: "es" },
  { id: "fr-FR-HenriNeural", label: "Henri (French · Warm)", language: "fr" },
  { id: "de-DE-ConradNeural", label: "Conrad (German · Clear)", language: "de" },
  { id: "ja-JP-KeitaNeural", label: "Keita (Japanese · Clear)", language: "ja" },
];

export const DEFAULT_WHITEBOARD_PALETTE: [string, string, string] = [
  "#f59e0b", // amber chalk
  "#38bdf8", // sky chalk
  "#34d399", // emerald chalk
];

export const WhiteboardStoryboardSchema = z.object({
  id: z.string().min(1),
  topic: z.string().min(1).max(200),
  title: z.string().min(1).max(120),
  tone: WhiteboardToneSchema.default("clear"),
  language: z.string().min(2).max(16).default("en"),
  voice: z.string().min(2).max(80).default("en-US-AndrewNeural"),
  palette: z
    .array(HexColorSchema)
    .min(1)
    .max(3)
    .default([...DEFAULT_WHITEBOARD_PALETTE]),
  takeaway: z.string().min(1).max(200),
  flaggedClaims: z.array(FlaggedClaimSchema).default([]),
  scenes: z.array(WhiteboardSceneSchema).min(1).max(12),
  totalDurationMs: z.number().min(1200),
  captions: z.array(WordTimingSchema).default([]),
  audioUrl: z.string().optional(),
});

export type WhiteboardStoryboard = z.infer<typeof WhiteboardStoryboardSchema>;

export function resolveElementColor(
  colorSlot: ColorSlot,
  palette: readonly string[],
): string {
  if (colorSlot === "chalk") return WB_CHALK_COLOR;
  const normalized = palette.slice(0, 3);
  if (colorSlot === "accent1") {
    return normalized[0] ?? DEFAULT_WHITEBOARD_PALETTE[0];
  }
  if (colorSlot === "accent2") {
    return normalized[1] ?? normalized[0] ?? DEFAULT_WHITEBOARD_PALETTE[1];
  }
  return normalized[2] ?? normalized[0] ?? DEFAULT_WHITEBOARD_PALETTE[2];
}

export function recomputeStoryboardTiming(
  storyboard: WhiteboardStoryboard,
): WhiteboardStoryboard {
  let cursor = 0;
  const scenes = storyboard.scenes.map((scene) => {
    const startMs = cursor;
    const durationMs = Math.max(1200, Math.round(scene.durationMs));
    cursor += durationMs;
    return {
      ...scene,
      startMs,
      durationMs,
    };
  });

  const captions: WordTiming[] = [];
  for (const scene of scenes) {
    if (scene.wordTimings && scene.wordTimings.length > 0) {
      for (const word of scene.wordTimings) {
        captions.push({
          text: word.text,
          startMs: scene.startMs + word.startMs,
          endMs: scene.startMs + word.endMs,
        });
      }
    } else {
      const words = scene.narration.trim().split(/\s+/).filter(Boolean);
      const count = Math.max(1, words.length);
      const step = Math.max(90, Math.floor((scene.durationMs - 240) / count));
      words.forEach((word, index) => {
        const startMs = scene.startMs + 120 + index * step;
        const endMs = Math.min(scene.startMs + scene.durationMs - 40, startMs + step);
        captions.push({ text: word, startMs, endMs });
      });
    }
  }

  return {
    ...storyboard,
    scenes,
    totalDurationMs: Math.max(1200, cursor),
    captions,
  };
}

/**
 * Rich landscape whiteboard sample storyboard exercising all 10 components
 * across 4 crisp educational scenes (0..22s).
 */
export const SAMPLE_WHITEBOARD_STORYBOARD: WhiteboardStoryboard =
  recomputeStoryboardTiming({
    id: "sample-whiteboard-rag",
    topic: "How AI Agents Avoid Guessing",
    title: "Stop Guessing, Start Grounding",
    tone: "clear",
    language: "en",
    voice: "en-US-AndrewNeural",
    palette: ["#f59e0b", "#38bdf8", "#34d399"],
    takeaway:
      "Retrieve real facts first, verify them, then let the model answer.",
    flaggedClaims: [
      {
        id: "claim-1",
        sceneId: "scene-1",
        claim: "Models without external lookup rely only on frozen training weights.",
        reason: "Exact framing varies depending on tool-calling architecture.",
        confidence: "approximate",
      },
    ],
    totalDurationMs: 22000,
    captions: [],
    scenes: [
      {
        id: "scene-1",
        title: "The Hook: Why Models Bluff",
        oneIdea: "Without fresh context, models fill gaps by guessing.",
        narration:
          "Ever ask an AI a specific question and get a confident wrong answer? A plain model predicts words from memory alone.",
        startMs: 0,
        durationMs: 5500,
        elements: [
          {
            id: "s1-headline",
            kind: "big_text",
            x: 6,
            y: 4,
            w: 88,
            h: 22,
            colorSlot: "accent1",
            animation: "draw",
            enterMs: 0,
            drawDurationMs: 700,
            text: "Why AI Sometimes Bluffs",
            subtext: "Fluency does not always equal verified truth",
            underline: true,
          },
          {
            id: "s1-user",
            kind: "stick_figure",
            x: 8,
            y: 38,
            w: 20,
            h: 54,
            colorSlot: "chalk",
            animation: "draw",
            enterMs: 500,
            drawDurationMs: 750,
            pose: "thinking",
            label: "Your Question",
          },
          {
            id: "s1-bot",
            kind: "robot",
            x: 42,
            y: 36,
            w: 22,
            h: 56,
            colorSlot: "accent2",
            animation: "draw",
            enterMs: 1200,
            drawDurationMs: 850,
            mood: "alert",
            label: "No Live Context",
          },
          {
            id: "s1-arrow",
            kind: "arrow",
            x: 28,
            y: 55,
            w: 14,
            h: 12,
            fromX: 28,
            fromY: 60,
            toX: 42,
            toY: 60,
            fromElementId: "s1-user",
            toElementId: "s1-bot",
            label: "asks",
            curved: true,
            colorSlot: "chalk",
            animation: "draw",
            enterMs: 1000,
            drawDurationMs: 500,
          },
          {
            id: "s1-cross",
            kind: "cross",
            x: 74,
            y: 44,
            w: 18,
            h: 36,
            colorSlot: "accent1",
            animation: "pop",
            enterMs: 2400,
            drawDurationMs: 550,
            label: "Stale Guess",
          },
        ],
      },
      {
        id: "scene-2",
        title: "Give the Model Real Notes",
        oneIdea: "Search trusted documents before drafting a single sentence.",
        narration:
          "Instead of guessing, send the question through a three-step lookup pipeline: embed, search, and hand back matching snippets.",
        startMs: 5500,
        durationMs: 5500,
        elements: [
          {
            id: "s2-flow",
            kind: "flow_diagram",
            x: 4,
            y: 6,
            w: 92,
            h: 30,
            colorSlot: "accent2",
            animation: "draw",
            enterMs: 0,
            drawDurationMs: 950,
            direction: "horizontal",
            nodes: [
              { id: "n1", label: "1. Query" },
              { id: "n2", label: "2. Vector Search" },
              { id: "n3", label: "3. Top Facts" },
              { id: "n4", label: "4. Grounded Answer" },
            ],
          },
          {
            id: "s2-box",
            kind: "box",
            x: 6,
            y: 48,
            w: 44,
            h: 44,
            colorSlot: "accent1",
            animation: "draw",
            enterMs: 1400,
            drawDurationMs: 750,
            title: "Open-Book Exam Rule",
            body: "The model reads your actual files first, so it never has to invent numbers from thin air.",
            fillStyle: "hachure",
          },
          {
            id: "s2-check",
            kind: "checkmark",
            x: 64,
            y: 50,
            w: 24,
            h: 40,
            colorSlot: "accent3",
            animation: "pop",
            enterMs: 2600,
            drawDurationMs: 600,
            label: "Source-Backed",
          },
        ],
      },
      {
        id: "scene-3",
        title: "Keep It Strict in Code",
        oneIdea: "Enforce retrieved facts with a clean schema and prompt.",
        narration:
          "In your app, attach the fetched snippets and return structured citations alongside the answer.",
        startMs: 11000,
        durationMs: 5500,
        elements: [
          {
            id: "s3-code",
            kind: "code_card",
            x: 4,
            y: 10,
            w: 48,
            h: 80,
            colorSlot: "accent2",
            animation: "draw",
            enterMs: 0,
            drawDurationMs: 900,
            title: "groundAnswer.ts",
            language: "ts",
            code: `const docs = await searchIndex(query);\nconst reply = await askModel({\n  context: docs.slice(0, 3),\n  citeSources: true,\n});`,
          },
          {
            id: "s3-bullets",
            kind: "bullet_list",
            x: 56,
            y: 12,
            w: 40,
            h: 76,
            colorSlot: "accent3",
            animation: "draw",
            enterMs: 1100,
            drawDurationMs: 900,
            title: "Guardrails That Matter",
            items: [
              "Pass only top 3 relevant chunks",
              "Say 'I don't know' when empty",
              "Show clickable citations to user",
            ],
          },
        ],
      },
      {
        id: "scene-4",
        title: "Key Takeaway",
        oneIdea: "Fetch first, verify claims, then speak.",
        narration:
          "Remember one rule: retrieve real facts first, verify key claims, and turn guesses into answers you can trust.",
        startMs: 16500,
        durationMs: 5500,
        elements: [
          {
            id: "s4-hero",
            kind: "stick_figure",
            x: 6,
            y: 26,
            w: 22,
            h: 62,
            colorSlot: "accent3",
            animation: "draw",
            enterMs: 0,
            drawDurationMs: 700,
            pose: "celebrating",
            label: "Confident Learner",
          },
          {
            id: "s4-bot",
            kind: "robot",
            x: 70,
            y: 26,
            w: 22,
            h: 62,
            colorSlot: "accent2",
            animation: "draw",
            enterMs: 500,
            drawDurationMs: 700,
            mood: "friendly",
            label: "Verified Helper",
          },
          {
            id: "s4-big",
            kind: "big_text",
            x: 31,
            y: 14,
            w: 36,
            h: 34,
            colorSlot: "accent1",
            animation: "draw",
            enterMs: 1200,
            drawDurationMs: 750,
            text: "Fetch -> Verify -> Answer",
            subtext: "The golden rule of reliable AI",
            underline: true,
          },
          {
            id: "s4-link",
            kind: "arrow",
            x: 30,
            y: 62,
            w: 38,
            h: 12,
            fromX: 30,
            fromY: 66,
            toX: 68,
            toY: 66,
            fromElementId: "s4-hero",
            toElementId: "s4-bot",
            label: "trusts sources",
            curved: false,
            colorSlot: "accent3",
            animation: "draw",
            enterMs: 1800,
            drawDurationMs: 650,
          },
        ],
      },
    ],
  });
