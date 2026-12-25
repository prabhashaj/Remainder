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
  STUDIO_SCRIPT_JSON_CONTRACT,
  alignActionBeatsToCaptions,
  extractReelJson,
  normalizeStudioVideoProps,
  type StudioVideoProps,
} from "../../src/lib/course-reel-schema";

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const STUDIO_ROOT = path.resolve(__dirname, "..");
const REPO_ROOT = path.resolve(STUDIO_ROOT, "..");

let cachedBundleUrl: string | null = null;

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
    };
  }
  const mistralKey = process.env.MISTRAL_API_KEY;
  if (mistralKey) {
    const mistral = createMistral({ apiKey: mistralKey });
    return {
      model: mistral(process.env.MISTRAL_MODEL || "mistral-medium-latest"),
    };
  }
  const geminiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  if (geminiKey) {
    const google = createGoogleGenerativeAI({ apiKey: geminiKey });
    return {
      model: google(process.env.GEMINI_MODEL || "gemini-2.5-flash"),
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
    };
  }
  throw new Error("No AI API key configured in .env");
}

export async function generateVideoScript(params: {
  title: string;
  topic: string;
  content: string;
}): Promise<StudioVideoProps> {
  const skillPath = path.join(REPO_ROOT, "skills", "remotion-3d-course", "SKILL.md");
  const skillMd = fs.existsSync(skillPath)
    ? fs.readFileSync(skillPath, "utf8")
    : "Direct a bespoke 16:9 animated conceptual explainer video.";

  const { model } = getAiModel();

  const prompt = `Topic Domain: ${params.topic}
Lesson Title: ${params.title}

Lesson Material:
${params.content.slice(0, 5200)}

Create a bespoke 5 to 6 scene 16:9 visual explainer tailored specifically to "${params.title}" using varied simulators and custom topic data. Output ONLY raw JSON.`;

  const res = await generateText({
    model,
    system: `${skillMd}\n\n${STUDIO_SCRIPT_JSON_CONTRACT}`,
    prompt,
    maxRetries: 1,
    abortSignal: AbortSignal.timeout(28000),
  });

  const raw = extractReelJson(res.text);
  const parsed = normalizeStudioVideoProps(raw, params.title);
  if (!parsed) {
    throw new Error("Failed to parse valid video script from AI response");
  }
  return parsed;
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

    const syncedScenes = baseProps.scenes.map((scene, idx) => {
      const timing = manifest.scenes[idx];
      const startMs = timing?.startMs ?? idx * 6000;
      const durationMs = timing?.durationMs ?? 6000;
      const sceneCaptions = manifest.captions.filter(
        (c) => c.startMs >= startMs && c.startMs < startMs + durationMs,
      );
      const alignedBeats = alignActionBeatsToCaptions(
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
    });

    let lastLoggedPct = -10;
    await renderMedia({
      composition,
      serveUrl,
      codec: "h264",
      outputLocation: params.outputMp4Path,
      inputProps,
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
