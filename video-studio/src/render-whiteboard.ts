import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";
import { synthesizeAndSyncStoryboardTts } from "../../src/lib/tts-sync.server";
import {
  WB_FPS,
  WB_HEIGHT,
  WB_WIDTH,
  type WhiteboardStoryboard,
} from "../../src/lib/whiteboard-schema";

let cachedBundleDir: string | null = null;

async function ensureWhiteboardBundle(): Promise<string> {
  if (cachedBundleDir && fs.existsSync(cachedBundleDir)) {
    return cachedBundleDir;
  }
  const entryPoint = path.resolve(
    process.cwd(),
    fs.existsSync(path.resolve(process.cwd(), "src/index.ts"))
      ? "src/index.ts"
      : "video-studio/src/index.ts",
  );
  cachedBundleDir = await bundle({
    entryPoint,
    onProgress: () => undefined,
  });
  return cachedBundleDir;
}

export async function renderWhiteboardToMp4(options: {
  storyboard: WhiteboardStoryboard;
  outputPath: string;
  onProgress?: (pct: number) => void;
}): Promise<{
  outputPath: string;
  durationSeconds: number;
  storyboard: WhiteboardStoryboard;
}> {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "wb-render-"));
  const publicDir = path.join(workDir, "public");
  fs.mkdirSync(publicDir, { recursive: true });

  try {
    options.onProgress?.(8);
    const { storyboard: syncedStoryboard, masterAudioPath } =
      await synthesizeAndSyncStoryboardTts(options.storyboard, {
        workDir,
        includeDataUrlAudio: false,
      });

    let bundledDir = await ensureWhiteboardBundle();
    if (masterAudioPath && fs.existsSync(masterAudioPath)) {
      const publicAudioDir = path.join(bundledDir, "wb-audio");
      fs.mkdirSync(publicAudioDir, { recursive: true });
      const fileName = `${syncedStoryboard.id}-${Date.now()}.mp3`;
      fs.copyFileSync(masterAudioPath, path.join(publicAudioDir, fileName));
      syncedStoryboard.audioUrl = `/wb-audio/${fileName}`;
    }

    options.onProgress?.(25);
    const composition = await selectComposition({
      serveUrl: bundledDir,
      id: "WhiteboardExplainer",
      inputProps: syncedStoryboard,
    });

    await renderMedia({
      composition,
      serveUrl: bundledDir,
      codec: "h264",
      outputLocation: options.outputPath,
      inputProps: syncedStoryboard,
      concurrency: 2,
      onProgress: ({ progress }) => {
        // Map Remotion 0..1 render progress to 28..96%
        const pct = Math.min(96, Math.max(28, Math.round(28 + progress * 68)));
        options.onProgress?.(pct);
      },
    });

    // Clean up temporary copied audio from bundle
    if (syncedStoryboard.audioUrl?.startsWith("/wb-audio/")) {
      const copied = path.join(
        bundledDir,
        "wb-audio",
        path.basename(syncedStoryboard.audioUrl),
      );
      if (fs.existsSync(copied)) fs.unlinkSync(copied);
      delete syncedStoryboard.audioUrl;
    }

    options.onProgress?.(100);
    return {
      outputPath: options.outputPath,
      durationSeconds: Math.max(1, Math.round(syncedStoryboard.totalDurationMs / 1000)),
      storyboard: syncedStoryboard,
    };
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}
