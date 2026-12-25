import { z } from "zod";

export const VIDEO_WIDTH = 1920;
export const VIDEO_HEIGHT = 1080;
export const VIDEO_FPS = 30;

export const WordCaptionSchema = z.object({
  text: z.string(),
  startMs: z.number(),
  endMs: z.number(),
});

export const STUDIO_SCRIPT_JSON_CONTRACT = `
Return ONLY valid raw JSON matching this schema (NO code syntax scenes; customize every visual parameter for THIS exact topic; omit unused optional fields rather than writing null):
{
  "title": "Episode Title (4-8 words)",
  "subtitle": "One crisp takeaway sentence",
  "scenes": [
    {
      "id": "scene-1",
      "kind": "particle_clustering | curve_landscape | data_transformation | network_attention | cycle_feedback | split_contrast | anatomy_layers | timeline_evolution",
      "chapterTitle": "Opening Intuition",
      "headline": "Short Bold Headline",
      "subheadline": "1 crisp supporting line.",
      "transitionStyle": "slide | wipe | zoom",
      "accentHue": "gold | cyan | emerald | violet",
      "narration": "35-50 words of crisp conversational explanation without markdown.",
      "actionBeats": [
        { "cuePhrase": "exact words from narration", "action": "focus | pulse | accelerate | explode | compare_tip", "label": "Beat Label 1" },
        { "cuePhrase": "later exact words", "action": "pulse", "label": "Beat Label 2" }
      ]
    }
  ]
}
Include the exact fields matching each scene's chosen \`kind\`:
- particle_clustering: clusterNames (array of 2-4 names), axisX, axisY
- curve_landscape: curveShape ("valley" | "growth" | "bell" | "sigmoid" | "wave"), axisX, axisY, markerLabels (array of 2-3 labels)
- data_transformation: inputItems (array of 2-3 items), processorLabel (string), outputLayers (array of 2-3 items)
- network_attention: diagramNodes ([{ id, label, role }]), links ([{ from, to, weight: 1..3 }])
- cycle_feedback: diagramNodes ([{ id, label, role }] — 3 to 4 cycle steps)
- split_contrast: leftLabel, leftSubtitle, leftMode ("slow" | "chaotic"), rightLabel, rightSubtitle, rightMode ("fast" | "smooth")
- anatomy_layers: layers ([{ title, detail }] — 3 to 5 stacked layers)
- timeline_evolution: milestones ([{ label, metric, detail }] — 3 to 5 stages)
IMPORTANT: All 5-6 scenes MUST use varied \`kind\` and \`transitionStyle\` values tailored specifically to this lesson!`;

export const SceneKindSchema = z.enum([
  "particle_clustering",
  "curve_landscape",
  "data_transformation",
  "network_attention",
  "cycle_feedback",
  "split_contrast",
  "anatomy_layers",
  "timeline_evolution",
]);

export const TransitionStyleSchema = z.enum(["slide", "wipe", "zoom"]);

export const ActionBeatSchema = z.object({
  cuePhrase: z.string().min(1),
  action: z
    .enum(["focus", "pulse", "accelerate", "explode", "compare_tip"])
    .default("focus"),
  label: z.string().min(1),
  cueMs: z.number().optional(),
});

export const DiagramNodeSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  role: z.string().default(""),
});

export const NetworkLinkSchema = z.object({
  from: z.string().min(1),
  to: z.string().min(1),
  weight: z.number().min(1).max(3).default(2),
});

export const LayerItemSchema = z.object({
  title: z.string().min(1),
  detail: z.string().default(""),
});

export const MilestoneItemSchema = z.object({
  label: z.string().min(1),
  metric: z.string().default(""),
  detail: z.string().default(""),
});

export const StudioSceneSchema = z.object({
  id: z.string().min(1),
  kind: SceneKindSchema,
  chapterTitle: z.string().default("Concept"),
  headline: z.string().min(1),
  subheadline: z.string().default(""),
  narration: z.string().min(1),
  transitionStyle: TransitionStyleSchema.default("slide"),
  accentHue: z.enum(["gold", "cyan", "emerald", "violet"]).default("gold"),
  actionBeats: z.array(ActionBeatSchema).default([]),

  // particle_clustering
  clusterNames: z.array(z.string()).optional(),
  axisX: z.string().optional(),
  axisY: z.string().optional(),

  // curve_landscape
  curveShape: z.enum(["valley", "growth", "bell", "sigmoid", "wave"]).optional(),
  markerLabels: z.array(z.string()).optional(),

  // data_transformation
  inputItems: z.array(z.string()).optional(),
  processorLabel: z.string().optional(),
  outputLayers: z.array(z.string()).optional(),

  // network_attention & cycle_feedback
  diagramNodes: z.array(DiagramNodeSchema).optional(),
  links: z.array(NetworkLinkSchema).optional(),

  // split_contrast
  leftLabel: z.string().optional(),
  leftSubtitle: z.string().optional(),
  leftMode: z.enum(["slow", "chaotic"]).optional(),
  rightLabel: z.string().optional(),
  rightSubtitle: z.string().optional(),
  rightMode: z.enum(["fast", "smooth"]).optional(),

  // anatomy_layers
  layers: z.array(LayerItemSchema).optional(),

  // timeline_evolution
  milestones: z.array(MilestoneItemSchema).optional(),

  startMs: z.number().default(0),
  durationMs: z.number().default(8000),
});

export const StudioVideoPropsSchema = z.object({
  title: z.string().min(1),
  subtitle: z.string().min(1),
  topic: z.string().default("Remispace Lesson"),
  audioSrc: z.string().optional(),
  whooshSrc: z.string().optional(),
  showCaptions: z.boolean().optional(),
  totalDurationMs: z.number().default(30000),
  captions: z.array(WordCaptionSchema).default([]),
  scenes: z.array(StudioSceneSchema).min(3).max(8),
});

export type WordCaption = z.infer<typeof WordCaptionSchema>;
export type SceneKind = z.infer<typeof SceneKindSchema>;
export type TransitionStyle = z.infer<typeof TransitionStyleSchema>;
export type ActionBeat = z.infer<typeof ActionBeatSchema>;
export type StudioScene = z.infer<typeof StudioSceneSchema>;
export type StudioVideoProps = z.infer<typeof StudioVideoPropsSchema>;

/** Extract JSON payload from raw markdown or text response. */
export function extractReelJson(text: string): unknown {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced && fenced[1] ? fenced[1].trim() : trimmed;
  const firstBrace = candidate.indexOf("{");
  const lastBrace = candidate.lastIndexOf("}");
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
  }
  return JSON.parse(candidate);
}

/** Match each scene's cuePhrase against spoken word captions so animations fire on the exact spoken word. */
export function alignActionBeatsToCaptions(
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
      if (matchedMs === undefined) {
        const firstToken = cueTokens[0];
        const hitIdx = normWords.findIndex((w) => w === firstToken);
        if (hitIdx >= 0) {
          matchedMs = sceneCaptions[hitIdx]?.startMs;
        }
      }
    }

    const fallbackMs = Math.round(
      sceneStartMs + (sceneDurationMs * idx) / Math.max(1, beats.length),
    );
    return {
      ...beat,
      cueMs: matchedMs ?? fallbackMs,
    };
  });
}

/** Build synced timeline & word captions for browser live `<Player>` playback. */
export function buildBrowserTimedVideoProps(props: StudioVideoProps): StudioVideoProps {
  let cursorMs = 0;
  const allCaptions: WordCaption[] = [];
  const msPerWord = 390;

  const timedScenes = props.scenes.map((scene, idx) => {
    const words = scene.narration.trim().split(/\s+/).filter(Boolean);
    const spokenMs = Math.max(5500, words.length * msPerWord + 650);
    const pauseMs = idx < props.scenes.length - 1 ? 350 : 500;
    const durationMs = spokenMs + pauseMs;
    const startMs = cursorMs;

    const sceneCaptions: WordCaption[] = words.map((word, wIdx) => ({
      text: word,
      startMs: startMs + Math.round(wIdx * ((spokenMs - 400) / Math.max(1, words.length))),
      endMs: startMs + Math.round((wIdx + 1) * ((spokenMs - 400) / Math.max(1, words.length))),
    }));

    allCaptions.push(...sceneCaptions);
    const alignedBeats = alignActionBeatsToCaptions(
      scene.actionBeats ?? [],
      startMs,
      durationMs,
      sceneCaptions,
    );

    cursorMs += durationMs;

    return {
      ...scene,
      actionBeats: alignedBeats,
      startMs,
      durationMs,
    };
  });

  return {
    ...props,
    totalDurationMs: Math.max(9000, cursorMs),
    captions: allCaptions,
    scenes: timedScenes,
  };
}

const VALID_SCENE_KINDS: readonly SceneKind[] = [
  "particle_clustering",
  "curve_landscape",
  "data_transformation",
  "network_attention",
  "cycle_feedback",
  "split_contrast",
  "anatomy_layers",
  "timeline_evolution",
];

function sanitizeSceneKind(raw: unknown, rec: Record<string, unknown>, idx: number): SceneKind {
  if (typeof raw === "string") {
    const clean = raw.trim().toLowerCase().replace(/[\s-]+/g, "_");
    if ((VALID_SCENE_KINDS as readonly string[]).includes(clean)) {
      return clean as SceneKind;
    }
    if (clean.includes("cluster") || clean.includes("scatter") || clean.includes("particle")) {
      return "particle_clustering";
    }
    if (clean.includes("curve") || clean.includes("loss") || clean.includes("valley") || clean.includes("wave")) {
      return "curve_landscape";
    }
    if (clean.includes("transform") || clean.includes("pipeline") || clean.includes("funnel")) {
      return "data_transformation";
    }
    if (clean.includes("cycle") || clean.includes("loop") || clean.includes("feedback")) {
      return "cycle_feedback";
    }
    if (clean.includes("split") || clean.includes("contrast") || clean.includes("compare")) {
      return "split_contrast";
    }
    if (clean.includes("layer") || clean.includes("anatomy") || clean.includes("stack")) {
      return "anatomy_layers";
    }
    if (clean.includes("timeline") || clean.includes("evolution") || clean.includes("history")) {
      return "timeline_evolution";
    }
    if (clean.includes("network") || clean.includes("attention") || clean.includes("graph")) {
      return "network_attention";
    }
  }
  if (Array.isArray(rec["clusterNames"])) return "particle_clustering";
  if (rec["curveShape"]) return "curve_landscape";
  if (Array.isArray(rec["inputItems"]) || rec["processorLabel"]) return "data_transformation";
  if (rec["leftLabel"] || rec["rightLabel"]) return "split_contrast";
  if (Array.isArray(rec["layers"])) return "anatomy_layers";
  if (Array.isArray(rec["milestones"])) return "timeline_evolution";
  return VALID_SCENE_KINDS[idx % VALID_SCENE_KINDS.length] ?? "network_attention";
}

function sanitizeTransition(raw: unknown): TransitionStyle {
  if (raw === "slide" || raw === "wipe" || raw === "zoom") return raw;
  return "slide";
}

function sanitizeAccentHue(raw: unknown): "gold" | "cyan" | "emerald" | "violet" {
  if (raw === "gold" || raw === "cyan" || raw === "emerald" || raw === "violet") return raw;
  return "gold";
}

function sanitizeActionVerb(raw: unknown): ActionBeat["action"] {
  if (
    raw === "focus" ||
    raw === "pulse" ||
    raw === "accelerate" ||
    raw === "explode" ||
    raw === "compare_tip"
  ) {
    return raw;
  }
  const s = typeof raw === "string" ? raw.toLowerCase() : "";
  if (s.includes("pulse") || s.includes("glow") || s.includes("beat")) return "pulse";
  if (s.includes("accel") || s.includes("fast") || s.includes("step")) return "accelerate";
  if (s.includes("explod") || s.includes("expand") || s.includes("fan")) return "explode";
  if (s.includes("compar") || s.includes("split")) return "compare_tip";
  return "focus";
}

function sanitizeStringList(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const list = raw
    .map((v) => (typeof v === "string" ? v.trim() : ""))
    .filter((v) => v.length > 0);
  return list.length > 0 ? list : undefined;
}

function sanitizeActionBeats(raw: unknown): ActionBeat[] {
  if (!Array.isArray(raw)) return [];
  const out: ActionBeat[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const cuePhrase = typeof rec["cuePhrase"] === "string" ? rec["cuePhrase"].trim() : "";
    const label = typeof rec["label"] === "string" ? rec["label"].trim() : cuePhrase;
    if (!cuePhrase || !label) continue;
    const beat: ActionBeat = {
      cuePhrase,
      action: sanitizeActionVerb(rec["action"]),
      label,
    };
    if (typeof rec["cueMs"] === "number" && Number.isFinite(rec["cueMs"])) {
      beat.cueMs = Math.max(0, Math.round(rec["cueMs"]));
    }
    out.push(beat);
  }
  return out;
}

function sanitizeDiagramNodes(raw: unknown): Array<{ id: string; label: string; role: string }> | undefined {
  if (!Array.isArray(raw)) return undefined;
  const nodes: Array<{ id: string; label: string; role: string }> = [];
  raw.forEach((item, idx) => {
    if (typeof item === "string" && item.trim()) {
      nodes.push({ id: `n${idx + 1}`, label: item.trim(), role: `Step ${idx + 1}` });
      return;
    }
    if (!item || typeof item !== "object") return;
    const rec = item as Record<string, unknown>;
    const label = typeof rec["label"] === "string" ? rec["label"].trim() : "";
    if (!label) return;
    const id = typeof rec["id"] === "string" && rec["id"].trim() ? rec["id"].trim() : `n${idx + 1}`;
    const role = typeof rec["role"] === "string" ? rec["role"].trim() : "";
    nodes.push({ id, label, role });
  });
  return nodes.length > 0 ? nodes : undefined;
}

function sanitizeLinks(
  raw: unknown,
  nodes?: Array<{ id: string; label: string; role: string }>,
): Array<{ from: string; to: string; weight: number }> | undefined {
  if (!Array.isArray(raw)) return undefined;
  const links: Array<{ from: string; to: string; weight: number }> = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const rawFrom = typeof rec["from"] === "string" ? rec["from"].trim() : "";
    const rawTo = typeof rec["to"] === "string" ? rec["to"].trim() : "";
    if (!rawFrom || !rawTo) continue;
    const fromNode = nodes?.find((n) => n.id === rawFrom || n.label.toLowerCase() === rawFrom.toLowerCase());
    const toNode = nodes?.find((n) => n.id === rawTo || n.label.toLowerCase() === rawTo.toLowerCase());
    const wRaw = typeof rec["weight"] === "number" && Number.isFinite(rec["weight"]) ? rec["weight"] : 2;
    const weight = Math.max(1, Math.min(3, wRaw));
    links.push({
      from: fromNode?.id ?? rawFrom,
      to: toNode?.id ?? rawTo,
      weight,
    });
  }
  return links.length > 0 ? links : undefined;
}

function sanitizeLayers(raw: unknown): Array<{ title: string; detail: string }> | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: Array<{ title: string; detail: string }> = [];
  for (const item of raw) {
    if (typeof item === "string" && item.trim()) {
      out.push({ title: item.trim(), detail: "" });
      continue;
    }
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const title =
      typeof rec["title"] === "string" && rec["title"].trim()
        ? rec["title"].trim()
        : typeof rec["label"] === "string"
          ? rec["label"].trim()
          : "";
    if (!title) continue;
    const detail = typeof rec["detail"] === "string" ? rec["detail"].trim() : "";
    out.push({ title, detail });
  }
  return out.length > 0 ? out : undefined;
}

function sanitizeMilestones(
  raw: unknown,
): Array<{ label: string; metric: string; detail: string }> | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: Array<{ label: string; metric: string; detail: string }> = [];
  for (let idx = 0; idx < raw.length; idx++) {
    const item = raw[idx];
    if (typeof item === "string" && item.trim()) {
      out.push({ label: item.trim(), metric: `Stage ${idx + 1}`, detail: "" });
      continue;
    }
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const label =
      typeof rec["label"] === "string" && rec["label"].trim()
        ? rec["label"].trim()
        : typeof rec["title"] === "string"
          ? rec["title"].trim()
          : "";
    if (!label) continue;
    const metric = typeof rec["metric"] === "string" ? rec["metric"].trim() : "";
    const detail = typeof rec["detail"] === "string" ? rec["detail"].trim() : "";
    out.push({ label, metric, detail });
  }
  return out.length > 0 ? out : undefined;
}

/** Tolerant coercion of raw AI JSON into validated StudioVideoProps. */
export function normalizeStudioVideoProps(
  raw: unknown,
  fallbackTitle = "Lesson Walkthrough",
): StudioVideoProps | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const rawScenes = obj["scenes"];
  if (!Array.isArray(rawScenes) || rawScenes.length < 3) return null;

  const coercedScenes = rawScenes.slice(0, 7).map((s, idx): StudioScene => {
    const rec = s && typeof s === "object" ? (s as Record<string, unknown>) : {};
    const headline =
      typeof rec["headline"] === "string" && rec["headline"].trim()
        ? rec["headline"].trim()
        : typeof rec["title"] === "string" && rec["title"].trim()
          ? rec["title"].trim()
          : fallbackTitle;
    const narration =
      typeof rec["narration"] === "string" && rec["narration"].trim()
        ? rec["narration"].trim()
        : `Let us visualize how ${headline} works conceptually.`;

    const kind = sanitizeSceneKind(rec["kind"], rec, idx);
    const diagramNodes = sanitizeDiagramNodes(rec["diagramNodes"] ?? rec["nodes"]);
    const links = sanitizeLinks(rec["links"], diagramNodes);
    const clusterNames = sanitizeStringList(rec["clusterNames"]);
    const markerLabels = sanitizeStringList(rec["markerLabels"]);
    const inputItems = sanitizeStringList(rec["inputItems"]);
    const outputLayers = sanitizeStringList(rec["outputLayers"]);
    const layers = sanitizeLayers(rec["layers"]);
    const milestones = sanitizeMilestones(rec["milestones"]);

    const cleanCandidate: Record<string, unknown> = {
      id: typeof rec["id"] === "string" && rec["id"].trim() ? rec["id"].trim() : `scene-${idx + 1}`,
      kind,
      chapterTitle:
        typeof rec["chapterTitle"] === "string" && rec["chapterTitle"].trim()
          ? rec["chapterTitle"].trim()
          : `Part ${idx + 1}`,
      headline,
      subheadline: typeof rec["subheadline"] === "string" ? rec["subheadline"].trim() : "",
      narration,
      transitionStyle: sanitizeTransition(rec["transitionStyle"]),
      accentHue: sanitizeAccentHue(rec["accentHue"]),
      actionBeats: sanitizeActionBeats(rec["actionBeats"]),
      startMs:
        typeof rec["startMs"] === "number" && Number.isFinite(rec["startMs"]) ? rec["startMs"] : 0,
      durationMs:
        typeof rec["durationMs"] === "number" && Number.isFinite(rec["durationMs"])
          ? Math.max(3000, rec["durationMs"])
          : 8000,
    };

    if (clusterNames) cleanCandidate["clusterNames"] = clusterNames;
    if (typeof rec["axisX"] === "string" && rec["axisX"].trim()) {
      cleanCandidate["axisX"] = rec["axisX"].trim();
    }
    if (typeof rec["axisY"] === "string" && rec["axisY"].trim()) {
      cleanCandidate["axisY"] = rec["axisY"].trim();
    }
    const rawCurve = rec["curveShape"];
    if (
      rawCurve === "valley" ||
      rawCurve === "growth" ||
      rawCurve === "bell" ||
      rawCurve === "sigmoid" ||
      rawCurve === "wave"
    ) {
      cleanCandidate["curveShape"] = rawCurve;
    }
    if (markerLabels) cleanCandidate["markerLabels"] = markerLabels;
    if (inputItems) cleanCandidate["inputItems"] = inputItems;
    if (typeof rec["processorLabel"] === "string" && rec["processorLabel"].trim()) {
      cleanCandidate["processorLabel"] = rec["processorLabel"].trim();
    }
    if (outputLayers) cleanCandidate["outputLayers"] = outputLayers;
    if (diagramNodes) cleanCandidate["diagramNodes"] = diagramNodes;
    if (links) cleanCandidate["links"] = links;
    if (typeof rec["leftLabel"] === "string" && rec["leftLabel"].trim()) {
      cleanCandidate["leftLabel"] = rec["leftLabel"].trim();
    }
    if (typeof rec["leftSubtitle"] === "string" && rec["leftSubtitle"].trim()) {
      cleanCandidate["leftSubtitle"] = rec["leftSubtitle"].trim();
    }
    if (rec["leftMode"] === "slow" || rec["leftMode"] === "chaotic") {
      cleanCandidate["leftMode"] = rec["leftMode"];
    }
    if (typeof rec["rightLabel"] === "string" && rec["rightLabel"].trim()) {
      cleanCandidate["rightLabel"] = rec["rightLabel"].trim();
    }
    if (typeof rec["rightSubtitle"] === "string" && rec["rightSubtitle"].trim()) {
      cleanCandidate["rightSubtitle"] = rec["rightSubtitle"].trim();
    }
    if (rec["rightMode"] === "fast" || rec["rightMode"] === "smooth") {
      cleanCandidate["rightMode"] = rec["rightMode"];
    }
    if (layers) cleanCandidate["layers"] = layers;
    if (milestones) cleanCandidate["milestones"] = milestones;

    const parsed = StudioSceneSchema.safeParse(cleanCandidate);
    if (parsed.success) return parsed.data;

    return {
      id: `scene-${idx + 1}`,
      kind,
      chapterTitle: `Part ${idx + 1}`,
      headline,
      subheadline: "",
      narration,
      transitionStyle: sanitizeTransition(rec["transitionStyle"]),
      accentHue: sanitizeAccentHue(rec["accentHue"]),
      actionBeats: [],
      diagramNodes: diagramNodes ?? [
        { id: "n1", label: headline, role: "Core Idea" },
        { id: "n2", label: "Mechanism", role: "How It Works" },
        { id: "n3", label: "Takeaway", role: "Outcome" },
      ],
      startMs: 0,
      durationMs: 8000,
    };
  });

  const result = StudioVideoPropsSchema.safeParse({
    title:
      typeof obj["title"] === "string" && obj["title"].trim()
        ? obj["title"].trim()
        : fallbackTitle,
    subtitle:
      typeof obj["subtitle"] === "string" && obj["subtitle"].trim()
        ? obj["subtitle"].trim()
        : `Visual intuition for ${fallbackTitle}`,
    topic:
      typeof obj["topic"] === "string" && obj["topic"].trim()
        ? obj["topic"].trim()
        : "Remispace Lesson",
    scenes: coercedScenes,
  });

  if (!result.success) return null;
  return buildBrowserTimedVideoProps(result.data);
}
