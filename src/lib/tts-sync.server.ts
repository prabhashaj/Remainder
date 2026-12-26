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

// MPEG-1 / MPEG-2 Layer III lookup tables for zero-dependency pure-TS duration parsing
const BITRATES_V1_L3 = [
  0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0,
];
const BITRATES_V2_L3 = [
  0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0,
];
const SAMPLE_RATES: Record<number, number[]> = {
  3: [44100, 48000, 32000], // MPEG 1
  2: [22050, 24000, 16000], // MPEG 2
  0: [11025, 12000, 8000], // MPEG 2.5
};

/** Strips leading ID3v2 and trailing ID3v1 metadata tags from an MP3 buffer. */
export function stripId3Tags(buf: Buffer): Buffer {
  let start = 0;
  if (
    buf.length >= 10 &&
    buf[0] === 0x49 &&
    buf[1] === 0x44 &&
    buf[2] === 0x33
  ) {
    const size =
      ((buf[6]! & 0x7f) << 21) |
      ((buf[7]! & 0x7f) << 14) |
      ((buf[8]! & 0x7f) << 7) |
      (buf[9]! & 0x7f);
    start = Math.min(buf.length, 10 + size);
  }
  let end = buf.length;
  if (
    end - start >= 128 &&
    buf[end - 128] === 0x54 &&
    buf[end - 127] === 0x41 &&
    buf[end - 126] === 0x47
  ) {
    end -= 128;
  }
  return buf.subarray(start, end);
}

/** Measures exact MP3 playback duration in ms using MPEG audio frame headers. */
export function measureMp3DurationMs(rawBuf: Buffer): number {
  const buf = stripId3Tags(rawBuf);
  let offset = 0;
  let totalMs = 0;

  while (offset + 4 <= buf.length) {
    if (buf[offset] !== 0xff || (buf[offset + 1]! & 0xe0) !== 0xe0) {
      offset++;
      continue;
    }

    const b1 = buf[offset + 1]!;
    const b2 = buf[offset + 2]!;
    const versionBits = (b1 >> 3) & 0x03;
    const layerBits = (b1 >> 1) & 0x03;
    const bitrateIdx = (b2 >> 4) & 0x0f;
    const srIdx = (b2 >> 2) & 0x03;
    const padding = (b2 >> 1) & 0x01;

    if (versionBits === 1 || layerBits !== 1 || srIdx === 3) {
      offset++;
      continue;
    }

    const rates = SAMPLE_RATES[versionBits];
    const sampleRate = rates?.[srIdx];
    const bitrateKbps =
      versionBits === 3 ? BITRATES_V1_L3[bitrateIdx] : BITRATES_V2_L3[bitrateIdx];

    if (!sampleRate || !bitrateKbps) {
      offset++;
      continue;
    }

    const samplesPerFrame = versionBits === 3 ? 1152 : 576;
    const coefficient = versionBits === 3 ? 144 : 72;
    const frameLength =
      Math.floor((coefficient * bitrateKbps * 1000) / sampleRate) + padding;

    if (frameLength <= 4 || offset + frameLength > buf.length) {
      break;
    }

    totalMs += (samplesPerFrame / sampleRate) * 1000;
    offset += frameLength;
  }

  return Math.round(totalMs);
}

export function buildProportionalWordTimings(
  text: string,
  durationMs: number,
  startOffsetMs = 60,
): WordTiming[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const usableMs = Math.max(400, durationMs - startOffsetMs - 80);
  const weights = words.map((w) => Math.max(2, w.replace(/[^a-z0-9]/gi, "").length + 1));
  const totalWeight = weights.reduce((a, b) => a + b, 0);

  let cursor = startOffsetMs;
  return words.map((word, idx) => {
    const slice = Math.round((weights[idx]! / totalWeight) * usableMs);
    const startMs = cursor;
    const endMs =
      idx === words.length - 1 ? startOffsetMs + usableMs : startMs + Math.max(90, slice);
    cursor = endMs;
    return { text: word, startMs, endMs };
  });
}

function splitSpeechChunks(text: string, maxChars = 175): string[] {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (!cleaned) return [];
  if (cleaned.length <= maxChars) return [cleaned];

  const clauses = cleaned.split(/(?<=[.!?।,;:])\s+/);
  const chunks: string[] = [];
  let current = "";

  for (const clause of clauses) {
    if (!clause) continue;
    if ((current ? current.length + 1 : 0) + clause.length <= maxChars) {
      current = current ? `${current} ${clause}` : clause;
      continue;
    }
    if (current) {
      chunks.push(current);
      current = "";
    }
    if (clause.length <= maxChars) {
      current = clause;
    } else {
      const words = clause.split(/\s+/);
      for (const w of words) {
        if ((current ? current.length + 1 : 0) + w.length <= maxChars) {
          current = current ? `${current} ${w}` : w;
        } else {
          if (current) chunks.push(current);
          current = w;
        }
      }
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

function languageCodeFromVoiceOrLocale(voice: string, fallbackLang = "en"): string {
  const lower = voice.toLowerCase();
  const prefix = lower.split("-")[0];
  if (prefix && /^[a-z]{2}$/.test(prefix)) return prefix;
  return fallbackLang.toLowerCase().slice(0, 2) || "en";
}

async function synthesizeViaOpenAi(
  text: string,
  voicePreset: string,
): Promise<Buffer | null> {
  const apiKey = process.env["OPENAI_API_KEY"];
  if (!apiKey) return null;

  const isFemale = /aria|swara|dalia|denise|katja|nanami/i.test(voicePreset);
  const openAiVoice = isFemale ? "nova" : "onyx";

  try {
    const res = await fetch("https://api.openai.com/v1/audio/speech", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "tts-1",
        input: text,
        voice: openAiVoice,
        response_format: "mp3",
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) return null;
    const arr = await res.arrayBuffer();
    return arr.byteLength > 200 ? Buffer.from(arr) : null;
  } catch {
    return null;
  }
}

async function synthesizeViaHttpTts(
  text: string,
  langCode: string,
): Promise<Buffer | null> {
  const chunks = splitSpeechChunks(text, 175);
  if (chunks.length === 0) return null;

  try {
    const partBuffers: Buffer[] = [];
    for (const chunk of chunks) {
      const url = `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(
        chunk,
      )}&tl=${encodeURIComponent(langCode)}&client=tw-ob`;
      const res = await fetch(url, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36",
          Referer: "https://translate.google.com/",
        },
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) return null;
      const arr = await res.arrayBuffer();
      if (arr.byteLength < 100) return null;
      partBuffers.push(stripId3Tags(Buffer.from(arr)));
    }
    return Buffer.concat(partBuffers);
  } catch {
    return null;
  }
}

function getLocalCacheDir(): string {
  const dir = path.join(os.tmpdir(), "remispace-wb-tts-cache");
  try {
    fs.mkdirSync(dir, { recursive: true });
  } catch {
    // Ignore read-only environments
  }
  return dir;
}

function resolveTtsScriptPath(): string | null {
  const candidates = [
    path.resolve(process.cwd(), "video-studio", "scripts", "tts_with_words.py"),
    path.resolve(process.cwd(), "scripts", "tts_with_words.py"),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

function hasLocalPythonEdgeTts(): boolean {
  const script = resolveTtsScriptPath();
  if (!script) return false;
  try {
    const pythonCmd = process.env["PYTHON_PATH"] || "python";
    const probe = spawnSync(pythonCmd, ["-c", "import edge_tts"], {
      timeout: 3000,
    });
    if (probe.status !== 0) return false;
    const ff = spawnSync("ffmpeg", ["-version"], { timeout: 3000 });
    return ff.status === 0;
  } catch {
    return false;
  }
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
 * Synthesizes per-scene audio and word timestamps cleanly across both local
 * desktops (Python edge-tts + ffmpeg when present) and serverless hosts
 * (OpenAI TTS -> Google Translate HTTP TTS + pure-TS MP3 duration & concat).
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
  voiceProvider: "edge-python" | "openai-http" | "google-http" | "silent-fallback";
}> {
  const cacheDir = getLocalCacheDir();
  const voice = storyboard.voice || "en-US-AndrewNeural";
  const langCode = languageCodeFromVoiceOrLocale(voice, storyboard.language);
  const workDir =
    options?.workDir ||
    fs.mkdtempSync(path.join(os.tmpdir(), "remispace-wb-tts-run-"));
  fs.mkdirSync(workDir, { recursive: true });

  let cacheHits = 0;
  let synthesizedCount = 0;
  let voiceProvider: "edge-python" | "openai-http" | "google-http" | "silent-fallback" =
    "google-http";

  const missingIndices: number[] = [];
  const resolvedPerScene: Array<{
    mp3Path?: string;
    mp3Buffer?: Buffer;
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
        const buf = fs.readFileSync(audioFile);
        fs.writeFileSync(targetSceneMp3, buf);
        cacheHits++;
        return {
          mp3Path: targetSceneMp3,
          mp3Buffer: buf,
          audioDurationMs: meta.durationMs,
          wordTimings: meta.wordTimings,
        };
      } catch {
        // Fall through to fresh synthesis
      }
    }
    missingIndices.push(idx);
    return null;
  });

  if (missingIndices.length > 0) {
    const usePython = hasLocalPythonEdgeTts();
    let pythonSucceeded = false;

    if (usePython) {
      try {
        const ttsWorkDir = path.join(workDir, "tts_batch");
        fs.mkdirSync(ttsWorkDir, { recursive: true });
        const batchScenes = missingIndices.map((idx) => ({
          id: storyboard.scenes[idx]!.id,
          title: storyboard.scenes[idx]!.title,
          narration: storyboard.scenes[idx]!.narration,
        }));

        const inputJsonPath = path.join(ttsWorkDir, "input.json");
        fs.writeFileSync(inputJsonPath, JSON.stringify(batchScenes), "utf-8");

        const scriptPath = resolveTtsScriptPath()!;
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
            "260",
          ],
          { encoding: "utf-8", timeout: 120000 },
        );

        if (py.status === 0) {
          const manifestPath = path.join(ttsWorkDir, "manifest.json");
          const manifest = JSON.parse(
            fs.readFileSync(manifestPath, "utf-8"),
          ) as TtsManifest;

          missingIndices.forEach((origIdx, batchPos) => {
            const mScene = manifest.scenes[batchPos];
            const sceneMp3 = path.join(ttsWorkDir, `scene_${batchPos}.mp3`);
            if (!mScene || !fs.existsSync(sceneMp3)) {
              throw new Error(`Missing output for scene ${origIdx + 1}`);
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

            const buf = fs.readFileSync(sceneMp3);
            const destMp3 = path.join(workDir, `scene_${origIdx}.mp3`);
            fs.writeFileSync(destMp3, buf);

            const origScene = storyboard.scenes[origIdx]!;
            const key = hashSceneTtsKey(voice, origScene.narration);
            try {
              fs.writeFileSync(path.join(cacheDir, `${key}.mp3`), buf);
              fs.writeFileSync(
                path.join(cacheDir, `${key}.json`),
                JSON.stringify({
                  durationMs: mScene.audioDurationMs,
                  wordTimings: wordsInScene,
                }),
                "utf-8",
              );
            } catch {
              // Non-fatal cache write error
            }

            synthesizedCount++;
            resolvedPerScene[origIdx] = {
              mp3Path: destMp3,
              mp3Buffer: buf,
              audioDurationMs: mScene.audioDurationMs,
              wordTimings: wordsInScene,
            };
          });
          pythonSucceeded = true;
          voiceProvider = "edge-python";
        }
      } catch {
        // Gracefully fall back to pure-TypeScript serverless HTTP TTS
      }
    }

    if (!pythonSucceeded) {
      for (const origIdx of missingIndices) {
        const scene = storyboard.scenes[origIdx]!;
        let mp3Buf = await synthesizeViaOpenAi(scene.narration, voice);
        if (mp3Buf) {
          voiceProvider = "openai-http";
        } else {
          mp3Buf = await synthesizeViaHttpTts(scene.narration, langCode);
          if (mp3Buf) voiceProvider = "google-http";
        }

        if (mp3Buf) {
          const measuredMs = measureMp3DurationMs(mp3Buf);
          const audioDurationMs = Math.max(1400, measuredMs || scene.durationMs);
          const wordTimings = buildProportionalWordTimings(
            scene.narration,
            audioDurationMs,
          );
          const destMp3 = path.join(workDir, `scene_${origIdx}.mp3`);
          fs.writeFileSync(destMp3, mp3Buf);

          const key = hashSceneTtsKey(voice, scene.narration);
          try {
            fs.writeFileSync(path.join(cacheDir, `${key}.mp3`), mp3Buf);
            fs.writeFileSync(
              path.join(cacheDir, `${key}.json`),
              JSON.stringify({ durationMs: audioDurationMs, wordTimings }),
              "utf-8",
            );
          } catch {
            // Non-fatal cache error
          }

          synthesizedCount++;
          resolvedPerScene[origIdx] = {
            mp3Path: destMp3,
            mp3Buffer: mp3Buf,
            audioDurationMs,
            wordTimings,
          };
        } else {
          voiceProvider = "silent-fallback";
          const estMs = Math.max(2400, scene.narration.split(/\s+/).length * 360);
          resolvedPerScene[origIdx] = {
            audioDurationMs: estMs,
            wordTimings: buildProportionalWordTimings(scene.narration, estMs),
          };
        }
      }
    }
  }

  // Stitch final master MP3 buffer purely in Node (no ffmpeg required in serverless runtime)
  const rawAudioParts: Buffer[] = [];
  for (const item of resolvedPerScene) {
    if (item?.mp3Buffer) {
      rawAudioParts.push(stripId3Tags(item.mp3Buffer));
    }
  }

  const masterMp3Path = path.join(workDir, "whiteboard-master.mp3");
  let masterMp3Buf: Buffer | null = null;
  if (rawAudioParts.length > 0) {
    masterMp3Buf = Buffer.concat(rawAudioParts);
    fs.writeFileSync(masterMp3Path, masterMp3Buf);
  }

  const syncedScenes: WhiteboardScene[] = storyboard.scenes.map((scene, idx) => {
    const resolved = resolvedPerScene[idx];
    if (!resolved) return scene;
    const aligned = alignSceneTimingWithWords(
      scene,
      resolved.audioDurationMs,
      resolved.wordTimings,
      idx < storyboard.scenes.length - 1 ? 260 : 380,
    );
    if (options?.includeDataUrlAudio && resolved.mp3Buffer) {
      return {
        ...aligned,
        audioUrl: `data:audio/mpeg;base64,${resolved.mp3Buffer.toString("base64")}`,
      };
    }
    return aligned;
  });

  const updated = recomputeStoryboardTiming({
    ...storyboard,
    scenes: syncedScenes,
    ...(options?.includeDataUrlAudio && masterMp3Buf
      ? {
          audioUrl: `data:audio/mpeg;base64,${masterMp3Buf.toString("base64")}`,
        }
      : {}),
  });

  return {
    storyboard: updated,
    ...(masterMp3Buf ? { masterAudioPath: masterMp3Path } : {}),
    cacheHits,
    synthesizedCount,
    voiceProvider,
  };
}
