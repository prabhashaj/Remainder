import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Download,
  Film,
  Loader2,
  Palette,
  RefreshCw,
  Save,
  Sparkles,
  Volume2,
  Wand2,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { WhiteboardStudioPlayer } from "@/components/whiteboard-player";
import {
  enqueueWhiteboardRenderFn,
  generateWhiteboardDraftFn,
  getWhiteboardStatusFn,
  listUserWhiteboardsFn,
  regenerateWhiteboardSceneFn,
  saveWhiteboardStoryboardFn,
  synthesizeWhiteboardTtsFn,
} from "@/lib/whiteboard.functions";
import {
  SAMPLE_WHITEBOARD_STORYBOARD,
  WHITEBOARD_VOICE_PRESETS,
  recomputeStoryboardTiming,
  type FlaggedClaim,
  type WhiteboardElement,
  type WhiteboardScene,
  type WhiteboardStoryboard,
  type WhiteboardTone,
} from "@/lib/whiteboard-schema";
import type { WhiteboardVideoSummary } from "@/lib/whiteboard-service.server";

export const Route = createFileRoute("/_authenticated/videos")({
  head: () => ({
    meta: [
      { title: "Whiteboard Video Studio — Remispace" },
      {
        name: "description",
        content:
          "Generate horizontal 16:9 hand-drawn whiteboard explainer videos with per-scene editing, synced voiceover, and MP4 export.",
      },
      { property: "og:title", content: "Whiteboard Video Studio — Remispace" },
    ],
  }),
  component: WhiteboardVideosPage,
});

const DURATION_OPTIONS = [
  { value: 20, label: "20s (Quick Hook)" },
  { value: 35, label: "35s (Concept Explainer)" },
  { value: 50, label: "50s (Deep Breakdown)" },
  { value: 75, label: "75s (Full Mini-Lesson)" },
] as const;

const TONE_OPTIONS: Array<{ value: WhiteboardTone; label: string }> = [
  { value: "clear", label: "Clear & Practical" },
  { value: "energetic", label: "Energetic & Fast" },
  { value: "storytelling", label: "Storytelling" },
  { value: "academic", label: "Academic Rigor" },
];

const LANGUAGE_OPTIONS = [
  { value: "en", label: "English" },
  { value: "hi", label: "Hindi" },
  { value: "es", label: "Spanish" },
  { value: "fr", label: "French" },
  { value: "de", label: "German" },
  { value: "ja", label: "Japanese" },
] as const;

const QUICK_TOPICS = [
  "How Vector Embeddings Store Meaning",
  "Why Quicksort Beats Bubble Sort",
  "How HTTPS & TLS Handshakes Protect Data",
  "Transformer Self-Attention Visually Explained",
] as const;

function elementSummaryLabel(el: WhiteboardElement): string {
  switch (el.kind) {
    case "box":
      return el.title;
    case "big_text":
      return el.text;
    case "code_card":
      return `${el.title} (${el.language})`;
    case "bullet_list":
      return el.title || `${el.items.length} bullets`;
    case "flow_diagram":
      return `${el.nodes.length}-step flow`;
    case "stick_figure":
      return el.label || `Stick figure (${el.pose})`;
    case "robot":
      return el.label || `Robot (${el.mood})`;
    case "arrow":
      return el.label || "Connector arrow";
    case "cross":
      return el.label || "Cross icon";
    case "checkmark":
      return el.label || "Checkmark icon";
  }
}

function WhiteboardVideosPage() {
  const queryClient = useQueryClient();

  const listVideos = useServerFn(listUserWhiteboardsFn);
  const generateDraft = useServerFn(generateWhiteboardDraftFn);
  const saveStoryboard = useServerFn(saveWhiteboardStoryboardFn);
  const regenScene = useServerFn(regenerateWhiteboardSceneFn);
  const syncTts = useServerFn(synthesizeWhiteboardTtsFn);
  const enqueueRender = useServerFn(enqueueWhiteboardRenderFn);
  const pollStatus = useServerFn(getWhiteboardStatusFn);

  // Input form state
  const [topic, setTopic] = useState("");
  const [durationSec, setDurationSec] = useState<number>(35);
  const [tone, setTone] = useState<WhiteboardTone>("clear");
  const [language, setLanguage] = useState<string>("en");
  const [voice, setVoice] = useState<string>("en-US-AndrewNeural");
  const [focusNotes, setFocusNotes] = useState("");

  // Active workspace project state
  const [activeVideo, setActiveVideo] = useState<WhiteboardVideoSummary | null>(
    null,
  );
  const [draftStoryboard, setDraftStoryboard] = useState<WhiteboardStoryboard>(
    SAMPLE_WHITEBOARD_STORYBOARD,
  );
  const [dirty, setDirty] = useState(false);
  const [selectedSceneId, setSelectedSceneId] = useState<string>(
    SAMPLE_WHITEBOARD_STORYBOARD.scenes[0]?.id ?? "",
  );
  const [sceneRegenNote, setSceneRegenNote] = useState<Record<string, string>>({});

  // Sync voice selection cleanly when language changes
  useEffect(() => {
    const match = WHITEBOARD_VOICE_PRESETS.find((v) => v.language === language);
    if (match && !WHITEBOARD_VOICE_PRESETS.some((v) => v.id === voice && v.language === language)) {
      setVoice(match.id);
    }
  }, [language, voice]);

  // Fetch user's private whiteboard history & limits
  const historyQuery = useQuery({
    queryKey: ["whiteboard-videos"],
    queryFn: () => listVideos({}),
  });

  // Auto-select latest saved project once loaded if still showing initial sample
  useEffect(() => {
    const first = historyQuery.data?.items?.[0];
    if (first && !activeVideo) {
      setActiveVideo(first);
      setDraftStoryboard(first.storyboard);
      setSelectedSceneId(first.storyboard.scenes[0]?.id ?? "");
      setDirty(false);
    }
  }, [historyQuery.data, activeVideo]);

  // Poll render status while activeVideo is queued or rendering
  useEffect(() => {
    if (
      !activeVideo ||
      (activeVideo.status !== "queued" && activeVideo.status !== "rendering")
    ) {
      return;
    }

    const timer = window.setInterval(async () => {
      try {
        const res = await pollStatus({ data: { videoId: activeVideo.id } });
        if (res.success && res.video) {
          setActiveVideo(res.video);
          if (res.video.status === "ready") {
            toast.success("Whiteboard MP4 rendered cleanly!");
            void queryClient.invalidateQueries({ queryKey: ["whiteboard-videos"] });
          } else if (res.video.status === "failed") {
            toast.error(res.video.errorMessage || "MP4 render failed.");
          }
        }
      } catch {
        // Silent retry next interval
      }
    }, 2500);

    return () => window.clearInterval(timer);
  }, [activeVideo, pollStatus, queryClient]);

  const generateMutation = useMutation({
    mutationFn: async () => {
      const res = await generateDraft({
        data: {
          topic: topic.trim(),
          durationSec,
          tone,
          language,
          voice,
          ...(focusNotes.trim() ? { focusNotes: focusNotes.trim() } : {}),
        },
      });
      if (!res.success) {
        throw new Error(res.error);
      }
      return res.video;
    },
    onSuccess: (video) => {
      setActiveVideo(video);
      setDraftStoryboard(video.storyboard);
      setSelectedSceneId(video.storyboard.scenes[0]?.id ?? "");
      setDirty(false);
      void queryClient.invalidateQueries({ queryKey: ["whiteboard-videos"] });
      toast.success("Fresh dynamic whiteboard storyboard created!");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to generate storyboard.");
    },
  });

  const saveMutation = useMutation({
    mutationFn: async (sb: WhiteboardStoryboard) => {
      if (!activeVideo) throw new Error("Generate a storyboard first.");
      const res = await saveStoryboard({
        data: { videoId: activeVideo.id, storyboard: sb },
      });
      if (!res.success) throw new Error(res.error);
      return res.video;
    },
    onSuccess: (video) => {
      setActiveVideo(video);
      setDraftStoryboard(video.storyboard);
      setDirty(false);
      void queryClient.invalidateQueries({ queryKey: ["whiteboard-videos"] });
      toast.success("Storyboard changes saved.");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Could not save edits.");
    },
  });

  const regenSceneMutation = useMutation({
    mutationFn: async ({ sceneId }: { sceneId: string }) => {
      if (!activeVideo) throw new Error("Generate a storyboard first.");
      if (dirty) {
        await saveMutation.mutateAsync(draftStoryboard);
      }
      const res = await regenScene({
        data: {
          videoId: activeVideo.id,
          sceneId,
          ...(sceneRegenNote[sceneId]?.trim()
            ? { instruction: sceneRegenNote[sceneId]!.trim() }
            : {}),
        },
      });
      if (!res.success) throw new Error(res.error);
      return res.video;
    },
    onSuccess: (video) => {
      setActiveVideo(video);
      setDraftStoryboard(video.storyboard);
      setDirty(false);
      toast.success("Scene regenerated with fresh visuals!");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to regenerate scene.");
    },
  });

  const ttsMutation = useMutation({
    mutationFn: async () => {
      if (!activeVideo) throw new Error("Generate a storyboard first.");
      if (dirty) {
        await saveMutation.mutateAsync(draftStoryboard);
      }
      const res = await syncTts({ data: { videoId: activeVideo.id } });
      if (!res.success) throw new Error(res.error);
      return res;
    },
    onSuccess: (res) => {
      setDraftStoryboard(res.storyboard);
      setDirty(false);
      toast.success(
        `Voiceover synced! (${res.synthesizedCount} generated, ${res.cacheHits} cached)`,
      );
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "TTS voice synthesis failed.");
    },
  });

  const renderMutation = useMutation({
    mutationFn: async (forceRerender = false) => {
      if (!activeVideo) throw new Error("Generate a storyboard first.");
      if (dirty) {
        await saveMutation.mutateAsync(draftStoryboard);
      }
      const res = await enqueueRender({
        data: { videoId: activeVideo.id, forceRerender },
      });
      if (!res.success) throw new Error(res.error);
      return res.video;
    },
    onSuccess: (video) => {
      setActiveVideo(video);
      void queryClient.invalidateQueries({ queryKey: ["whiteboard-videos"] });
      toast.info(
        video.status === "ready"
          ? "Loaded cached MP4 render!"
          : "MP4 render job queued in background.",
      );
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to queue render.");
    },
  });

  function updateLocalStoryboard(updater: (prev: WhiteboardStoryboard) => WhiteboardStoryboard) {
    setDraftStoryboard((prev) => {
      const next = recomputeStoryboardTiming(updater(prev));
      delete next.audioUrl;
      return next;
    });
    setDirty(true);
  }

  function moveScene(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= draftStoryboard.scenes.length) return;
    updateLocalStoryboard((prev) => {
      const nextScenes = [...prev.scenes];
      const a = nextScenes[index]!;
      const b = nextScenes[target]!;
      nextScenes[index] = b;
      nextScenes[target] = a;
      return { ...prev, scenes: nextScenes };
    });
  }

  function updateSceneField(
    sceneId: string,
    patch: Partial<Pick<WhiteboardScene, "title" | "oneIdea" | "narration" | "durationMs">>,
  ) {
    updateLocalStoryboard((prev) => ({
      ...prev,
      scenes: prev.scenes.map((s) => (s.id === sceneId ? { ...s, ...patch } : s)),
    }));
  }

  function updateElementField(
    sceneId: string,
    elementId: string,
    updater: (el: WhiteboardElement) => WhiteboardElement,
  ) {
    updateLocalStoryboard((prev) => ({
      ...prev,
      scenes: prev.scenes.map((s) =>
        s.id === sceneId
          ? { ...s, elements: s.elements.map((e) => (e.id === elementId ? updater(e) : e)) }
          : s,
      ),
    }));
  }

  const activeScene = useMemo(
    () =>
      draftStoryboard.scenes.find((s) => s.id === selectedSceneId) ??
      draftStoryboard.scenes[0],
    [draftStoryboard.scenes, selectedSceneId],
  );

  const claims: FlaggedClaim[] =
    activeVideo?.flaggedClaims ?? draftStoryboard.flaggedClaims ?? [];
  const limits = historyQuery.data?.limits;

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border/60 pb-5">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
              <Film className="h-5 w-5" />
            </span>
            <h1 className="text-2xl font-semibold tracking-tight">
              Whiteboard Video Studio
            </h1>
            <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-xs font-medium text-amber-300">
              16:9 Landscape · rough.js
            </span>
          </div>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Generate original 1920x1080 hand-drawn whiteboard videos from any topic, edit every scene, sync real TTS captions, and render MP4.
          </p>
        </div>

        {limits && (
          <div className="rounded-xl border border-border/70 bg-card/60 px-3.5 py-2 text-xs text-muted-foreground">
            Daily quota ({limits.isPremium ? "Pro" : "Free"}):{" "}
            <span className="font-medium text-foreground">
              {limits.maxGenerationsPerDay} storyboards
            </span>{" "}
            ·{" "}
            <span className="font-medium text-foreground">
              {limits.maxRendersPerDay} MP4 renders
            </span>
          </div>
        )}
      </div>

      {/* Step 1: Topic, Duration, Tone, Language, Voice Form */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!topic.trim()) {
            toast.error("Please enter a topic first.");
            return;
          }
          generateMutation.mutate();
        }}
        className="rounded-2xl border border-border/80 bg-card/50 p-5 shadow-sm"
      >
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="lg:col-span-6">
            <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Topic to Explain
            </label>
            <input
              type="text"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="e.g. How Database B-Trees Speed Up Lookups"
              className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm outline-none ring-amber-500/40 focus:ring-2"
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {QUICK_TOPICS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setTopic(preset)}
                  className="rounded-full border border-border/70 bg-background/70 px-2.5 py-1 text-xs text-muted-foreground transition hover:border-amber-500/50 hover:text-foreground"
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 lg:col-span-6 sm:grid-cols-4">
            <div>
              <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Duration
              </label>
              <select
                value={durationSec}
                onChange={(e) => setDurationSec(Number(e.target.value))}
                className="w-full rounded-xl border border-border bg-background px-2.5 py-2.5 text-sm"
              >
                {DURATION_OPTIONS.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Tone
              </label>
              <select
                value={tone}
                onChange={(e) => setTone(e.target.value as WhiteboardTone)}
                className="w-full rounded-xl border border-border bg-background px-2.5 py-2.5 text-sm"
              >
                {TONE_OPTIONS.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Language
              </label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="w-full rounded-xl border border-border bg-background px-2.5 py-2.5 text-sm"
              >
                {LANGUAGE_OPTIONS.map((l) => (
                  <option key={l.value} value={l.value}>
                    {l.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Voice
              </label>
              <select
                value={voice}
                onChange={(e) => setVoice(e.target.value)}
                className="w-full rounded-xl border border-border bg-background px-2.5 py-2.5 text-sm"
              >
                {WHITEBOARD_VOICE_PRESETS.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <input
            type="text"
            value={focusNotes}
            onChange={(e) => setFocusNotes(e.target.value)}
            placeholder="Optional emphasis (e.g. compare trade-offs cleanly, avoid math formulas)"
            className="min-w-[260px] flex-1 rounded-xl border border-border bg-background px-3.5 py-2 text-sm outline-none ring-amber-500/40 focus:ring-2"
          />

          <Button
            type="submit"
            disabled={generateMutation.isPending}
            className="gap-2 rounded-xl bg-amber-500 px-5 text-zinc-950 hover:bg-amber-400"
          >
            {generateMutation.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Sparkles className="h-4 w-4" />
            )}
            {generateMutation.isPending ? "Generating Storyboard..." : "Generate Fresh Storyboard"}
          </Button>
        </div>
      </form>

      {/* Main Workspace Grid: Preview + Render Controls (Left) & Scene Editor (Right) */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="flex flex-col gap-4 xl:col-span-7">
          <WhiteboardStudioPlayer storyboard={draftStoryboard} />

          {/* Preview & Render Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border/80 bg-card/60 p-4">
            <div className="flex flex-wrap items-center gap-2">
              {activeVideo && dirty && (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => saveMutation.mutate(draftStoryboard)}
                  disabled={saveMutation.isPending}
                  className="gap-1.5 bg-amber-500 text-zinc-950 hover:bg-amber-400"
                >
                  {saveMutation.isPending ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  Save Edits
                </Button>
              )}

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => ttsMutation.mutate()}
                disabled={!activeVideo || ttsMutation.isPending}
                className="gap-1.5"
              >
                {ttsMutation.isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Volume2 className="h-3.5 w-3.5 text-amber-400" />
                )}
                {draftStoryboard.audioUrl ? "Re-Sync Voice" : "Synthesize Voice & Captions"}
              </Button>

              <Button
                type="button"
                size="sm"
                onClick={() => renderMutation.mutate(false)}
                disabled={
                  !activeVideo ||
                  renderMutation.isPending ||
                  activeVideo.status === "queued" ||
                  activeVideo.status === "rendering"
                }
                className="gap-1.5"
              >
                {renderMutation.isPending ||
                activeVideo?.status === "queued" ||
                activeVideo?.status === "rendering" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Wand2 className="h-3.5 w-3.5" />
                )}
                Render MP4
              </Button>
            </div>

            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <span>{(draftStoryboard.totalDurationMs / 1000).toFixed(1)}s</span>
              <span>·</span>
              <span className="inline-flex items-center gap-1">
                <Palette className="h-3.5 w-3.5" />
                {draftStoryboard.palette.map((hex) => (
                  <span
                    key={hex}
                    title={hex}
                    className="inline-block h-3 w-3 rounded-full border border-white/20"
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </span>
            </div>
          </div>

          {/* Background Render Progress / Retry / Signed Download */}
          {activeVideo && activeVideo.status !== "draft" && (
            <div className="rounded-2xl border border-border/80 bg-card/60 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-sm font-medium">
                  {activeVideo.status === "ready" ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                  ) : activeVideo.status === "failed" ? (
                    <AlertTriangle className="h-4 w-4 text-rose-400" />
                  ) : (
                    <Loader2 className="h-4 w-4 animate-spin text-amber-400" />
                  )}
                  <span className="capitalize">{activeVideo.status}</span>
                  {(activeVideo.status === "queued" || activeVideo.status === "rendering") && (
                    <span className="text-xs text-muted-foreground">
                      ({activeVideo.progress}%)
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {activeVideo.status === "failed" && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => renderMutation.mutate(true)}
                    >
                      Retry Render
                    </Button>
                  )}

                  {activeVideo.status === "ready" && activeVideo.signedDownloadUrl && (
                    <a
                      href={activeVideo.signedDownloadUrl}
                      download={`${activeVideo.title.replace(/[^a-z0-9-_]+/gi, "_")}.mp4`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-medium text-zinc-950 hover:bg-emerald-400"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download Private MP4
                    </a>
                  )}
                </div>
              </div>

              {(activeVideo.status === "queued" || activeVideo.status === "rendering") && (
                <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full bg-amber-500 transition-all duration-300"
                    style={{ width: `${Math.max(4, activeVideo.progress)}%` }}
                  />
                </div>
              )}

              {activeVideo.errorMessage && (
                <p className="mt-2 text-xs text-rose-400">{activeVideo.errorMessage}</p>
              )}
            </div>
          )}

          {/* Flagged Factual Claims Review Banner */}
          {claims.length > 0 && (
            <div className="rounded-2xl border border-amber-500/35 bg-amber-500/5 p-4">
              <div className="flex items-center gap-2 text-sm font-medium text-amber-300">
                <AlertTriangle className="h-4 w-4" />
                Factual Claims Flagged for Review ({claims.length})
              </div>
              <ul className="mt-2.5 space-y-2 text-xs text-muted-foreground">
                {claims.map((claim) => (
                  <li
                    key={claim.id}
                    className="rounded-xl border border-border/60 bg-background/60 p-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-foreground">{claim.claim}</span>
                      <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] uppercase text-amber-300">
                        {claim.confidence}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-muted-foreground">{claim.reason}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Right Column: Scene List & Inline Storyboard Editor */}
        <div className="flex flex-col gap-4 xl:col-span-5">
          <div className="rounded-2xl border border-border/80 bg-card/50 p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">
                Scenes ({draftStoryboard.scenes.length})
              </h2>
              <span className="text-xs text-muted-foreground">
                Click a scene to edit · Reorder anytime
              </span>
            </div>

            <div className="mt-3 space-y-2">
              {draftStoryboard.scenes.map((scene, idx) => {
                const isSelected = scene.id === activeScene?.id;
                return (
                  <div
                    key={scene.id}
                    onClick={() => setSelectedSceneId(scene.id)}
                    className={`cursor-pointer rounded-xl border p-3 transition ${
                      isSelected
                        ? "border-amber-500/70 bg-amber-500/10"
                        : "border-border/70 bg-background/50 hover:border-border"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium">
                          {idx + 1}. {scene.title}
                        </div>
                        <div className="truncate text-xs text-muted-foreground">
                          {scene.oneIdea}
                        </div>
                      </div>

                      <div
                        className="flex shrink-0 items-center gap-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7"
                          disabled={idx === 0}
                          onClick={() => moveScene(idx, -1)}
                          title="Move scene up"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7"
                          disabled={idx === draftStoryboard.scenes.length - 1}
                          onClick={() => moveScene(idx, 1)}
                          title="Move scene down"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Inline Editor for Selected Scene */}
          {activeScene && (
            <div className="rounded-2xl border border-border/80 bg-card/50 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">Edit Scene</h3>
                <span className="text-xs text-muted-foreground">
                  {(activeScene.durationMs / 1000).toFixed(1)}s
                </span>
              </div>

              <div>
                <label className="mb-1 block text-xs text-muted-foreground">
                  Scene Title
                </label>
                <input
                  type="text"
                  value={activeScene.title}
                  onChange={(e) =>
                    updateSceneField(activeScene.id, { title: e.target.value })
                  }
                  className="w-full rounded-lg border border-border bg-background px-3 py-1.5 text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs text-muted-foreground">
                  Spoken Narration (drives TTS duration & word captions)
                </label>
                <textarea
                  rows={3}
                  value={activeScene.narration}
                  onChange={(e) =>
                    updateSceneField(activeScene.id, { narration: e.target.value })
                  }
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
                />
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={sceneRegenNote[activeScene.id] ?? ""}
                  onChange={(e) =>
                    setSceneRegenNote((prev) => ({
                      ...prev,
                      [activeScene.id]: e.target.value,
                    }))
                  }
                  placeholder="Optional instruction (e.g. show flow diagram)"
                  className="flex-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={!activeVideo || regenSceneMutation.isPending}
                  onClick={() => regenSceneMutation.mutate({ sceneId: activeScene.id })}
                  className="gap-1.5 text-xs"
                >
                  {regenSceneMutation.isPending ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  Regenerate Scene
                </Button>
              </div>

              <div className="border-t border-border/60 pt-3">
                <div className="mb-2 text-xs font-medium text-muted-foreground">
                  On-Screen Elements ({activeScene.elements.length})
                </div>
                <div className="space-y-2">
                  {activeScene.elements.map((el) => (
                    <div
                      key={el.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-border/60 bg-background/60 px-2.5 py-2 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <span className="mr-1.5 rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] uppercase">
                          {el.kind}
                        </span>
                        <span className="truncate font-medium">
                          {elementSummaryLabel(el)}
                        </span>
                      </div>
                      <select
                        value={el.colorSlot}
                        onChange={(e) =>
                          updateElementField(activeScene.id, el.id, (prev) => ({
                            ...prev,
                            colorSlot: e.target.value as WhiteboardElement["colorSlot"],
                          }))
                        }
                        className="rounded border border-border bg-background px-1.5 py-0.5 text-[11px]"
                      >
                        <option value="chalk">chalk</option>
                        <option value="accent1">accent1</option>
                        <option value="accent2">accent2</option>
                        <option value="accent3">accent3</option>
                      </select>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* User's Private Whiteboard Library */}
          {historyQuery.data?.items && historyQuery.data.items.length > 0 && (
            <div className="rounded-2xl border border-border/80 bg-card/50 p-4">
              <h3 className="text-sm font-semibold">Your Private Whiteboard Videos</h3>
              <div className="mt-2.5 space-y-1.5">
                {historyQuery.data.items.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveVideo(item);
                      setDraftStoryboard(item.storyboard);
                      setSelectedSceneId(item.storyboard.scenes[0]?.id ?? "");
                      setDirty(false);
                    }}
                    className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left text-xs transition ${
                      activeVideo?.id === item.id
                        ? "border-amber-500/60 bg-amber-500/10"
                        : "border-border/60 bg-background/40 hover:border-border"
                    }`}
                  >
                    <div className="min-w-0 pr-2">
                      <div className="truncate font-medium text-foreground">
                        {item.title}
                      </div>
                      <div className="truncate text-[11px] text-muted-foreground">
                        {item.language.toUpperCase()} · {item.tone}
                      </div>
                    </div>
                    <span className="shrink-0 rounded-full border border-border px-2 py-0.5 text-[10px] capitalize">
                      {item.status}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
