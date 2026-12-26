import { describe, expect, test } from "bun:test";
import {
  SAMPLE_WHITEBOARD_STORYBOARD,
  WB_ELEMENT_KINDS,
  WB_HEIGHT,
  WB_SAFE_STAGE,
  WB_WIDTH,
  WhiteboardStoryboardSchema,
  recomputeStoryboardTiming,
  resolveElementColor,
} from "../src/lib/whiteboard-schema";
import {
  resolveSceneLayout,
  validateSceneLayout,
} from "../src/lib/whiteboard-layout";
import {
  generateWhiteboardStoryboard,
  parseAndRepairWhiteboardJson,
  regenerateWhiteboardScene,
} from "../src/lib/agents/whiteboard-director.server";
import {
  alignSceneTimingWithWords,
  buildProportionalWordTimings,
  hashSceneTtsKey,
  measureMp3DurationMs,
  synthesizeAndSyncStoryboardTts,
} from "../src/lib/tts-sync.server";
import { computeStoryboardRenderHash } from "../src/lib/whiteboard-service.server";

describe("Whiteboard schema & landscape geometry", () => {
  test("validates landscape 1920x1080 dimensions and reserved UI margins", () => {
    expect(WB_WIDTH).toBe(1920);
    expect(WB_HEIGHT).toBe(1080);
    // Keep clear at bottom >= 220px and right >= 120px
    expect(WB_HEIGHT - WB_SAFE_STAGE.bottom).toBeGreaterThanOrEqual(220);
    expect(WB_WIDTH - WB_SAFE_STAGE.right).toBeGreaterThanOrEqual(120);
  });

  test("SAMPLE_WHITEBOARD_STORYBOARD passes strict schema and includes all 10 component kinds", () => {
    const parsed = WhiteboardStoryboardSchema.parse(SAMPLE_WHITEBOARD_STORYBOARD);
    expect(parsed.scenes.length).toBeGreaterThanOrEqual(3);
    expect(parsed.palette.length).toBeLessThanOrEqual(3);

    const seenKinds = new Set<string>();
    for (const scene of parsed.scenes) {
      for (const el of scene.elements) {
        seenKinds.add(el.kind);
      }
    }

    for (const kind of WB_ELEMENT_KINDS) {
      expect(seenKinds.has(kind)).toBe(true);
    }
  });

  test("caps accent colors to max 3 palette slots + chalk", () => {
    const palette = ["#f59e0b", "#38bdf8"];
    expect(resolveElementColor("chalk", palette)).toBe("#f4f4f5");
    expect(resolveElementColor("accent1", palette)).toBe("#f59e0b");
    expect(resolveElementColor("accent2", palette)).toBe("#38bdf8");
    expect(resolveElementColor("accent3", palette)).toBe("#f59e0b");
  });

  test("recomputeStoryboardTiming synchronizes startMs, totalDurationMs, and captions", () => {
    const updated = recomputeStoryboardTiming({
      ...SAMPLE_WHITEBOARD_STORYBOARD,
      scenes: SAMPLE_WHITEBOARD_STORYBOARD.scenes.map((s, idx) => ({
        ...s,
        durationMs: idx === 0 ? 4000 : 3000,
      })),
    });

    expect(updated.scenes[0]?.startMs).toBe(0);
    expect(updated.scenes[1]?.startMs).toBe(4000);
    expect(updated.totalDurationMs).toBe(4000 + 3000 * (updated.scenes.length - 1));
    expect(updated.captions.length).toBeGreaterThan(10);
  });
});

describe("Whiteboard anti-overlap & safe-bounds layout engine", () => {
  test("all sample scenes resolve with zero overlaps and zero overflows", () => {
    for (const scene of SAMPLE_WHITEBOARD_STORYBOARD.scenes) {
      const resolved = resolveSceneLayout(scene.elements);
      const violations = validateSceneLayout(resolved);
      expect(violations).toEqual([]);
    }
  });

  test("separates deliberately stacked and out-of-bounds elements cleanly", () => {
    const crowded = resolveSceneLayout([
      {
        id: "a",
        kind: "box",
        x: 50,
        y: 50,
        w: 45,
        h: 40,
        title: "First Box",
        colorSlot: "accent1",
        animation: "draw",
        enterMs: 0,
        drawDurationMs: 600,
        fillStyle: "hachure",
      },
      {
        id: "b",
        kind: "box",
        x: 52,
        y: 52,
        w: 45,
        h: 40,
        title: "Overlapping Box",
        colorSlot: "accent2",
        animation: "draw",
        enterMs: 200,
        drawDurationMs: 600,
        fillStyle: "none",
      },
      {
        id: "c",
        kind: "robot",
        x: 92,
        y: 90,
        w: 20,
        h: 45,
        label: "Edge Robot",
        mood: "friendly",
        colorSlot: "accent3",
        animation: "draw",
        enterMs: 400,
        drawDurationMs: 600,
      },
    ]);

    const violations = validateSceneLayout(crowded);
    expect(violations).toEqual([]);
  });
});

describe("Phase 2: Dynamic LLM storyboard director & JSON repair/retry", () => {
  const sampleInput = {
    topic: "How DNS Resolves Domain Names",
    durationSec: 20,
    tone: "clear" as const,
    language: "en",
    voice: "en-US-AndrewNeural",
  };

  test("repairs oversized palettes (>3 colors), fenced JSON, and keeps layout valid", () => {
    const dirtyLlmJson = [
      "Sure! Here is your whiteboard plan:",
      "```json",
      JSON.stringify({
        title: "DNS In Plain Words",
        palette: ["#f59e0b", "#38bdf8", "#34d399", "#ef4444", "#ffffff"],
        takeaway: "DNS translates memorable names into IP addresses.",
        flaggedClaims: [
          {
            id: "c1",
            sceneId: "scene-1",
            claim: "DNS lookups typically take under 50ms when cached.",
            reason: "Actual latency depends on resolver proximity and TTL.",
            confidence: "approximate",
          },
        ],
        scenes: [
          {
            id: "scene-1",
            title: "The Hook",
            oneIdea: "Computers speak numbers, humans speak names.",
            narration: "Type remispace.com and your browser needs a real IP address in milliseconds.",
            durationMs: 4500,
            elements: [
              {
                id: "human",
                kind: "stick_figure",
                x: 8,
                y: 20,
                w: 22,
                h: 55,
                pose: "pointing",
                label: "remispace.com",
                colorSlot: "chalk",
              },
              {
                id: "resolver",
                kind: "robot",
                x: 42,
                y: 20,
                w: 24,
                h: 55,
                mood: "friendly",
                label: "DNS Resolver",
                colorSlot: "accent1",
              },
              {
                id: "conn",
                kind: "arrow",
                x: 30,
                y: 45,
                w: 12,
                h: 10,
                fromX: 30,
                fromY: 48,
                toX: 42,
                toY: 48,
                fromElementId: "human",
                toElementId: "resolver",
                label: "lookup",
                curved: true,
              },
            ],
          },
        ],
      }),
      "```",
    ].join("\n");

    const parsed = parseAndRepairWhiteboardJson(dirtyLlmJson, {
      ...sampleInput,
      variationNonce: "run1234",
    });

    expect(parsed.palette.length).toBeLessThanOrEqual(3);
    expect(parsed.flaggedClaims.length).toBe(1);
    expect(parsed.flaggedClaims[0]?.sceneId).toBe(parsed.scenes[0]?.id);
    for (const scene of parsed.scenes) {
      expect(validateSceneLayout(resolveSceneLayout(scene.elements))).toEqual([]);
    }
  });

  test("retries LLM automatically with validation feedback on invalid output", async () => {
    const promptsSeen: string[] = [];
    let calls = 0;

    const result = await generateWhiteboardStoryboard(sampleInput, async (prompt) => {
      promptsSeen.push(prompt);
      calls++;
      if (calls === 1) {
        return "not json at all sorry!";
      }
      return JSON.stringify({
        title: "Recovered DNS Storyboard",
        palette: ["#f59e0b", "#38bdf8"],
        takeaway: "Every website name maps to a numeric address.",
        flaggedClaims: [],
        scenes: [
          {
            id: "scene-1",
            title: "Hook",
            oneIdea: "Names turn into numbers.",
            narration: "How does your browser find the exact server behind a domain name?",
            durationMs: 4000,
            elements: [
              {
                id: "h1",
                kind: "big_text",
                x: 10,
                y: 25,
                w: 80,
                h: 40,
                text: "Names -> IP Numbers",
                colorSlot: "accent1",
              },
            ],
          },
        ],
      });
    });

    expect(calls).toBe(2);
    expect(promptsSeen[1]).toContain("PREVIOUS ATTEMPT FAILED VALIDATION");
    expect(result.title).toBe("Recovered DNS Storyboard");
  });

  test("creates fresh distinct IDs on repeated generations (never recycles old visuals)", async () => {
    const makePayload = (title: string) =>
      JSON.stringify({
        title,
        palette: ["#f59e0b", "#38bdf8", "#34d399"],
        takeaway: "Takeaway",
        flaggedClaims: [],
        scenes: [
          {
            id: "scene-1",
            title: "Intro",
            oneIdea: "Idea",
            narration: "Fresh explanation generated dynamically for this specific run.",
            durationMs: 4000,
            elements: [
              { id: "el-1", kind: "big_text", x: 10, y: 20, w: 80, h: 40, text: title },
            ],
          },
        ],
      });

    const first = await generateWhiteboardStoryboard(sampleInput, async () =>
      makePayload("Run Alpha"),
    );
    const second = await generateWhiteboardStoryboard(sampleInput, async () =>
      makePayload("Run Beta"),
    );

    expect(first.id).not.toBe(second.id);
    expect(first.scenes[0]?.id).not.toBe(second.scenes[0]?.id);
  });

  test("regenerateWhiteboardScene swaps only the targeted scene cleanly", async () => {
    const initial = await generateWhiteboardStoryboard(
      { ...sampleInput, variationNonce: "base" },
      async () =>
        JSON.stringify({
          title: "Initial",
          palette: ["#f59e0b", "#38bdf8"],
          takeaway: "Takeaway",
          flaggedClaims: [
            { id: "c1", sceneId: "scene-1", claim: "Old claim", reason: "Check", confidence: "verify" },
          ],
          scenes: [
            {
              id: "scene-1",
              title: "Original Scene 1",
              oneIdea: "Old idea",
              narration: "Original scene one narration text here.",
              durationMs: 4000,
              elements: [
                { id: "e1", kind: "box", x: 10, y: 15, w: 40, h: 40, title: "Old" },
              ],
            },
            {
              id: "scene-2",
              title: "Scene 2 Stays",
              oneIdea: "Keep me",
              narration: "Scene two narration remains untouched.",
              durationMs: 4000,
              elements: [
                { id: "e2", kind: "checkmark", x: 30, y: 25, w: 30, h: 40, label: "Kept" },
              ],
            },
          ],
        }),
    );

    const targetId = initial.scenes[0]!.id;
    const updated = await regenerateWhiteboardScene(
      { storyboard: initial, sceneId: targetId, instruction: "Use a robot diagram" },
      async () =>
        JSON.stringify({
          scene: {
            id: targetId,
            title: "Fresh Robot Scene 1",
            oneIdea: "Robot answers query",
            narration: "Now a friendly robot looks up the domain in fresh style.",
            durationMs: 4500,
            elements: [
              { id: "r1", kind: "robot", x: 25, y: 20, w: 35, h: 55, label: "Lookup Bot" },
            ],
          },
          flaggedClaims: [
            { id: "c2", sceneId: targetId, claim: "Root servers number 13 logical clusters.", reason: "Clarify logical vs physical instances.", confidence: "verify" },
          ],
        }),
    );

    expect(updated.scenes[0]?.title).toBe("Fresh Robot Scene 1");
    expect(updated.scenes[1]?.title).toBe("Scene 2 Stays");
    expect(updated.flaggedClaims.length).toBe(1);
    expect(updated.flaggedClaims[0]?.id).toBe("c2");
    expect(updated.totalDurationMs).toBe(8500);
  });
});

describe("Phase 3: Per-scene TTS synthesis, word sync & cache", () => {
  test("hashSceneTtsKey normalizes whitespace consistently and differs across voices", () => {
    const a = hashSceneTtsKey("en-US-AndrewNeural", "Hello   world!");
    const b = hashSceneTtsKey("en-US-AndrewNeural", "Hello world!");
    const c = hashSceneTtsKey("en-US-AriaNeural", "Hello world!");
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });

  test("alignSceneTimingWithWords snaps cuePhrase enterMs to real word timestamp", () => {
    const scene = SAMPLE_WHITEBOARD_STORYBOARD.scenes[0]!;
    const withCue = {
      ...scene,
      elements: scene.elements.map((el, i) =>
        i === 1 ? { ...el, cuePhrase: "specific question", enterMs: 99999 } : el,
      ),
    };

    const aligned = alignSceneTimingWithWords(withCue, 4200, [
      { text: "Ever", startMs: 80, endMs: 320 },
      { text: "ask", startMs: 320, endMs: 560 },
      { text: "specific", startMs: 1450, endMs: 1850 },
      { text: "question", startMs: 1850, endMs: 2200 },
    ]);

    expect(aligned.durationMs).toBe(4580);
    expect(aligned.elements[1]?.enterMs).toBe(1450);
  });

  test(
    "synthesizes real TTS audio with word timestamps and hits cache on second call",
    async () => {
      const mini = {
        ...SAMPLE_WHITEBOARD_STORYBOARD,
        scenes: [SAMPLE_WHITEBOARD_STORYBOARD.scenes[0]!],
      };

      const first = await synthesizeAndSyncStoryboardTts(mini, {
        includeDataUrlAudio: true,
      });
      expect(first.storyboard.scenes[0]?.wordTimings?.length).toBeGreaterThan(4);
      expect(first.storyboard.scenes[0]?.durationMs).toBeGreaterThan(2000);
      expect(first.storyboard.audioUrl?.startsWith("data:audio/mpeg;base64,")).toBe(true);

      const second = await synthesizeAndSyncStoryboardTts(mini, {
        includeDataUrlAudio: false,
      });
      expect(second.cacheHits).toBe(1);
      expect(second.synthesizedCount).toBe(0);
    },
    60000,
  );
});

describe("Phase 4: Render hash & production pipeline checks", () => {
  test("computeStoryboardRenderHash stays stable on identical storyboards and invalidates on scene edits", () => {
    const hashA = computeStoryboardRenderHash(SAMPLE_WHITEBOARD_STORYBOARD);
    const hashB = computeStoryboardRenderHash({ ...SAMPLE_WHITEBOARD_STORYBOARD });
    expect(hashA).toBe(hashB);

    const edited = {
      ...SAMPLE_WHITEBOARD_STORYBOARD,
      scenes: SAMPLE_WHITEBOARD_STORYBOARD.scenes.map((s, idx) =>
        idx === 0 ? { ...s, narration: "Edited narration invalidates cached render." } : s,
      ),
    };
    const hashEdited = computeStoryboardRenderHash(edited);
    expect(hashEdited).not.toBe(hashA);
  });

  test("pure-TS MP3 duration & proportional word timings work without external binaries", async () => {
    const res = await fetch(
      "https://translate.google.com/translate_tts?ie=UTF-8&q=Hello%20Remispace&tl=en&client=tw-ob",
      { headers: { "User-Agent": "Mozilla/5.0" } },
    );
    const buf = Buffer.from(await res.arrayBuffer());
    const ms = measureMp3DurationMs(buf);
    expect(ms).toBeGreaterThan(400);

    const words = buildProportionalWordTimings("Hello Remispace", ms);
    expect(words.length).toBe(2);
    expect(words[0]?.startMs).toBeLessThan(words[1]!.startMs);
    expect(words[1]?.endMs).toBeLessThanOrEqual(ms);
  });
});
