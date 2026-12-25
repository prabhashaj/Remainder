import { useMutation } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  ChevronDown,
  ChevronUp,
  Clock,
  Layers,
  Play,
  Sparkles,
  Trash2,
  Video,
} from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { StudioVideoPlayer } from "@/components/studio-video-player";
import { Button } from "@/components/ui/button";
import { generateStudioVideo } from "@/lib/course-reel.functions";
import { normalizeStudioVideoProps, type StudioVideoProps } from "@/lib/course-reel-schema";

export const Route = createFileRoute("/_authenticated/videos")({
  head: () => ({
    meta: [
      { title: "Videos Studio — Remispace" },
      {
        name: "description",
        content:
          "Generate interactive animated explainer videos for any concept, topic, or study note.",
      },
      { property: "og:title", content: "Videos Studio — Remispace" },
      {
        property: "og:description",
        content: "Turn any learning topic into a custom animated visual explainer.",
      },
    ],
  }),
  component: VideosStudioPage,
});

type DepthPreset = "intuition" | "deep_dive" | "exam_prep";

type SavedStudioVideo = {
  id: string;
  topic: string;
  depth: DepthPreset;
  createdAt: string;
  props: StudioVideoProps;
};

const STUDIO_HISTORY_KEY = "remispace:studio-videos:v1";

const DEPTH_OPTIONS: Array<{ value: DepthPreset; label: string; hint: string }> = [
  { value: "intuition", label: "Intuition First", hint: "Mental models & clear visual flow" },
  { value: "deep_dive", label: "Deep Architecture", hint: "Internals, bottlenecks & tradeoffs" },
  { value: "exam_prep", label: "Exam & Interview", hint: "Key distinctions & crisp recall" },
];

const QUICK_PROMPTS = [
  "K-Means Clustering Intuition",
  "How Transformer Attention Works",
  "LSM Trees vs B-Trees",
  "Gradient Descent & Loss Valleys",
] as const;

function readSavedVideos(): SavedStudioVideo[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STUDIO_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid: SavedStudioVideo[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== "object") continue;
      const rec = item as Partial<SavedStudioVideo>;
      const normalized = normalizeStudioVideoProps(rec.props, rec.topic || "Explainer");
      if (!normalized || !rec.id || !rec.topic) continue;
      valid.push({
        id: rec.id,
        topic: rec.topic,
        depth: rec.depth ?? "intuition",
        createdAt: rec.createdAt ?? new Date().toISOString(),
        props: normalized,
      });
    }
    return valid;
  } catch {
    return [];
  }
}

function writeSavedVideos(items: SavedStudioVideo[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STUDIO_HISTORY_KEY, JSON.stringify(items.slice(0, 12)));
  } catch {
    // Ignore quota limits
  }
}

function VideosStudioPage() {
  const runGenerateVideo = useServerFn(generateStudioVideo);

  const [topic, setTopic] = useState("");
  const [focus, setFocus] = useState("");
  const [notes, setNotes] = useState("");
  const [depth, setDepth] = useState<DepthPreset>("intuition");
  const [showAdvanced, setShowAdvanced] = useState(false);

  const [savedVideos, setSavedVideos] = useState<SavedStudioVideo[]>([]);
  const [activeVideo, setActiveVideo] = useState<SavedStudioVideo | null>(null);

  useEffect(() => {
    const loaded = readSavedVideos();
    setSavedVideos(loaded);
    if (loaded.length > 0 && loaded[0]) {
      setActiveVideo(loaded[0]);
    }
  }, []);

  const generate = useMutation({
    mutationFn: async (opts: {
      topic: string;
      focus?: string;
      depth: DepthPreset;
      notes?: string;
      force?: boolean;
    }) => {
      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("Generation timed out. Please try again.")), 30000),
      );
      const res = await Promise.race([
        runGenerateVideo({
          data: {
            topic: opts.topic,
            depth: opts.depth,
            ...(opts.focus?.trim() ? { focus: opts.focus.trim() } : {}),
            ...(opts.notes?.trim() ? { notes: opts.notes.trim() } : {}),
            force: opts.force ?? false,
          },
        }),
        timeoutPromise,
      ]);

      if (!res.success || !res.reel) {
        throw new Error(res.error || "Could not generate video for this topic.");
      }
      const normalized = normalizeStudioVideoProps(res.reel, opts.topic) ?? res.reel;
      return { props: normalized, opts };
    },
    onSuccess: ({ props, opts }) => {
      const entry: SavedStudioVideo = {
        id: `${Date.now()}`,
        topic: opts.topic.trim(),
        depth: opts.depth,
        createdAt: new Date().toISOString(),
        props,
      };
      setActiveVideo(entry);
      setSavedVideos((prev) => {
        const filtered = prev.filter(
          (v) =>
            !(
              v.topic.toLowerCase() === entry.topic.toLowerCase() &&
              v.depth === entry.depth
            ),
        );
        const next = [entry, ...filtered].slice(0, 12);
        writeSavedVideos(next);
        return next;
      });
      toast.success("Video ready to watch!");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to generate video.");
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTopic = topic.trim();
    if (cleanTopic.length < 2) {
      toast.error("Enter a topic or concept to generate a video.");
      return;
    }
    generate.mutate({ topic: cleanTopic, focus, depth, notes, force: false });
  };

  const handleDeleteSaved = (id: string) => {
    setSavedVideos((prev) => {
      const next = prev.filter((v) => v.id !== id);
      writeSavedVideos(next);
      if (activeVideo?.id === id) {
        setActiveVideo(next[0] ?? null);
      }
      return next;
    });
  };

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-28 pt-6 sm:px-8 sm:pt-8 space-y-8">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
            <Video className="size-3.5" />
            <span>Motion Studio</span>
          </div>
          <h1 className="mt-3 font-display text-2xl sm:text-3xl font-bold tracking-tight">
            Concept Video Studio
          </h1>
          <p className="mt-1 text-sm text-muted-foreground max-w-2xl">
            Enter any educational topic, technical system, or study notes to create a bespoke,
            animated 16:9 visual explainer with synced narration.
          </p>
        </div>
      </div>

      {/* Input & Configuration Panel */}
      <form
        onSubmit={handleSubmit}
        className="rounded-3xl border border-border/80 bg-card/75 p-5 sm:p-6 shadow-soft backdrop-blur-sm space-y-4"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <input
            type="text"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="What concept do you want turned into an animated video?"
            className="h-11 flex-1 rounded-2xl border border-border/80 bg-background px-4 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary/60 focus:outline-none"
          />
          <Button
            type="submit"
            disabled={generate.isPending || topic.trim().length < 2}
            className="press h-11 gap-2 rounded-2xl px-6 font-semibold shrink-0"
          >
            <Sparkles className={`size-4 ${generate.isPending ? "animate-pulse" : ""}`} />
            <span>{generate.isPending ? "Generating…" : "Generate Video"}</span>
          </Button>
        </div>

        {/* Style / Depth Presets */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            {DEPTH_OPTIONS.map((opt) => {
              const selected = depth === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setDepth(opt.value)}
                  className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition-all cursor-pointer ${
                    selected
                      ? "border-primary/50 bg-primary/15 text-primary shadow-xs"
                      : "border-border/70 bg-background/60 text-muted-foreground hover:text-foreground"
                  }`}
                  title={opt.hint}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
          >
            <span>{showAdvanced ? "Hide notes & angle" : "Add notes or focus angle"}</span>
            {showAdvanced ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
          </button>
        </div>

        {showAdvanced && (
          <div className="grid gap-3 pt-2 border-t border-border/50 sm:grid-cols-2">
            <div>
              <label className="text-xs font-medium text-muted-foreground">
                Focus angle (optional)
              </label>
              <input
                type="text"
                value={focus}
                onChange={(e) => setFocus(e.target.value)}
                placeholder="e.g. Compare tradeoffs vs alternatives"
                className="mt-1.5 h-10 w-full rounded-xl border border-border/80 bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary/60 focus:outline-none"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground">
                Reference notes or syllabus points (optional)
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Paste key points, definitions, or questions you want visualized..."
                className="mt-1.5 w-full rounded-xl border border-border/80 bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary/60 focus:outline-none resize-none"
              />
            </div>
          </div>
        )}

        {/* Quick Topic Starters */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className="text-[11px] font-medium text-muted-foreground">Try:</span>
          {QUICK_PROMPTS.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => {
                setTopic(q);
                generate.mutate({ topic: q, focus, depth, notes, force: false });
              }}
              disabled={generate.isPending}
              className="rounded-lg border border-border/60 bg-background/50 px-2.5 py-1 text-xs text-muted-foreground hover:border-primary/40 hover:text-foreground transition-colors cursor-pointer disabled:opacity-50"
            >
              {q}
            </button>
          ))}
        </div>
      </form>

      {/* Main 16:9 Video Stage */}
      {generate.isPending ? (
        <section className="rounded-3xl border border-border/80 bg-zinc-950 p-4 shadow-lift">
          <div className="flex aspect-video w-full flex-col items-center justify-center text-center px-6">
            <div className="size-10 animate-spin rounded-full border-2 border-amber-400 border-t-transparent" />
            <p className="mt-4 font-display text-lg font-semibold text-zinc-100">
              {topic || "Generating Video"}
            </p>
            <p className="mt-1 text-xs sm:text-sm text-zinc-400">
              Researching concept and choreographing topic-adaptive visual simulations…
            </p>
          </div>
        </section>
      ) : activeVideo ? (
        <section className="rounded-3xl border border-border/80 bg-card/65 p-4 sm:p-6 shadow-soft">
          <StudioVideoPlayer
            videoProps={activeVideo.props}
            regenerating={generate.isPending}
            onRegenerate={() =>
              generate.mutate({
                topic: activeVideo.topic,
                focus,
                depth: activeVideo.depth,
                notes,
                force: true,
              })
            }
          />
        </section>
      ) : (
        <div className="rounded-3xl border border-dashed border-border/80 bg-card/40 px-6 py-16 text-center">
          <Play className="mx-auto size-8 text-primary/70" />
          <p className="mt-3 font-display text-base font-semibold text-foreground">
            Your stage is ready
          </p>
          <p className="mt-1 text-xs sm:text-sm text-muted-foreground">
            Enter a topic above or click one of the starter concepts to generate your first animated video.
          </p>
        </div>
      )}

      {/* Generated History Shelf */}
      {savedVideos.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-bold uppercase tracking-wide text-primary">
              Recent Studio Videos
            </h2>
            <span className="text-xs text-muted-foreground">{savedVideos.length} saved locally</span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {savedVideos.map((vid) => {
              const selected = activeVideo?.id === vid.id;
              const secs = Math.round(vid.props.totalDurationMs / 1000);
              return (
                <div
                  key={vid.id}
                  onClick={() => setActiveVideo(vid)}
                  className={`group flex cursor-pointer items-start justify-between gap-3 rounded-2xl border p-4 transition-all ${
                    selected
                      ? "border-primary/50 bg-primary/10 shadow-xs"
                      : "border-border/80 bg-card/70 hover:border-primary/35 hover:bg-card"
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-display text-sm font-semibold text-foreground">
                      {vid.props.title}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-muted-foreground">
                      {vid.topic}
                    </p>
                    <div className="mt-2.5 flex items-center gap-3 text-[11px] text-muted-foreground">
                      <span className="inline-flex items-center gap-1">
                        <Layers className="size-3 text-primary" />
                        {vid.props.scenes.length} chapters
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="size-3" />
                        {secs}s
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    aria-label="Delete saved video"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteSaved(vid.id);
                    }}
                    className="rounded-lg p-1.5 text-muted-foreground opacity-70 sm:opacity-0 transition-opacity hover:bg-destructive/10 hover:text-destructive group-hover:opacity-100"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
