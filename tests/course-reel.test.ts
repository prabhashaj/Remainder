import { describe, expect, test } from "bun:test";

import {
  buildBrowserTimedVideoProps,
  extractReelJson,
  normalizeStudioVideoProps,
} from "../src/lib/course-reel-schema";
import {
  findChunkTokenSpan,
  resolveWordDomIndex,
  tokenizeWords,
} from "../src/lib/speech-highlight";
import { chunkText } from "../src/lib/speech-service";

describe("course-reel-schema (3D Remotion)", () => {
  test("extractReelJson parses fenced JSON cleanly", () => {
    const raw = `Here is your script:\n\`\`\`json\n{"title":"K-Means Clustering","subtitle":"Find natural groups","scenes":[{"id":"s1","kind":"scenario_stage","headline":"Customer Segments","narration":"Imagine grouping shoppers without labels."},{"id":"s2","kind":"cutaway_mechanism","headline":"Centroid Pull","narration":"Each point moves toward its nearest center."},{"id":"s3","kind":"synthesis_finale","headline":"Iterate Until Stable","narration":"Repeat until cluster centers stop moving."}]}\n\`\`\``;
    const parsed = extractReelJson(raw) as { title?: string };
    expect(parsed.title).toBe("K-Means Clustering");
  });

  test("normalizeStudioVideoProps builds timelines, word captions, and aligns actionBeats", () => {
    const normalized = normalizeStudioVideoProps({
      title: "Gradient Descent Intuition",
      subtitle: "Follow the steepest downhill slope",
      scenes: [
        {
          id: "s1",
          kind: "scenario_stage",
          headline: "The Foggy Valley",
          environment: "nature_lab",
          propKind: "atom",
          narration: "Imagine standing blindfolded on a foggy hill trying to reach the lowest valley.",
          actionBeats: [
            { cuePhrase: "foggy hill", action: "focus", label: "Local Slope" },
            { cuePhrase: "lowest valley", action: "pulse", label: "Global Minimum" },
          ],
        },
        {
          id: "s2",
          kind: "cutaway_mechanism",
          headline: "Step Updates",
          narration: "Each step scales the negative gradient direction smoothly.",
        },
        {
          id: "s3",
          kind: "scale_comparison",
          headline: "Small vs Large Steps",
          leftLabel: "Tiny Learning Rate",
          rightLabel: "Balanced Step",
          narration: "Compare steady descent against oversized chaotic jumps.",
        },
      ],
    });

    expect(normalized).not.toBeNull();
    expect(normalized?.scenes.length).toBe(3);
    expect((normalized?.captions.length ?? 0) > 15).toBe(true);
    expect((normalized?.scenes[0]?.actionBeats[0]?.cueMs ?? 0) > 0).toBe(true);
  });

  test("buildBrowserTimedVideoProps produces sequential non-overlapping scene windows", () => {
    const timed = buildBrowserTimedVideoProps({
      title: "Test",
      subtitle: "Test sub",
      topic: "CS",
      totalDurationMs: 0,
      captions: [],
      scenes: [
        {
          id: "1",
          kind: "scenario_stage",
          chapterTitle: "Intro",
          headline: "One",
          subheadline: "",
          narration: "First short spoken scene.",
          environment: "studio_desk",
          propKind: "network",
          characterMood: "explaining",
          actionBeats: [],
          startMs: 0,
          durationMs: 0,
        },
        {
          id: "2",
          kind: "flow_highway",
          chapterTitle: "Flow",
          headline: "Two",
          subheadline: "",
          narration: "Second short spoken scene.",
          environment: "server_hall",
          propKind: "server",
          characterMood: "pointing",
          actionBeats: [],
          startMs: 0,
          durationMs: 0,
        },
        {
          id: "3",
          kind: "synthesis_finale",
          chapterTitle: "End",
          headline: "Three",
          subheadline: "",
          narration: "Third short spoken scene.",
          environment: "studio_desk",
          propKind: "rocket",
          characterMood: "celebrating",
          actionBeats: [],
          startMs: 0,
          durationMs: 0,
        },
      ],
    });

    expect(timed.scenes[1]?.startMs).toBe(timed.scenes[0]?.durationMs);
    expect(timed.totalDurationMs).toBe(
      (timed.scenes[0]?.durationMs ?? 0) +
        (timed.scenes[1]?.durationMs ?? 0) +
        (timed.scenes[2]?.durationMs ?? 0),
    );
  });
});

describe("speech-service chunkText", () => {
  test("packs consecutive short sentences together up to maxChunkLength", () => {
    const text = "First short point. Second short point. Third short point. Fourth short point.";
    const chunks = chunkText(text, 280);
    expect(chunks.length).toBe(1);
    expect(chunks[0]).toContain("First short point.");
    expect(chunks[0]).toContain("Fourth short point.");
  });
});

describe("speech-highlight", () => {
  test("findChunkTokenSpan locates chunk forward monotonically across repeated phrases", () => {
    const domWords = tokenizeWords(
      "Neural networks learn representations. Deep learning builds layers. Neural networks learn patterns quickly.",
    ).map((t) => t.word);
    const secondChunkTokens = tokenizeWords("Neural networks learn patterns quickly.");
    const secondChunkWords = secondChunkTokens.map((t) => t.word);

    const span = findChunkTokenSpan(domWords, secondChunkWords, 6);
    expect(span).not.toBeNull();
    expect(span?.startTokenIdx).toBe(8);
    expect(span?.endTokenIdx).toBe(12);

    const wordIdx = resolveWordDomIndex(secondChunkTokens, span!, {
      charIndex: 16,
      charLength: 5,
    });
    expect(wordIdx).toBe(10);
  });
});
