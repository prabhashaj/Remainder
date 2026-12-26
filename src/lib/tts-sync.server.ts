import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  WHITEBOARD_VOICE_PRESETS,
  recomputeStoryboardTiming,
  type WhiteboardScene,
  type WhiteboardStoryboard,
  type WhiteboardVoicePreset,
  type WordTiming,
} from "./whiteboard-schema";

export { WHITEBOARD_VOICE_PRESETS, type WhiteboardVoicePreset };

export interface CachedSceneTts {
  cacheKey: string;
  voice: string;
  durationMs: number;
  wordTimings: WordTiming[];
  mp3Base64: string;
}

export function hashSceneTtsKey(voice: string, narration: string): string {
  const normalized = `${voice.trim().toLowerCase()}::${narration.trim().replace(/\s+/g, " ")}`;
  return createHash("sha256").update(normalized).digest("hex").slice(0, 24);
}

/**
 * Resolves scene animation trigger cues against real TTS word timestamps
 * and guarantees all elements finish entering before the scene ends.
 */
export function alignSceneTimingWithWords(
  scene: WhiteboardScene,
  audioDurationMs: number,
  wordTimings: WordTiming[],
  tailPadMs = 380,
): WhiteboardScene {
  const actualDurationMs = Math.max(1500, Math.round(audioDurationMs + tailPadMs));

  const alignedElements = scene.elements.map((el) => {
    let resolvedEnter = el.enterMs;

    if (el.cuePhrase && wordTimings.length > 0) {
      const needleTokens = el.cuePhrase
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, " ")
        .split(/\s+/)
        .filter(Boolean);
      const firstToken = needleTokens[0];
      if (firstToken) {
        const hit = wordTimings.find((w) =>
          w.text.toLowerCase().includes(firstToken),
        );
        if (hit) {
          resolvedEnter = Math.max(0, Math.round(hit.startMs));
        }
      }
    }

    // Clamp enterMs so drawing completes visibly inside actual scene duration
    const maxEnter = Math.max(0, actualDurationMs - el.drawDurationMs - 250);
    return {
      ...el,
      enterMs: Math.min(resolvedEnter, maxEnter),
    };
  });

  return {
    ...scene,
    durationMs: actualDurationMs,
    wordTimings,
    elements: alignedElements,
  };
}

function getLocalCacheDir(): string {
  const dir = path.join(os.tmpdir(), "remispace-wb-tts-cache");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function resolveTtsScriptPath(): string {
  const candidates = [
    path.resolve(process.cwd(), "video-studio", "scripts", "tts_with_words.py"),
    path.resolve(process.cwd(), "scripts", "tts_with_words.py"),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error(
    `Could not locate tts_with_words.py (checked ${candidates.join(", ")})`,
  );
}

interface TtsManifestScene {
  id: string;
  startMs: number;
  durationMs: number;
  audioDurationMs: number;
}

interface TtsManifest {
  audioFile: string;
  totalDurationMs: number;
  scenes: TtsManifestScene[];
  captions: Array<{ text: string; startMs: number; endMs: number }>;
}

/**
 * Synthesizes per-scene audio and word timestamps (reusing identical content-hash
 * cache hits first), measures true audio durations, updates scene timing and
 * synchronized captions, and optionally stitches master MP3 for MP4 rendering.
 */
export async function synthesizeAndSyncStoryboardTts(
  storyboard: WhiteboardStoryboard,
  options?: {
    workDir?: string;
    includeDataUrlAudio?: boolean;
  },
): Promise<{
  storyboard: WhiteboardStoryboard;
  masterAudioPath?: string;
  cacheHits: number;
  synthesizedCount: number;
}> {
  const cacheDir = getLocalCacheDir();
  const voice = storyboard.voice || "en-US-AndrewNeural";
  const workDir =
    options?.workDir ||
    fs.mkdtempSync(path.join(os.tmpdir(), "remispace-wb-tts-run-"));
  fs.mkdirSync(workDir, { recursive: true });

  let cacheHits = 0;
  let synthesizedCount = 0;

  const missingIndices: number[] = [];
  const resolvedPerScene: Array<{
    mp3Path: string;
    audioDurationMs: number;
    wordTimings: WordTiming[];
  } | null> = storyboard.scenes.map((scene, idx) => {
    const key = hashSceneTtsKey(voice, scene.narration);
    const metaFile = path.join(cacheDir, `${key}.json`);
    const audioFile = path.join(cacheDir, `${key}.mp3`);
    if (fs.existsSync(metaFile) && fs.existsSync(audioFile)) {
      try {
        const meta = JSON.parse(fs.readFileSync(metaFile, "utf-8")) as {
          durationMs: number;
          wordTimings: WordTiming[];
        };
        const targetSceneMp3 = path.join(workDir, `scene_${idx}.mp3`);
        fs.copyFileSync(audioFile, targetSceneMp3);
        cacheHits++;
        return {
          mp3Path: targetSceneMp3,
          audioDurationMs: meta.durationMs,
          wordTimings: meta.wordTimings,
        };
      } catch {
        // Corrupt cache entry falls through to fresh synthesis
      }
    }
    missingIndices.push(idx);
    return null;
  });

  if (missingIndices.length > 0) {
    const ttsWorkDir = path.join(workDir, "tts_batch");
    fs.mkdirSync(ttsWorkDir, { recursive: true });
    const batchScenes = missingIndices.map((idx) => ({
      id: storyboard.scenes[idx]!.id,
      title: storyboard.scenes[idx]!.title,
      narration: storyboard.scenes[idx]!.narration,
    }));

    const inputJsonPath = path.join(ttsWorkDir, "input.json");
    fs.writeFileSync(inputJsonPath, JSON.stringify(batchScenes), "utf-8");

    const scriptPath = resolveTtsScriptPath();
    const pythonCmd = process.env["PYTHON_PATH"] || "python";
    const py = spawnSync(
      pythonCmd,
      [
        scriptPath,
        "--input",
        inputJsonPath,
        "--out-dir",
        ttsWorkDir,
        "--voice",
        voice,
        "--pause-ms",
        "280",
      ],
      { encoding: "utf-8", timeout: 120000 },
    );

    if (py.status !== 0) {
      throw new Error(
        `TTS synthesis failed (${py.status}): ${py.stderr || py.stdout}`,
      );
    }

    const manifestPath = path.join(ttsWorkDir, "manifest.json");
    const manifest = JSON.parse(
      fs.readFileSync(manifestPath, "utf-8"),
    ) as TtsManifest;

    missingIndices.forEach((origIdx, batchPos) => {
      const mScene = manifest.scenes[batchPos];
      const sceneMp3 = path.join(ttsWorkDir, `scene_${batchPos}.mp3`);
      if (!mScene || !fs.existsSync(sceneMp3)) {
        throw new Error(`Missing synthesized TTS output for scene ${origIdx + 1}`);
      }

      const wordsInScene: WordTiming[] = manifest.captions
        .filter(
          (w) =>
            w.startMs >= mScene.startMs &&
            w.startMs < mScene.startMs + mScene.durationMs,
        )
        .map((w) => ({
          text: w.text,
          startMs: Math.max(0, Math.round(w.startMs - mScene.startMs)),
          endMs: Math.max(0, Math.round(w.endMs - mScene.startMs)),
        }));

      const destMp3 = path.join(workDir, `scene_${origIdx}.mp3`);
      fs.copyFileSync(sceneMp3, destMp3);

      // Persist in content-addressed TTS cache
      const origScene = storyboard.scenes[origIdx]!;
      const key = hashSceneTtsKey(voice, origScene.narration);
      fs.copyFileSync(sceneMp3, path.join(cacheDir, `${key}.mp3`));
      fs.writeFileSync(
        path.join(cacheDir, `${key}.json`),
        JSON.stringify({
          durationMs: mScene.audioDurationMs,
          wordTimings: wordsInScene,
        }),
        "utf-8",
      );

      synthesizedCount++;
      resolvedPerScene[origIdx] = {
        mp3Path: destMp3,
        audioDurationMs: mScene.audioDurationMs,
        wordTimings: wordsInScene,
      };
    });
  }

  // Stitch final master audio MP3 with 280ms breath gaps between scenes
  const pauseMs = 280;
  const silenceMp3 = path.join(workDir, "silence.mp3");
  const silenceRes = spawnSync(
    "ffmpeg",
    [
      "-y",
      "-f",
      "lavfi",
      "-i",
      "anullsrc=r=24000:cl=mono",
      "-t",
      (pauseMs / 1000).toFixed(3),
      "-q:a",
      "9",
      "-acodec",
      "libmp3lame",
      silenceMp3,
    ],
    { encoding: "utf-8", timeout: 30000 },
  );
  if (silenceRes.status !== 0) {
    throw new Error(`ffmpeg silence failed: ${silenceRes.stderr}`);
  }

  const concatLines: string[] = [];
  resolvedPerScene.forEach((item, idx) => {
    if (!item) return;
    concatLines.push(`file '${item.mp3Path.replace(/\\/g, "/")}'`);
    if (idx < resolvedPerScene.length - 1) {
      concatLines.push(`file '${silenceMp3.replace(/\\/g, "/")}'`);
    }
  });

  const concatTxt = path.join(workDir, "concat.txt");
  fs.writeFileSync(concatTxt, concatLines.join("\n"), "utf-8");

  const masterMp3 = path.join(workDir, "whiteboard-master.mp3");
  const concatRes = spawnSync(
    "ffmpeg",
    [
      "-y",
      "-f",
      "concat",
      "-safe",
      "0",
      "-i",
      concatTxt,
      "-acodec",
      "libmp3lame",
      "-ab",
      "192k",
      "-ar",
      "44100",
      masterMp3,
    ],
    { encoding: "utf-8", timeout: 60000 },
  );
  if (concatRes.status !== 0) {
    throw new Error(`ffmpeg audio concat failed: ${concatRes.stderr}`);
  }

  const syncedScenes: WhiteboardScene[] = storyboard.scenes.map((scene, idx) => {
    const resolved = resolvedPerScene[idx]!;
    const tailPad = idx < storyboard.scenes.length - 1 ? pauseMs : 420;
    const aligned = alignSceneTimingWithWords(
      scene,
      resolved.audioDurationMs,
      resolved.wordTimings,
      tailPad,
    );
    if (options?.includeDataUrlAudio) {
      const mp3Buf = fs.readFileSync(resolved.mp3Path);
      return {
        ...aligned,
        audioUrl: `data:audio/mpeg;base64,${mp3Buf.toString("base64")}`,
      };
    }
    return aligned;
  });

  const updated = recomputeStoryboardTiming({
    ...storyboard,
    scenes: syncedScenes,
    ...(options?.includeDataUrlAudio
      ? {
          audioUrl: `data:audio/mpeg;base64,${fs.readFileSync(masterMp3).toString("base64")}`,
        }
      : {}),
  });

  return {
    storyboard: updated,
    masterAudioPath: masterMp3,
    cacheHits,
    synthesizedCount,
  };
}
