import { describe, expect, test } from "bun:test";

import {
  estimateSceneDuration,
  extractReelJson,
  normalizeLessonReel,
  type ReelScene,
} from "../src/lib/course-reel-schema";
import {
  findChunkTokenSpan,
  resolveWordDomIndex,
  tokenizeWords,
} from "../src/lib/speech-highlight";
import { chunkText } from "../src/lib/speech-service";

describe("course-reel-schema", () => {
  test("extractReelJson parses fenced JSON cleanly", () => {
    const raw = `Here is your storyboard:\n\`\`\`json\n{"title":"Binary Search","subtitle":"Halve the space","scenes":[{"id":"s1","kind":"title_hook","title":"Why Halve?","narration":"Imagine searching a phone book.","keyTakeaway":"Cut search space in half."}]}\n\`\`\``;
    const parsed = extractReelJson(raw) as { title?: string };
    expect(parsed.title).toBe("Binary Search");
  });

  test("normalizeLessonReel fills missing scene durations from narration length", () => {
    const normalized = normalizeLessonReel({
      title: "Gradient Descent",
      subtitle: "Follow the slope downhill",
      scenes: [
        {
          id: "s1",
          kind: "title_hook",
          title: "The Valley Problem",
          narration:
            "Imagine standing blindfolded on a foggy hillside and trying to reach the lowest valley floor step by step.",
          keyTakeaway: "Steps follow the steepest local downward slope.",
        },
        {
          id: "s2",
          kind: "code_walkthrough",
          title: "Update Rule",
          language: "python",
          code: "for step in range(steps):\n  w = w - lr * grad(w)",
          focusBeats: [{ lineStart: 2, lineEnd: 2, caption: "Move opposite the gradient." }],
          narration: "Each iteration subtracts the scaled gradient.",
          keyTakeaway: "Learning rate scales every update step.",
        },
        {
          id: "s3",
          kind: "checkpoint_pause",
          title: "Predict Divergence",
          question: "What happens if lr is far too large?",
          options: ["Converges faster", "Overshoots & diverges", "Stops moving", "Zeroes gradient"],
          correctIndex: 1,
          explanation: "Huge steps leap past the minimum.",
          narration: "Pause and predict what happens when the step size explodes.",
          keyTakeaway: "Oversized learning rates destabilize training.",
        },
      ],
    });

    expect(normalized).not.toBeNull();
    expect(normalized?.scenes.length).toBe(3);
    expect((normalized?.scenes[0]?.durationSeconds ?? 0) >= 7).toBe(true);
  });

  test("estimateSceneDuration respects bounds", () => {
    const shortScene: ReelScene = {
      id: "x",
      kind: "title_hook",
      badge: "Hook",
      title: "Short",
      narration: "Quick tip.",
      keyTakeaway: "Keep it brief.",
    };
    expect(estimateSceneDuration(shortScene)).toBe(7);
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
      charIndex: 16, // "learn"
      charLength: 5,
    });
    expect(wordIdx).toBe(10);
  });
});
