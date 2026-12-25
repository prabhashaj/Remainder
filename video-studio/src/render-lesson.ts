import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createGroq } from "@ai-sdk/groq";
import { createMistral } from "@ai-sdk/mistral";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";
import { generateText } from "ai";
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import {
  StudioSceneSchema,
  StudioVideoPropsSchema,
  type ActionBeat,
  type StudioScene,
  type StudioVideoProps,
  type WordCaption,
} from "./types";

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const STUDIO_ROOT = path.resolve(__dirname, "..");
const REPO_ROOT = path.resolve(STUDIO_ROOT, "..");

let cachedBundleUrl: string | null = null;

/** Load root `.env` variables if running directly via CLI/worker. */
export function loadWorkspaceEnv() {
  const envPath = path.join(REPO_ROOT, ".env");
  if (!fs.existsSync(envPath)) return;
  const raw = fs.readFileSync(envPath, "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

function getAiModel() {
  const groqKey = process.env.GROQ_API_KEY;
  if (groqKey) {
    const groq = createGroq({ apiKey: groqKey });
    return {
      model: groq(process.env.GROQ_MODEL || process.env.AI_MODEL || "openai/gpt-oss-120b"),
      name: "groq",
    };
  }
  const mistralKey = process.env.MISTRAL_API_KEY;
  if (mistralKey) {
    const mistral = createMistral({ apiKey: mistralKey });
    return {
      model: mistral(process.env.MISTRAL_MODEL || "mistral-medium-latest"),
      name: "mistral",
    };
  }
  const geminiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  if (geminiKey) {
    const google = createGoogleGenerativeAI({ apiKey: geminiKey });
    return {
      model: google(process.env.GEMINI_MODEL || "gemini-2.5-flash"),
      name: "gemini",
    };
  }
  const openaiKey = process.env.OPENAI_API_KEY;
  if (openaiKey) {
    const openai = createOpenAICompatible({
      name: "openai",
      apiKey: openaiKey,
      baseURL: "https://api.openai.com/v1",
    });
    return {
      model: openai(process.env.OPENAI_MODEL || "gpt-4o-mini"),
      name: "openai",
    };
  }
  throw new Error("No AI API key configured in .env");
}

function extractJson(text: string): unknown {
  const trimmed = text.trim();
  const match = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = match && match[1] ? match[1].trim() : trimmed;
  const first = candidate.indexOf("{");
  const last = candidate.lastIndexOf("}");
  if (first >= 0 && last > first) {
    return JSON.parse(candidate.slice(first, last + 1));
  }
  return JSON.parse(candidate);
}

/** Match each scene's cuePhrase against exact TTS WordBoundary captions so 3D actions fire on the exact spoken word. */
function alignActionBeatsToAudio(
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
      // Find first exact token window match inside this scene's spoken words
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
      // Single-token fallback match
      if (matchedMs === undefined) {
        const firstToken = cueTokens[0];
        const hitIdx = normWords.findIndex((w) => w === firstToken);
        if (hitIdx >= 0) {
          matchedMs = sceneCaptions[hitIdx]?.startMs;
        }
      }
    }

    const fallbackMs = Math.round(sceneStartMs + (sceneDurationMs * idx) / Math.max(1, beats.length));
    return {
      ...beat,
      cueMs: matchedMs ?? fallbackMs,
    };
  });
}

const SCRIPT_JSON_CONTRACT = `
Return ONLY valid raw JSON matching this schema (NO source code scenes; pure conceptual 3D visual storytelling):
{
  "title": "Episode Title (4-8 words)",
  "subtitle": "One crisp conceptual summary sentence",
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
      "subheadline": "Watch how the sub-components fit together.",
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

export async function generateVideoScript(params: {
  title: string;
  topic: string;
  content: string;
}): Promise<StudioVideoProps> {
  const skillPath = path.join(REPO_ROOT, "skills", "remotion-3d-course", "SKILL.md");
  const skillMd = fs.existsSync(skillPath)
    ? fs.readFileSync(skillPath, "utf8")
    : "Direct a 16:9 pure-theory 3D animated explainer video synced to spoken cues with zero code blocks.";

  const { model } = getAiModel();

  const prompt = `Topic Domain: ${params.topic}
Lesson Title: ${params.title}

Lesson Material:
${params.content.slice(0, 5200)}

Create a 5 to 6 scene 16:9 widescreen pure-theory 3D explainer video following SKILL.md.
- NEVER show code blocks or syntax; explain the intuition, physical analogies, mechanisms, and causal flow visually in 3D.
- Pick an environment and propKind that strictly match the topic (${params.topic} / ${params.title}).
- Include 2-3 actionBeats per scene with exact cuePhrase substrings copied from that scene's narration.
Output ONLY raw JSON.`;

  const res = await generateText({
    model,
    system: `${skillMd}\n\n${SCRIPT_JSON_CONTRACT}`,
    prompt,
    maxRetries: 1,
    abortSignal: AbortSignal.timeout(28000),
  });

  const raw = extractJson(res.text) as Record<string, unknown>;
  const rawScenes = Array.isArray(raw.scenes) ? raw.scenes : [];

  const scenes: StudioScene[] = rawScenes.slice(0, 7).map((s, idx) => {
    const rec = s && typeof s === "object" ? (s as Record<string, unknown>) : {};
    const parsed = StudioSceneSchema.safeParse({
      ...rec,
      id: typeof rec.id === "string" && rec.id.trim() ? rec.id : `scene-${idx + 1}`,
      chapterTitle:
        typeof rec.chapterTitle === "string" && rec.chapterTitle.trim()
          ? rec.chapterTitle
          : `Part ${idx + 1}`,
      headline:
        typeof rec.headline === "string" && rec.headline.trim()
          ? rec.headline
          : params.title,
      narration:
        typeof rec.narration === "string" && rec.narration.trim()
          ? rec.narration
          : params.title,
    });
    if (parsed.success) return parsed.data;
    return {
      id: `scene-${idx + 1}`,
      kind: "scenario_stage",
      chapterTitle: `Part ${idx + 1}`,
      headline: params.title,
      subheadline: "",
      narration: `Let us understand the core theory behind ${params.title}.`,
      environment: "studio_desk",
      propKind: "network",
      characterMood: "explaining",
      actionBeats: [],
      startMs: 0,
      durationMs: 6000,
    };
  });

  return StudioVideoPropsSchema.parse({
    title: typeof raw.title === "string" && raw.title.trim() ? raw.title : params.title,
    subtitle:
      typeof raw.subtitle === "string" && raw.subtitle.trim()
        ? raw.subtitle
        : `Visual theory walkthrough of ${params.title}`,
    topic: params.topic,
    scenes,
  });
}

async function getServeUrl(): Promise<string> {
  if (cachedBundleUrl) return cachedBundleUrl;
  cachedBundleUrl = await bundle({
    entryPoint: path.join(STUDIO_ROOT, "src", "index.ts"),
    publicDir: path.join(STUDIO_ROOT, "public"),
  });
  return cachedBundleUrl;
}

export async function renderLessonToMp4(params: {
  jobId: string;
  title: string;
  topic: string;
  content: string;
  outputMp4Path: string;
  voice?: string;
  precomputedScript?: StudioVideoProps;
}): Promise<{ outputMp4Path: string; durationSec: number; scenesCount: number }> {
  loadWorkspaceEnv();

  const renderRelDir = path.join("renders", params.jobId);
  const publicAssetsDir = path.join(STUDIO_ROOT, "public", renderRelDir);
  const outDir = path.dirname(params.outputMp4Path);
  fs.mkdirSync(publicAssetsDir, { recursive: true });
  fs.mkdirSync(outDir, { recursive: true });

  try {
    const baseProps =
      params.precomputedScript ??
      (await generateVideoScript({
        title: params.title,
        topic: params.topic,
        content: params.content,
      }));

    const scenesInputPath = path.join(publicAssetsDir, "scenes.json");
    fs.writeFileSync(
      scenesInputPath,
      JSON.stringify(
        baseProps.scenes.map((s) => ({ id: s.id, title: s.headline, narration: s.narration })),
        null,
        2,
      ),
      "utf8",
    );

    // Synthesize Neural Edge-TTS audio + exact WordBoundary timestamps + transition SFX in parallel
    const pythonExe = process.env.PYTHON_PATH || "python";
    await Promise.all([
      execFileAsync(pythonExe, [
        path.join(STUDIO_ROOT, "scripts", "tts_with_words.py"),
        "--input",
        scenesInputPath,
        "--out-dir",
        publicAssetsDir,
        "--voice",
        params.voice || "en-US-GuyNeural",
      ]),
      execFileAsync(pythonExe, [
        path.join(STUDIO_ROOT, "scripts", "generate_sfx.py"),
        "--out-dir",
        publicAssetsDir,
      ]),
    ]);

    const manifest = JSON.parse(
      fs.readFileSync(path.join(publicAssetsDir, "manifest.json"), "utf8"),
    ) as {
      audioFile: string;
      totalDurationMs: number;
      scenes: Array<{ id: string; startMs: number; durationMs: number }>;
      captions: Array<{ text: string; startMs: number; endMs: number }>;
    };

    // Align every scene AND every 3D actionBeat cuePhrase directly to exact spoken WordBoundary ms
    const syncedScenes = baseProps.scenes.map((scene, idx) => {
      const timing = manifest.scenes[idx];
      const startMs = timing?.startMs ?? idx * 6000;
      const durationMs = timing?.durationMs ?? 6000;
      const sceneCaptions = manifest.captions.filter(
        (c) => c.startMs >= startMs && c.startMs < startMs + durationMs,
      );
      const alignedBeats = alignActionBeatsToAudio(
        scene.actionBeats ?? [],
        startMs,
        durationMs,
        sceneCaptions,
      );

      return {
        ...scene,
        actionBeats: alignedBeats,
        startMs,
        durationMs,
      };
    });

    const inputProps: StudioVideoProps = {
      ...baseProps,
      audioSrc: `${renderRelDir.replace(/\\/g, "/")}/${manifest.audioFile}`,
      whooshSrc: `${renderRelDir.replace(/\\/g, "/")}/whoosh.mp3`,
      totalDurationMs: manifest.totalDurationMs,
      captions: manifest.captions,
      scenes: syncedScenes,
    };

    cachedBundleUrl = null;
    const serveUrl = await getServeUrl();

    const composition = await selectComposition({
      serveUrl,
      id: "CourseExplainer",
      inputProps,
      chromiumOptions: { gl: "angle" },
    });

    let lastLoggedPct = -10;
    await renderMedia({
      composition,
      serveUrl,
      codec: "h264",
      outputLocation: params.outputMp4Path,
      inputProps,
      chromiumOptions: { gl: "angle" },
      onProgress: ({ progress }) => {
        const pct = Math.floor(progress * 100);
        if (pct >= lastLoggedPct + 15 || pct === 100) {
          lastLoggedPct = pct;
          console.log(`[Remotion Render] ${pct}%`);
        }
      },
    });

    return {
      outputMp4Path: params.outputMp4Path,
      durationSec: Math.round(manifest.totalDurationMs / 1000),
      scenesCount: syncedScenes.length,
    };
  } finally {
    fs.rmSync(publicAssetsDir, { recursive: true, force: true });
  }
}
