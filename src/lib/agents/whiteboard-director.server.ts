import { generateText } from "ai";
import { z } from "zod";
import {
  createAiGatewayProvider,
  getAiApiKey,
  getAiModelName,
  getAiProviderOptions,
  withAiRateLimitRetry,
} from "../ai-gateway.server";
import { resolveSceneLayout } from "../whiteboard-layout";
import {
  DEFAULT_WHITEBOARD_PALETTE,
  WB_ELEMENT_KINDS,
  WhiteboardSceneSchema,
  WhiteboardStoryboardSchema,
  recomputeStoryboardTiming,
  type FlaggedClaim,
  type WhiteboardElement,
  type WhiteboardScene,
  type WhiteboardStoryboard,
  type WhiteboardTone,
} from "../whiteboard-schema";

export interface WhiteboardGenerateInput {
  topic: string;
  durationSec: number;
  tone: WhiteboardTone;
  language: string;
  voice: string;
  focusNotes?: string;
  /** Optional unique nonce per run to guarantee fresh layout & visual composition. */
  variationNonce?: string;
}

export type WhiteboardLlmRunner = (prompt: string, system: string) => Promise<string>;

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

const CURATED_DARK_PALETTES: Array<[string, string, string]> = [
  ["#f59e0b", "#38bdf8", "#34d399"], // amber / sky / emerald
  ["#fb7185", "#a78bfa", "#22d3ee"], // rose / violet / cyan
  ["#facc15", "#4ade80", "#60a5fa"], // lemon / green / blue
  ["#fb923c", "#2dd4bf", "#e879f9"], // tangerine / teal / orchid
];

function extractJsonObject(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced?.[1] ? fenced[1].trim() : trimmed;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) {
    throw new Error("Model output did not contain a JSON object.");
  }
  return candidate.slice(start, end + 1);
}

function clamp(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  if (n < min) return min;
  if (n > max) return max;
  return n;
}

function isVividAccentHex(hex: string): boolean {
  const clean = hex.replace("#", "");
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const brightness = (r + g + b) / 3;
  // Require enough color saturation and brightness for dark #09090b chalkboard
  return brightness >= 85 && max - min >= 36;
}

function normalizePalette(rawPalette: unknown, seedStr: string): string[] {
  const valid: string[] = [];
  if (Array.isArray(rawPalette)) {
    for (const item of rawPalette) {
      if (typeof item === "string" && HEX_COLOR_RE.test(item.trim())) {
        const hex = item.trim().toLowerCase();
        if (isVividAccentHex(hex) && !valid.includes(hex)) {
          valid.push(hex);
        }
      }
      if (valid.length >= 3) break;
    }
  }
  if (valid.length > 0) return valid;

  let hash = 0;
  for (let i = 0; i < seedStr.length; i++) {
    hash = (hash * 31 + seedStr.charCodeAt(i)) >>> 0;
  }
  return [...(CURATED_DARK_PALETTES[hash % CURATED_DARK_PALETTES.length] ?? DEFAULT_WHITEBOARD_PALETTE)];
}

function sanitizeElement(
  rawEl: Record<string, unknown>,
  sceneId: string,
  index: number,
  nonce: string,
): Record<string, unknown> {
  const rawKind = typeof rawEl["kind"] === "string" ? rawEl["kind"].trim() : "box";
  const kind = (WB_ELEMENT_KINDS as readonly string[]).includes(rawKind)
    ? rawKind
    : "box";

  const id =
    typeof rawEl["id"] === "string" && rawEl["id"].trim().length > 0
      ? rawEl["id"].trim().slice(0, 60)
      : `${sceneId}-el-${index + 1}-${nonce.slice(0, 4)}`;

  const x = clamp(Number(rawEl["x"] ?? 8 + index * 24), 0, 90);
  const y = clamp(Number(rawEl["y"] ?? 14), 0, 90);
  const w = clamp(Number(rawEl["w"] ?? 28), 8, 98);
  const h = clamp(Number(rawEl["h"] ?? 34), 8, 96);

  const colorSlot =
    rawEl["colorSlot"] === "chalk" ||
    rawEl["colorSlot"] === "accent1" ||
    rawEl["colorSlot"] === "accent2" ||
    rawEl["colorSlot"] === "accent3"
      ? rawEl["colorSlot"]
      : index === 0
        ? "accent1"
        : "chalk";

  const animation =
    rawEl["animation"] === "draw" ||
    rawEl["animation"] === "pop" ||
    rawEl["animation"] === "fade" ||
    rawEl["animation"] === "pulse"
      ? rawEl["animation"]
      : "draw";

  const enterMs = Math.max(0, Math.round(Number(rawEl["enterMs"] ?? index * 550)));
  const drawDurationMs = clamp(
    Math.round(Number(rawEl["drawDurationMs"] ?? 700)),
    250,
    2500,
  );

  const base: Record<string, unknown> = {
    id,
    kind,
    x,
    y,
    w,
    h,
    colorSlot,
    animation,
    enterMs,
    drawDurationMs,
  };

  if (typeof rawEl["cuePhrase"] === "string" && rawEl["cuePhrase"].trim()) {
    base["cuePhrase"] = rawEl["cuePhrase"].trim().slice(0, 80);
  }

  switch (kind) {
    case "stick_figure":
      return {
        ...base,
        pose:
          rawEl["pose"] === "pointing" ||
          rawEl["pose"] === "thinking" ||
          rawEl["pose"] === "celebrating"
            ? rawEl["pose"]
            : "standing",
        ...(typeof rawEl["label"] === "string" && rawEl["label"].trim()
          ? { label: rawEl["label"].trim().slice(0, 60) }
          : {}),
      };
    case "robot":
      return {
        ...base,
        mood:
          rawEl["mood"] === "thinking" || rawEl["mood"] === "alert"
            ? rawEl["mood"]
            : "friendly",
        ...(typeof rawEl["label"] === "string" && rawEl["label"].trim()
          ? { label: rawEl["label"].trim().slice(0, 60) }
          : {}),
      };
    case "box":
      return {
        ...base,
        title:
          typeof rawEl["title"] === "string" && rawEl["title"].trim()
            ? rawEl["title"].trim().slice(0, 80)
            : "Key Concept",
        ...(typeof rawEl["body"] === "string" && rawEl["body"].trim()
          ? { body: rawEl["body"].trim().slice(0, 220) }
          : {}),
        fillStyle:
          rawEl["fillStyle"] === "solid" || rawEl["fillStyle"] === "none"
            ? rawEl["fillStyle"]
            : "hachure",
      };
    case "arrow":
      return {
        ...base,
        fromX: clamp(Number(rawEl["fromX"] ?? x), 0, 100),
        fromY: clamp(Number(rawEl["fromY"] ?? y + h / 2), 0, 100),
        toX: clamp(Number(rawEl["toX"] ?? Math.min(98, x + w)), 0, 100),
        toY: clamp(Number(rawEl["toY"] ?? y + h / 2), 0, 100),
        ...(typeof rawEl["fromElementId"] === "string" && rawEl["fromElementId"].trim()
          ? { fromElementId: rawEl["fromElementId"].trim().slice(0, 64) }
          : {}),
        ...(typeof rawEl["toElementId"] === "string" && rawEl["toElementId"].trim()
          ? { toElementId: rawEl["toElementId"].trim().slice(0, 64) }
          : {}),
        ...(typeof rawEl["label"] === "string" && rawEl["label"].trim()
          ? { label: rawEl["label"].trim().slice(0, 48) }
          : {}),
        curved: typeof rawEl["curved"] === "boolean" ? rawEl["curved"] : true,
      };
    case "code_card":
      return {
        ...base,
        title:
          typeof rawEl["title"] === "string" && rawEl["title"].trim()
            ? rawEl["title"].trim().slice(0, 60)
            : "example.ts",
        language:
          typeof rawEl["language"] === "string" && rawEl["language"].trim()
            ? rawEl["language"].trim().slice(0, 24)
            : "ts",
        code:
          typeof rawEl["code"] === "string" && rawEl["code"].trim()
            ? rawEl["code"].trim().slice(0, 420)
            : "// step 1",
      };
    case "flow_diagram": {
      const rawNodes = Array.isArray(rawEl["nodes"]) ? rawEl["nodes"] : [];
      const nodes = rawNodes
        .slice(0, 5)
        .map((n, ni) => {
          const obj = (typeof n === "object" && n !== null ? n : {}) as Record<
            string,
            unknown
          >;
          return {
            id:
              typeof obj["id"] === "string" && obj["id"].trim()
                ? obj["id"].trim().slice(0, 32)
                : `node-${ni + 1}`,
            label:
              typeof obj["label"] === "string" && obj["label"].trim()
                ? obj["label"].trim().slice(0, 40)
                : `Step ${ni + 1}`,
          };
        });
      while (nodes.length < 2) {
        nodes.push({ id: `node-${nodes.length + 1}`, label: `Step ${nodes.length + 1}` });
      }
      return {
        ...base,
        direction: rawEl["direction"] === "vertical" ? "vertical" : "horizontal",
        nodes,
      };
    }
    case "bullet_list": {
      const rawItems = Array.isArray(rawEl["items"]) ? rawEl["items"] : [];
      const items = rawItems
        .filter((it): it is string => typeof it === "string" && it.trim().length > 0)
        .slice(0, 5)
        .map((it) => it.trim().slice(0, 90));
      while (items.length < 2) {
        items.push(`Key point ${items.length + 1}`);
      }
      return {
        ...base,
        ...(typeof rawEl["title"] === "string" && rawEl["title"].trim()
          ? { title: rawEl["title"].trim().slice(0, 60) }
          : {}),
        items,
      };
    }
    case "cross":
    case "checkmark":
      return {
        ...base,
        ...(typeof rawEl["label"] === "string" && rawEl["label"].trim()
          ? { label: rawEl["label"].trim().slice(0, 60) }
          : {}),
      };
    case "big_text":
      return {
        ...base,
        text:
          typeof rawEl["text"] === "string" && rawEl["text"].trim()
            ? rawEl["text"].trim().slice(0, 90)
            : "Core Idea",
        ...(typeof rawEl["subtext"] === "string" && rawEl["subtext"].trim()
          ? { subtext: rawEl["subtext"].trim().slice(0, 140) }
          : {}),
        underline: typeof rawEl["underline"] === "boolean" ? rawEl["underline"] : true,
      };
    default:
      return base;
  }
}

export function parseAndRepairWhiteboardJson(
  rawText: string,
  input: WhiteboardGenerateInput,
  storyboardId?: string,
): WhiteboardStoryboard {
  const jsonText = extractJsonObject(rawText);
  const parsedRaw = JSON.parse(jsonText) as Record<string, unknown>;

  const nonce = input.variationNonce || crypto.randomUUID().slice(0, 8);
  const id = storyboardId || `wb-${crypto.randomUUID().slice(0, 12)}`;

  const rawScenes = Array.isArray(parsedRaw["scenes"]) ? parsedRaw["scenes"] : [];
  if (rawScenes.length === 0) {
    throw new Error("Storyboard JSON must contain at least 1 scene.");
  }

  const targetSceneCount = clamp(rawScenes.length, 1, 10);
  const defaultSceneDurationMs = clamp(
    Math.round((input.durationSec * 1000) / targetSceneCount),
    2500,
    25000,
  );

  const repairedScenes = rawScenes.slice(0, 10).map((rawSceneObj, sIdx) => {
    const s = (
      typeof rawSceneObj === "object" && rawSceneObj !== null ? rawSceneObj : {}
    ) as Record<string, unknown>;

    const sceneId =
      typeof s["id"] === "string" && s["id"].trim()
        ? `${s["id"].trim().slice(0, 48)}-${nonce.slice(0, 4)}`
        : `scene-${sIdx + 1}-${nonce.slice(0, 4)}`;

    const rawElements = Array.isArray(s["elements"]) ? s["elements"] : [];
    if (rawElements.length === 0) {
      throw new Error(`Scene ${sIdx + 1} has no elements.`);
    }

    const elements = rawElements
      .slice(0, 8)
      .map((el, eIdx) =>
        sanitizeElement(
          (typeof el === "object" && el !== null ? el : {}) as Record<
            string,
            unknown
          >,
          sceneId,
          eIdx,
          nonce,
        ),
      );

    // Ensure arrow element references match actual sanitized element IDs if needed.
    const rawIdMap = new Map<string, string>();
    rawElements.slice(0, 8).forEach((el, eIdx) => {
      const obj = (typeof el === "object" && el !== null ? el : {}) as Record<string, unknown>;
      const sanitized = elements[eIdx];
      if (typeof obj["id"] === "string" && sanitized && typeof sanitized["id"] === "string") {
        rawIdMap.set(obj["id"].trim(), sanitized["id"]);
      }
    });

    for (const el of elements) {
      if (el["kind"] === "arrow") {
        if (typeof el["fromElementId"] === "string") {
          el["fromElementId"] =
            rawIdMap.get(el["fromElementId"]) ?? el["fromElementId"];
        }
        if (typeof el["toElementId"] === "string") {
          el["toElementId"] =
            rawIdMap.get(el["toElementId"]) ?? el["toElementId"];
        }
      }
    }

    return {
      id: sceneId,
      title:
        typeof s["title"] === "string" && s["title"].trim()
          ? s["title"].trim().slice(0, 80)
          : `Scene ${sIdx + 1}`,
      oneIdea:
        typeof s["oneIdea"] === "string" && s["oneIdea"].trim()
          ? s["oneIdea"].trim().slice(0, 140)
          : "Understand this step clearly.",
      narration:
        typeof s["narration"] === "string" && s["narration"].trim().length >= 5
          ? s["narration"].trim().slice(0, 800)
          : `Let us look closely at scene ${sIdx + 1} for ${input.topic}.`,
      startMs: 0,
      durationMs: clamp(
        Math.round(Number(s["durationMs"] ?? defaultSceneDurationMs)),
        2000,
        35000,
      ),
      elements,
    };
  });

  const sceneIdSet = new Set(repairedScenes.map((s) => s.id));
  const rawClaims = Array.isArray(parsedRaw["flaggedClaims"])
    ? parsedRaw["flaggedClaims"]
    : [];

  const flaggedClaims: FlaggedClaim[] = rawClaims
    .map((c, idx) => {
      const obj = (typeof c === "object" && c !== null ? c : {}) as Record<
        string,
        unknown
      >;
      const claim = typeof obj["claim"] === "string" ? obj["claim"].trim() : "";
      if (!claim) return null;
      const requestedScene =
        typeof obj["sceneId"] === "string" ? obj["sceneId"].trim() : "";
      const matchedScene =
        repairedScenes.find((s) => s.id.startsWith(requestedScene))?.id ??
        (sceneIdSet.has(requestedScene) ? requestedScene : repairedScenes[0]?.id ?? "scene-1");

      return {
        id:
          typeof obj["id"] === "string" && obj["id"].trim()
            ? obj["id"].trim()
            : `claim-${idx + 1}`,
        sceneId: matchedScene,
        claim: claim.slice(0, 260),
        reason:
          typeof obj["reason"] === "string" && obj["reason"].trim()
            ? obj["reason"].trim().slice(0, 200)
            : "Verify quantitative or empirical statement before publishing.",
        confidence:
          obj["confidence"] === "approximate" || obj["confidence"] === "opinion"
            ? obj["confidence"]
            : "verify",
      } satisfies FlaggedClaim;
    })
    .filter((c): c is FlaggedClaim => c !== null);

  const normalizedObj = {
    id,
    topic: input.topic.slice(0, 200),
    title:
      typeof parsedRaw["title"] === "string" && parsedRaw["title"].trim()
        ? parsedRaw["title"].trim().slice(0, 120)
        : input.topic.slice(0, 120),
    tone: input.tone,
    language: input.language,
    voice: input.voice,
    palette: normalizePalette(parsedRaw["palette"], `${input.topic}-${nonce}`),
    takeaway:
      typeof parsedRaw["takeaway"] === "string" && parsedRaw["takeaway"].trim()
        ? parsedRaw["takeaway"].trim().slice(0, 200)
        : "Summarize and apply this core idea step by step.",
    flaggedClaims,
    scenes: repairedScenes,
    totalDurationMs: 1200,
    captions: [],
  };

  const validated = WhiteboardStoryboardSchema.parse(normalizedObj);

  // Pre-verify scene layouts solve deterministically inside landscape stage
  for (const scene of validated.scenes) {
    resolveSceneLayout(scene.elements);
  }

  return recomputeStoryboardTiming(validated);
}

async function fetchTavilyFacts(topic: string): Promise<string> {
  const apiKey = process.env["TAVILY_API_KEY"];
  if (!apiKey) return "";

  try {
    const res = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        api_key: apiKey,
        query: `${topic} key mechanics facts examples`,
        search_depth: "basic",
        max_results: 4,
      }),
      signal: AbortSignal.timeout(7000),
    });
    if (!res.ok) return "";
    const data = (await res.json()) as {
      results?: Array<{ title?: string; content?: string; url?: string }>;
    };
    const snippets = (data.results ?? [])
      .slice(0, 3)
      .map((r, i) => `[${i + 1}] ${r.title ?? "Source"}: ${(r.content ?? "").slice(0, 260)}`)
      .filter(Boolean);
    return snippets.join("\n");
  } catch {
    return "";
  }
}

function buildDirectorSystemPrompt(): string {
  return `You are an expert educational whiteboard video director.
You output STRICT VALID JSON ONLY matching the requested storyboard schema.
You NEVER write React, SVG, HTML, CSS, or rendering code — you ONLY describe educational scenes declaratively.

STRICT DESIGN & WRITING RULES:
1. Horizontal Landscape 16:9 Whiteboard (black background, chalk + max 3 accent colors in "palette").
2. Opening Hook: Scene 1 MUST start with a crisp hook within the first 3 seconds (surprising question, myth vs truth, or vivid analogy).
3. One Idea Per Scene: Each scene teaches ONE clear idea in simple, everyday spoken words. End the final scene with a clear memorable takeaway.
4. Original Content Only: Write completely original explanations and visuals. Never copy or imitate any named creator or channel style.
5. Allowed element "kind" values ONLY:
   - "stick_figure": { pose: "standing"|"pointing"|"thinking"|"celebrating", label? }
   - "robot": { mood: "friendly"|"thinking"|"alert", label? }
   - "box": { title, body?, fillStyle: "hachure"|"solid"|"none" }
   - "arrow": { fromX, fromY, toX, toY, fromElementId?, toElementId?, label?, curved }
   - "code_card": { title, language, code } (use ONLY when teaching coding concepts)
   - "flow_diagram": { direction: "horizontal"|"vertical", nodes: [{ id, label }] (2..5 nodes) }
   - "bullet_list": { title?, items: string[] (2..5 short bullets) }
   - "cross": { label? } (for misconceptions/don'ts)
   - "checkmark": { label? } (for verified truths/dos)
   - "big_text": { text, subtext?, underline }
6. Layout coordinates (x, y, w, h are 0..100 percentages of the safe landscape chalkboard area):
   - Place 2 to 5 varied visual elements per scene spaced out clearly so nothing crowds together.
   - Connect related elements cleanly using "arrow" with fromElementId & toElementId matching those element IDs.
   - Vary component kinds across scenes (do NOT use only bullet lists or boxes).
   - Use "colorSlot" ONLY from: "chalk", "accent1", "accent2", "accent3".
7. Fact Checking: Extract any specific statistics, historical dates, empirical claims, or generalizations into "flaggedClaims" so the user can review them before rendering MP4.`;
}

function buildDirectorUserPrompt(
  input: WhiteboardGenerateInput,
  factsContext: string,
  validationFeedback?: string,
): string {
  const recommendedScenes = clamp(Math.round(input.durationSec / 7), 3, 7);
  const nonce = input.variationNonce || crypto.randomUUID().slice(0, 8);

  return `Create a completely fresh, original ${recommendedScenes}-scene whiteboard storyboard (~${input.durationSec}s total).
Variation Seed: ${nonce} (devise fresh metaphors, visual compositions, and fresh element arrangements).

TOPIC: ${input.topic}
TONE: ${input.tone}
LANGUAGE: ${input.language} (Write title, narration, oneIdea, takeaway, and all element labels/text in ${input.language}!)
${input.focusNotes ? `EXTRA FOCUS NOTES: ${input.focusNotes}\n` : ""}
${factsContext ? `GROUNDED CONTEXT SNIPPETS:\n${factsContext}\n` : ""}
${validationFeedback ? `\nPREVIOUS ATTEMPT FAILED VALIDATION — FIX THESE ERRORS:\n${validationFeedback}\n` : ""}

Return ONLY a single JSON object with keys:
{
  "title": string,
  "palette": ["#hex1", "#hex2", "#hex3"],
  "takeaway": string,
  "flaggedClaims": [{ "id": string, "sceneId": string, "claim": string, "reason": string, "confidence": "verify"|"approximate"|"opinion" }],
  "scenes": [
    {
      "id": "scene-1",
      "title": string,
      "oneIdea": string,
      "narration": string,
      "durationMs": number,
      "elements": [ ... ]
    }
  ]
}`;
}

export async function generateWhiteboardStoryboard(
  input: WhiteboardGenerateInput,
  customRunner?: WhiteboardLlmRunner,
): Promise<WhiteboardStoryboard> {
  const nonce = input.variationNonce || crypto.randomUUID().slice(0, 8);
  const enrichedInput: WhiteboardGenerateInput = { ...input, variationNonce: nonce };
  const factsContext = customRunner ? "" : await fetchTavilyFacts(input.topic);
  const systemPrompt = buildDirectorSystemPrompt();

  let lastError: unknown;
  let feedback: string | undefined;

  for (let attempt = 1; attempt <= 3; attempt++) {
    const userPrompt = buildDirectorUserPrompt(enrichedInput, factsContext, feedback);

    let rawText: string;
    if (customRunner) {
      rawText = await customRunner(userPrompt, systemPrompt);
    } else {
      const apiKey = getAiApiKey();
      const provider = createAiGatewayProvider(apiKey);
      const modelName = getAiModelName();
      const providerOptions = getAiProviderOptions(modelName, "standard");

      const result = await withAiRateLimitRetry(
        () =>
          generateText({
            model: provider(modelName),
            system: systemPrompt,
            prompt: userPrompt,
            temperature: 0.72,
            ...(providerOptions ? { providerOptions } : {}),
          }),
        { label: `WhiteboardStoryboard(attempt ${attempt})` },
      );
      rawText = result.text;
    }

    try {
      return parseAndRepairWhiteboardJson(rawText, enrichedInput);
    } catch (err) {
      lastError = err;
      if (err instanceof z.ZodError) {
        feedback = err.issues
          .map((iss) => `${iss.path.join(".")}: ${iss.message}`)
          .join("; ");
      } else {
        feedback = err instanceof Error ? err.message : String(err);
      }
    }
  }

  throw new Error(
    `Failed to generate a valid whiteboard storyboard after 3 attempts: ${
      lastError instanceof Error ? lastError.message : String(lastError)
    }`,
  );
}

const SingleSceneOutputSchema = z.object({
  scene: WhiteboardSceneSchema,
  flaggedClaims: z
    .array(
      z.object({
        id: z.string(),
        sceneId: z.string(),
        claim: z.string(),
        reason: z.string(),
        confidence: z.enum(["verify", "approximate", "opinion"]).default("verify"),
      }),
    )
    .default([]),
});

export async function regenerateWhiteboardScene(
  params: {
    storyboard: WhiteboardStoryboard;
    sceneId: string;
    instruction?: string;
  },
  customRunner?: WhiteboardLlmRunner,
): Promise<WhiteboardStoryboard> {
  const { storyboard, sceneId, instruction } = params;
  const targetIndex = storyboard.scenes.findIndex((s) => s.id === sceneId);
  if (targetIndex === -1) {
    throw new Error(`Scene "${sceneId}" not found in storyboard.`);
  }
  const targetScene = storyboard.scenes[targetIndex]!;
  const nonce = crypto.randomUUID().slice(0, 6);
  const systemPrompt = buildDirectorSystemPrompt();
  const prompt = `Regenerate ONE fresh scene to replace Scene ${targetIndex + 1} in an existing storyboard.
TOPIC: ${storyboard.topic}
LANGUAGE: ${storyboard.language}
TONE: ${storyboard.tone}
PALETTE: ${storyboard.palette.join(", ")} (only use "chalk", "accent1", "accent2", "accent3" colorSlots)
PREVIOUS SCENE TITLE: ${targetScene.title}
PREVIOUS ONE IDEA: ${targetScene.oneIdea}
${instruction ? `USER CHANGE REQUEST: ${instruction}\n` : ""}
Create completely NEW visual elements and narration (variation seed: ${nonce}).
Return ONLY JSON:
{
  "scene": { "id": "${sceneId}", "title": string, "oneIdea": string, "narration": string, "durationMs": number, "elements": [...] },
  "flaggedClaims": [{ "id": string, "sceneId": "${sceneId}", "claim": string, "reason": string, "confidence": "verify"|"approximate"|"opinion" }]
}`;

  let lastError: unknown;
  for (let attempt = 1; attempt <= 2; attempt++) {
    let rawText: string;
    if (customRunner) {
      rawText = await customRunner(prompt, systemPrompt);
    } else {
      const apiKey = getAiApiKey();
      const provider = createAiGatewayProvider(apiKey);
      const modelName = getAiModelName();
      const providerOptions = getAiProviderOptions(modelName, "standard");
      const res = await withAiRateLimitRetry(
        () =>
          generateText({
            model: provider(modelName),
            system: systemPrompt,
            prompt,
            temperature: 0.78,
            ...(providerOptions ? { providerOptions } : {}),
          }),
        { label: `WhiteboardSceneRegen(${sceneId})` },
      );
      rawText = res.text;
    }

    try {
      const parsed = JSON.parse(extractJsonObject(rawText)) as Record<string, unknown>;
      const rawScene = (
        typeof parsed["scene"] === "object" && parsed["scene"] !== null
          ? parsed["scene"]
          : parsed
      ) as Record<string, unknown>;

      const rawEls = Array.isArray(rawScene["elements"]) ? rawScene["elements"] : [];
      const sanitizedEls = rawEls
        .slice(0, 8)
        .map((el, idx) =>
          sanitizeElement(
            (typeof el === "object" && el !== null ? el : {}) as Record<
              string,
              unknown
            >,
            sceneId,
            idx,
            nonce,
          ),
        ) as unknown as WhiteboardElement[];

      const repairedScene: WhiteboardScene = WhiteboardSceneSchema.parse({
        id: sceneId,
        title:
          typeof rawScene["title"] === "string" && rawScene["title"].trim()
            ? rawScene["title"].trim().slice(0, 80)
            : targetScene.title,
        oneIdea:
          typeof rawScene["oneIdea"] === "string" && rawScene["oneIdea"].trim()
            ? rawScene["oneIdea"].trim().slice(0, 140)
            : targetScene.oneIdea,
        narration:
          typeof rawScene["narration"] === "string" && rawScene["narration"].trim()
            ? rawScene["narration"].trim().slice(0, 800)
            : targetScene.narration,
        startMs: targetScene.startMs,
        durationMs: clamp(
          Math.round(Number(rawScene["durationMs"] ?? targetScene.durationMs)),
          2000,
          35000,
        ),
        elements: sanitizedEls,
      });

      const validatedSingle = SingleSceneOutputSchema.parse({
        scene: repairedScene,
        flaggedClaims: Array.isArray(parsed["flaggedClaims"])
          ? parsed["flaggedClaims"]
          : [],
      });

      const nextScenes = [...storyboard.scenes];
      nextScenes[targetIndex] = validatedSingle.scene;

      const keptClaims = storyboard.flaggedClaims.filter(
        (c) => c.sceneId !== sceneId,
      );
      const nextClaims = [
        ...keptClaims,
        ...validatedSingle.flaggedClaims.map((c) => ({ ...c, sceneId })),
      ];

      return recomputeStoryboardTiming({
        ...storyboard,
        scenes: nextScenes,
        flaggedClaims: nextClaims,
      });
    } catch (err) {
      lastError = err;
    }
  }

  throw new Error(
    `Failed to regenerate scene "${sceneId}": ${
      lastError instanceof Error ? lastError.message : String(lastError)
    }`,
  );
}
