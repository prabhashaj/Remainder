import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BookmarkCheck,
  BookmarkPlus,
  ChevronDown,
  ChevronUp,
  Download,
  Film,
  Loader2,
  PencilLine,
  RefreshCw,
  Sparkles,
  Volume2,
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
  saveWhiteboardToLibraryFn,
  synthesizeWhiteboardTtsFn,
} from "@/lib/whiteboard.functions";
import {
  SAMPLE_WHITEBOARD_STORYBOARD,
  WHITEBOARD_VOICE_PRESETS,
  recomputeStoryboardTiming,
  type FlaggedClaim,
  type WhiteboardScene,
  type WhiteboardStoryboard,
  type WhiteboardTone,
} from "@/lib/whiteboard-schema";
import type { WhiteboardVideoSummary } from "@/lib/whiteboard-service.server";

export const Route = createFileRoute("/_authenticated/videos")({
  head: () => ({
    meta: [
      { title: "Videos — Remispace" },
      {
        name: "description",
        content:
          "Turn any learning topic into a complete animated whiteboard video with voiceover and captions.",
      },
      { property: "og:title", content: "Videos — Remispace" },
    ],
  }),
  component: WhiteboardVideosPage,
});

const DURATION_OPTIONS = [
  { value: 25, label: "25s" },
  { value: 40, label: "40s" },
  { value: 60, label: "60s" },
] as const;

const TONE_OPTIONS: Array<{ value: WhiteboardTone; label: string }> = [
  { value: "clear", label: "Clear" },
  { value: "storytelling", label: "Story" },
  { value: "academic", label: "Academic" },
  { value: "energetic", label: "Energetic" },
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
  "Vector Embeddings",
  "How TLS Protects Data",
  "Transformer Attention",
  "Quicksort vs Bubble Sort",
] as const;

function WhiteboardVideosPage() {
  const queryClient = useQueryClient();

  const listVideos = useServerFn(listUserWhiteboardsFn);
  const generateDraft = useServerFn(generateWhiteboardDraftFn);
  const saveStoryboard = useServerFn(saveWhiteboardStoryboardFn);
  const regenScene = useServerFn(regenerateWhiteboardSceneFn);
  const syncTts = useServerFn(synthesizeWhiteboardTtsFn);
  const enqueueRender = useServerFn(enqueueWhiteboardRenderFn);
  const pollStatus = useServerFn(getWhiteboardStatusFn);
  const saveToLibrary = useServerFn(saveWhiteboardToLibraryFn);

  const [topic, setTopic] = useState("");
  const [durationSec, setDurationSec] = useState<number>(40);
  const [tone, setTone] = useState<WhiteboardTone>("clear");
  const [language, setLanguage] = useState<string>("en");
  const [voice, setVoice] = useState<string>("en-US-AndrewNeural");

  const [activeVideo, setActiveVideo] = useState<WhiteboardVideoSummary | null>(
    null,
  );
  const [draftStoryboard, setDraftStoryboard] = useState<WhiteboardStoryboard>(
    SAMPLE_WHITEBOARD_STORYBOARD,
  );
  const [dirty, setDirty] = useState(false);
  const [showEditor, setShowEditor] = useState(false);
  const [showNotes, setShowNotes] = useState(false);
  const [savedLibraryId, setSavedLibraryId] = useState<string | null>(null);
  const [selectedSceneId, setSelectedSceneId] = useState<string>(
    SAMPLE_WHITEBOARD_STORYBOARD.scenes[0]?.id ?? "",
  );

  useEffect(() => {
    const match = WHITEBOARD_VOICE_PRESETS.find((v) => v.language === language);
    if (
      match &&
      !WHITEBOARD_VOICE_PRESETS.some(
        (v) => v.id === voice && v.language === language,
      )
    ) {
      setVoice(match.id);
    }
  }, [language, voice]);

  const historyQuery = useQuery({
    queryKey: ["whiteboard-videos"],
    queryFn: () => listVideos({}),
  });

  useEffect(() => {
    const first = historyQuery.data?.items?.[0];
    if (first && !activeVideo) {
      setActiveVideo(first);
      setDraftStoryboard(first.storyboard);
      setSelectedSceneId(first.storyboard.scenes[0]?.id ?? "");
      setDirty(false);
    }
  }, [historyQuery.data, activeVideo]);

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
            toast.success("Your MP4 is ready to download.");
            void queryClient.invalidateQueries({ queryKey: ["whiteboard-videos"] });
          } else if (res.video.status === "failed") {
            toast.error(res.video.errorMessage || "Export failed.");
          }
        }
      } catch {
        // Silent retry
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
      setSavedLibraryId(null);
      void queryClient.invalidateQueries({ queryKey: ["whiteboard-videos"] });
      toast.success("Video ready with voice & visuals.");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Could not generate video.");
    },
  });

  const saveMutation = useMutation({
    mutationFn: async (sb: WhiteboardStoryboard) => {
      if (!activeVideo) throw new Error("Generate a video first.");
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
      toast.success("Saved & re-synced voice.");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Could not save edits.");
    },
  });

  const regenSceneMutation = useMutation({
    mutationFn: async ({ sceneId }: { sceneId: string }) => {
      if (!activeVideo) throw new Error("Generate a video first.");
      const res = await regenScene({
        data: {
          videoId: activeVideo.id,
          sceneId,
          fallbackStoryboard: draftStoryboard,
        },
      });
      if (!res.success) throw new Error(res.error);
      return res.video;
    },
    onSuccess: (video) => {
      setActiveVideo(video);
      setDraftStoryboard(video.storyboard);
      setDirty(false);
      toast.success("Scene refreshed with voice.");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Could not refresh scene.");
    },
  });

  const ttsMutation = useMutation({
    mutationFn: async () => {
      const targetId = activeVideo?.id || draftStoryboard.id;
      const res = await syncTts({
        data: { videoId: targetId, fallbackStoryboard: draftStoryboard },
      });
      if (!res.success) throw new Error(res.error);
      return res;
    },
    onSuccess: (res) => {
      setDraftStoryboard(res.storyboard);
      setDirty(false);
      toast.success("Voiceover refreshed.");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Voice synthesis unavailable.");
    },
  });

  const libraryMutation = useMutation({
    mutationFn: async () => {
      const targetId = activeVideo?.id || draftStoryboard.id;
      const res = await saveToLibrary({
        data: {
          videoId: targetId,
          storyboard: draftStoryboard,
        },
      });
      if (!res.success) throw new Error(res.error);
      return res;
    },
    onSuccess: (res) => {
      setSavedLibraryId(res.resourceId);
      void queryClient.invalidateQueries({ queryKey: ["study-resources"] });
      toast.success("Saved to your Library.");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Could not add to Library.");
    },
  });

  const renderMutation = useMutation({
    mutationFn: async (forceRerender = false) => {
      if (!activeVideo) throw new Error("Generate a video first.");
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
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Export could not start.");
    },
  });

  function updateLocalStoryboard(
    updater: (prev: WhiteboardStoryboard) => WhiteboardStoryboard,
  ) {
    setDraftStoryboard((prev) => recomputeStoryboardTiming(updater(prev)));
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
    patch: Partial<Pick<WhiteboardScene, "title" | "narration">>,
  ) {
    updateLocalStoryboard((prev) => ({
      ...prev,
      scenes: prev.scenes.map((s) => (s.id === sceneId ? { ...s, ...patch } : s)),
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

  const hasCombinedVoice =
    draftStoryboard.scenes.some((s) => Boolean(s.audioUrl)) ||
    Boolean(draftStoryboard.audioUrl);

  const isRendering =
    renderMutation.isPending ||
    activeVideo?.status === "queued" ||
    activeVideo?.status === "rendering";

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-7 sm:px-6">
      {/* Minimal Clean Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-400">
            <Film className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
              Videos
            </h1>
            <p className="text-sm text-muted-foreground">
              Generate complete whiteboard videos with visuals and voiceover combined.
            </p>
          </div>
        </div>
      </div>

      {/* Sleek Single Prompt Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!topic.trim()) {
            toast.error("Enter a topic to create a video.");
            return;
          }
          generateMutation.mutate();
        }}
        className="rounded-2xl border border-border/80 bg-card/40 p-3.5 shadow-sm transition focus-within:border-amber-500/50"
      >
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <input
            type="text"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="What do you want to explain visually?"
            className="h-11 flex-1 rounded-xl border border-transparent bg-background/80 px-4 text-sm outline-none placeholder:text-muted-foreground/70 focus:border-amber-500/40"
          />
          <Button
            type="submit"
            disabled={generateMutation.isPending}
            className="h-11 shrink-0 gap-2 rounded-xl bg-amber-500 px-5 font-medium text-zinc-950 hover:bg-amber-400"
          >
            {generateMutation.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Sparkles className="h-4 w-4" />
            )}
            {generateMutation.isPending
              ? "Creating Video & Voice..."
              : "Create Video"}
          </Button>
        </div>

        {/* Compact Option Bar & Quick Ideas */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5 border-t border-border/40 pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Duration"
              value={durationSec}
              onChange={(e) => setDurationSec(Number(e.target.value))}
              className="rounded-lg border border-border/70 bg-background/70 px-2.5 py-1.5 text-xs text-foreground outline-none hover:border-border"
            >
              {DURATION_OPTIONS.map((d) => (
                <option key={d.value} value={d.value}>
                  {d.label}
                </option>
              ))}
            </select>

            <select
              aria-label="Tone"
              value={tone}
              onChange={(e) => setTone(e.target.value as WhiteboardTone)}
              className="rounded-lg border border-border/70 bg-background/70 px-2.5 py-1.5 text-xs text-foreground outline-none hover:border-border"
            >
              {TONE_OPTIONS.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>

            <select
              aria-label="Language"
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="rounded-lg border border-border/70 bg-background/70 px-2.5 py-1.5 text-xs text-foreground outline-none hover:border-border"
            >
              {LANGUAGE_OPTIONS.map((l) => (
                <option key={l.value} value={l.value}>
                  {l.label}
                </option>
              ))}
            </select>

            <select
              aria-label="Voice"
              value={voice}
              onChange={(e) => setVoice(e.target.value)}
              className="rounded-lg border border-border/70 bg-background/70 px-2.5 py-1.5 text-xs text-foreground outline-none hover:border-border"
            >
              {WHITEBOARD_VOICE_PRESETS.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {QUICK_TOPICS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setTopic(preset)}
                className="rounded-full border border-border/60 bg-background/50 px-2.5 py-1 text-[11px] text-muted-foreground transition hover:border-amber-500/40 hover:text-foreground"
              >
                {preset}
              </button>
            ))}
          </div>
        </div>
      </form>

      {/* Hero Combined Video Stage */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="flex min-w-0 items-center gap-2.5">
            <h2 className="truncate text-base font-medium text-foreground sm:text-lg">
              {draftStoryboard.title}
            </h2>
            {hasCombinedVoice && (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-400">
                <Volume2 className="h-3 w-3" />
                Voice included
              </span>
            )}
          </div>
          <span className="shrink-0 text-xs text-muted-foreground">
            {draftStoryboard.scenes.length} scenes ·{" "}
            {Math.round(draftStoryboard.totalDurationMs / 1000)}s
          </span>
        </div>

        <WhiteboardStudioPlayer storyboard={draftStoryboard} />

        {/* Clean Toolbar: Save to Library + Export MP4 + Edit Scenes */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-border/70 bg-card/40 px-3.5 py-2.5">
          <div className="flex flex-wrap items-center gap-2">
            {savedLibraryId ? (
              <Button
                asChild
                size="sm"
                variant="secondary"
                className="gap-1.5 rounded-xl text-emerald-400"
              >
                <Link
                  to="/material/$resourceId"
                  params={{ resourceId: savedLibraryId }}
                >
                  <BookmarkCheck className="h-3.5 w-3.5" />
                  Saved in Library
                </Link>
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                disabled={libraryMutation.isPending}
                onClick={() => libraryMutation.mutate()}
                className="gap-1.5 rounded-xl bg-amber-500 text-zinc-950 hover:bg-amber-400"
              >
                {libraryMutation.isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <BookmarkPlus className="h-3.5 w-3.5" />
                )}
                {libraryMutation.isPending ? "Saving..." : "Save to Library"}
              </Button>
            )}

            {activeVideo?.status === "ready" && activeVideo.signedDownloadUrl ? (
              <a
                href={activeVideo.signedDownloadUrl}
                download={`${activeVideo.title.replace(/[^a-z0-9-_]+/gi, "_")}.mp4`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 text-xs font-medium text-zinc-950 transition hover:bg-emerald-400"
              >
                <Download className="h-3.5 w-3.5" />
                Download MP4
              </a>
            ) : activeVideo?.status === "failed" ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => renderMutation.mutate(true)}
                className="gap-1.5 rounded-xl border-rose-500/40 text-rose-300"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Retry MP4
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!activeVideo || isRendering}
                onClick={() => renderMutation.mutate(false)}
                className="gap-1.5 rounded-xl"
              >
                {isRendering ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                {isRendering
                  ? `Exporting ${activeVideo?.progress ?? 0}%`
                  : "Export MP4"}
              </Button>
            )}

            {!hasCombinedVoice && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={ttsMutation.isPending}
                onClick={() => ttsMutation.mutate()}
                className="gap-1.5 rounded-xl text-xs text-muted-foreground hover:text-foreground"
              >
                {ttsMutation.isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Volume2 className="h-3.5 w-3.5" />
                )}
                {ttsMutation.isPending ? "Adding voice..." : "Sync Voice"}
              </Button>
            )}

            {dirty && activeVideo && (
              <Button
                type="button"
                size="sm"
                onClick={() => saveMutation.mutate(draftStoryboard)}
                disabled={saveMutation.isPending}
                className="gap-1.5 rounded-xl bg-amber-500 text-zinc-950 hover:bg-amber-400"
              >
                {saveMutation.isPending ? "Saving..." : "Apply Edits"}
              </Button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {claims.length > 0 && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setShowNotes((v) => !v)}
                className="gap-1.5 rounded-xl text-xs text-amber-300/90 hover:text-amber-300"
              >
                <AlertTriangle className="h-3.5 w-3.5" />
                {claims.length} Fact {claims.length === 1 ? "Note" : "Notes"}
              </Button>
            )}

            <Button
              type="button"
              size="sm"
              variant={showEditor ? "secondary" : "ghost"}
              onClick={() => setShowEditor((v) => !v)}
              className="gap-1.5 rounded-xl text-xs"
            >
              <PencilLine className="h-3.5 w-3.5" />
              Edit Scenes
              {showEditor ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </Button>
          </div>
        </div>

        {/* Minimal Export Progress Bar */}
        {isRendering && activeVideo && (
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
            <div
              className="h-full bg-amber-500 transition-all duration-300"
              style={{ width: `${Math.max(6, activeVideo.progress)}%` }}
            />
          </div>
        )}

        {/* Collapsible Fact Notes */}
        {showNotes && claims.length > 0 && (
          <div className="rounded-2xl border border-amber-500/25 bg-amber-500/5 px-4 py-3 text-xs text-muted-foreground">
            <ul className="space-y-1.5">
              {claims.map((c) => (
                <li key={c.id} className="flex items-baseline justify-between gap-3">
                  <span className="text-foreground">{c.claim}</span>
                  <span className="shrink-0 text-[11px] capitalize text-amber-300/80">
                    {c.confidence}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Collapsible Clean Scene Editor */}
        {showEditor && (
          <div className="grid grid-cols-1 gap-4 rounded-2xl border border-border/70 bg-card/40 p-4 md:grid-cols-12">
            <div className="space-y-1.5 md:col-span-5">
              {draftStoryboard.scenes.map((scene, idx) => {
                const isSelected = scene.id === activeScene?.id;
                return (
                  <div
                    key={scene.id}
                    onClick={() => setSelectedSceneId(scene.id)}
                    className={`flex cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-2 text-sm transition ${
                      isSelected
                        ? "border-amber-500/60 bg-amber-500/10"
                        : "border-border/50 bg-background/40 hover:border-border"
                    }`}
                  >
                    <span className="truncate font-medium">
                      {idx + 1}. {scene.title}
                    </span>
                    <div
                      className="flex shrink-0 items-center gap-0.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="h-6 w-6"
                        disabled={idx === 0}
                        onClick={() => moveScene(idx, -1)}
                      >
                        <ArrowUp className="h-3 w-3" />
                      </Button>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="h-6 w-6"
                        disabled={idx === draftStoryboard.scenes.length - 1}
                        onClick={() => moveScene(idx, 1)}
                      >
                        <ArrowDown className="h-3 w-3" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>

            {activeScene && (
              <div className="space-y-3 md:col-span-7">
                <div className="flex items-center justify-between gap-2">
                  <input
                    type="text"
                    value={activeScene.title}
                    onChange={(e) =>
                      updateSceneField(activeScene.id, { title: e.target.value })
                    }
                    className="flex-1 rounded-xl border border-border/70 bg-background/80 px-3 py-1.5 text-sm font-medium outline-none focus:border-amber-500/50"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={!activeVideo || regenSceneMutation.isPending}
                    onClick={() =>
                      regenSceneMutation.mutate({ sceneId: activeScene.id })
                    }
                    className="shrink-0 gap-1.5 rounded-xl text-xs"
                  >
                    {regenSceneMutation.isPending ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5" />
                    )}
                    Redo Scene
                  </Button>
                </div>

                <textarea
                  rows={3}
                  value={activeScene.narration}
                  onChange={(e) =>
                    updateSceneField(activeScene.id, { narration: e.target.value })
                  }
                  placeholder="Scene voiceover script..."
                  className="w-full rounded-xl border border-border/70 bg-background/80 px-3 py-2 text-sm outline-none focus:border-amber-500/50"
                />
              </div>
            )}
          </div>
        )}
      </div>

      {/* Compact Recent Videos Strip */}
      {historyQuery.data?.items && historyQuery.data.items.length > 0 && (
        <div className="flex flex-col gap-2 pt-2">
          <div className="text-xs font-medium text-muted-foreground">Recent</div>
          <div className="flex flex-wrap gap-2">
            {historyQuery.data.items.slice(0, 6).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveVideo(item);
                  setDraftStoryboard(item.storyboard);
                  setSelectedSceneId(item.storyboard.scenes[0]?.id ?? "");
                  setDirty(false);
                  setSavedLibraryId(null);
                }}
                className={`rounded-xl border px-3 py-1.5 text-xs transition ${
                  activeVideo?.id === item.id
                    ? "border-amber-500/60 bg-amber-500/10 text-foreground"
                    : "border-border/60 bg-card/40 text-muted-foreground hover:text-foreground"
                }`}
              >
                {item.title}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
