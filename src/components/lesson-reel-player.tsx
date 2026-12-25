import { Player, type PlayerRef } from "@remotion/player";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Captions,
  Download,
  Maximize2,
  MessageSquarePlus,
  Minimize2,
  Pause,
  Play,
  RefreshCw,
  SkipForward,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { OPEN_REMI_DOCK_EVENT } from "@/components/remi-dock";
import { CourseExplainerVideo } from "@/components/remotion/CourseExplainerVideo";
import { Button } from "@/components/ui/button";
import {
  fetchLessonVideoStatus,
  generateLessonReel,
  requestRenderedLessonVideo,
} from "@/lib/course-reel.functions";
import {
  VIDEO_FPS,
  VIDEO_HEIGHT,
  VIDEO_WIDTH,
  normalizeStudioVideoProps,
  type StudioVideoProps,
} from "@/lib/course-reel-schema";
import { speechService, useSpeech } from "@/lib/speech-service";

const VIDEO_CACHE_PREFIX = "remispace:lesson-video:v5:";
const SPEED_OPTIONS = [0.85, 1, 1.25, 1.5] as const;

function readCachedVideoProps(itemId: string): StudioVideoProps | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(`${VIDEO_CACHE_PREFIX}${itemId}`);
    if (!raw) return null;
    return normalizeStudioVideoProps(JSON.parse(raw));
  } catch {
    return null;
  }
}

function writeCachedVideoProps(itemId: string, props: StudioVideoProps) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(`${VIDEO_CACHE_PREFIX}${itemId}`, JSON.stringify(props));
  } catch {
    // Ignore storage quota issues
  }
}

function formatTimecode(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function LessonReelPlayer({
  itemId,
  itemTitle,
  hasLessonContent,
}: {
  itemId: string;
  itemTitle: string;
  hasLessonContent: boolean;
}) {
  const qc = useQueryClient();
  const runGenerateReel = useServerFn(generateLessonReel);
  const runFetchVideoStatus = useServerFn(fetchLessonVideoStatus);
  const runRequestRenderedVideo = useServerFn(requestRenderedLessonVideo);
  const speech = useSpeech();

  const [mounted, setMounted] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [showCaptions, setShowCaptions] = useState(true);
  const [currentFrame, setCurrentFrame] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const frameWrapperRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<PlayerRef>(null);
  const queuedItemRef = useRef<string | null>(null);
  const lastSpokenSceneRef = useRef<number>(-1);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Reset playback cleanly when switching lessons
  useEffect(() => {
    speechService.stop();
    setIsPlaying(false);
    setCurrentFrame(0);
    lastSpokenSceneRef.current = -1;
  }, [itemId]);

  useEffect(() => {
    return () => {
      speechService.stop();
    };
  }, []);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement === frameWrapperRef.current));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  const fetchWithTimeout = useCallback(
    async (force: boolean): Promise<StudioVideoProps> => {
      if (!force) {
        const localHit = readCachedVideoProps(itemId);
        if (localHit) return localHit;
      }

      const timeoutPromise = new Promise<never>((_, reject) => {
        setTimeout(() => reject(new Error("Video preparation timed out. Tap Retry.")), 28000);
      });

      const res = await Promise.race([
        runGenerateReel({ data: { itemId, force } }),
        timeoutPromise,
      ]);

      if (!res.success || !res.reel) {
        throw new Error(res.error || "Could not prepare lesson video.");
      }

      const normalized = normalizeStudioVideoProps(res.reel, itemTitle) ?? res.reel;
      writeCachedVideoProps(itemId, normalized);
      return normalized;
    },
    [itemId, itemTitle, runGenerateReel],
  );

  const videoPropsQuery = useQuery({
    queryKey: ["lesson-3d-video", itemId],
    enabled: hasLessonContent,
    staleTime: Infinity,
    retry: 0,
    queryFn: () => fetchWithTimeout(false),
  });

  const renderedVideoQuery = useQuery({
    queryKey: ["lesson-rendered-video", itemId],
    enabled: hasLessonContent,
    queryFn: () => runFetchVideoStatus({ data: { itemId } }),
    refetchInterval: (query) => {
      const st = query.state.data?.status;
      return st === "queued" || st === "rendering" ? 5000 : false;
    },
  });

  // Queue background 1080p MP4 render automatically when needed
  useEffect(() => {
    if (!hasLessonContent) return;
    if (renderedVideoQuery.data?.status !== "none") return;
    if (queuedItemRef.current === itemId) return;
    queuedItemRef.current = itemId;
    void runRequestRenderedVideo({ data: { itemId, force: false } }).then(() => {
      void qc.invalidateQueries({ queryKey: ["lesson-rendered-video", itemId] });
    });
  }, [hasLessonContent, renderedVideoQuery.data?.status, itemId, runRequestRenderedVideo, qc]);

  const refreshMutation = useMutation({
    mutationFn: () => fetchWithTimeout(true),
    onSuccess: (newProps) => {
      qc.setQueryData(["lesson-3d-video", itemId], newProps);
      setCurrentFrame(0);
      lastSpokenSceneRef.current = -1;
      playerRef.current?.seekTo(0);
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Could not refresh video.");
    },
  });

  const videoProps = videoPropsQuery.data ?? null;
  const durationInFrames = useMemo(() => {
    if (!videoProps) return 90;
    return Math.max(90, Math.ceil((videoProps.totalDurationMs / 1000) * VIDEO_FPS));
  }, [videoProps]);

  const currentTimeMs = (currentFrame / VIDEO_FPS) * 1000;
  const activeSceneIndex = useMemo(() => {
    if (!videoProps || videoProps.scenes.length === 0) return 0;
    const idx = videoProps.scenes.findIndex(
      (s) => currentTimeMs >= s.startMs && currentTimeMs < s.startMs + s.durationMs,
    );
    return idx >= 0 ? idx : videoProps.scenes.length - 1;
  }, [videoProps, currentTimeMs]);

  const activeScene = videoProps?.scenes[activeSceneIndex] ?? null;

  // Bind Remotion <Player> frame/play/pause/ended listeners
  useEffect(() => {
    const player = playerRef.current;
    if (!player) return;

    const onFrameUpdate = (e: { detail: { frame: number } }) => {
      setCurrentFrame(e.detail.frame);
    };
    const onPlay = () => setIsPlaying(true);
    const onPause = () => {
      setIsPlaying(false);
      speechService.stop();
      lastSpokenSceneRef.current = -1;
    };
    const onEnded = () => {
      setIsPlaying(false);
      speechService.stop();
      lastSpokenSceneRef.current = -1;
    };

    player.addEventListener("frameupdate", onFrameUpdate);
    player.addEventListener("play", onPlay);
    player.addEventListener("pause", onPause);
    player.addEventListener("ended", onEnded);

    return () => {
      player.removeEventListener("frameupdate", onFrameUpdate);
      player.removeEventListener("play", onPlay);
      player.removeEventListener("pause", onPause);
      player.removeEventListener("ended", onEnded);
    };
  }, [videoProps, mounted]);

  // Trigger browser TTS cleanly whenever Remotion crosses into a new scene while playing
  useEffect(() => {
    if (!isPlaying || isMuted || !speech.isSupported || !activeScene) {
      if (!isPlaying || isMuted) {
        speechService.stop();
        lastSpokenSceneRef.current = -1;
      }
      return;
    }

    if (lastSpokenSceneRef.current === activeSceneIndex) return;
    lastSpokenSceneRef.current = activeSceneIndex;
    speechService.setRate(playbackRate);
    speechService.start(
      activeScene.narration,
      `remotion-${itemId}-${activeScene.id}-${activeSceneIndex}`,
    );
  }, [isPlaying, isMuted, speech.isSupported, activeScene, activeSceneIndex, playbackRate, itemId]);

  const togglePlay = () => {
    const player = playerRef.current;
    if (!player) return;
    if (isPlaying) {
      player.pause();
    } else {
      if (currentFrame >= durationInFrames - 2) {
        player.seekTo(0);
        setCurrentFrame(0);
      }
      lastSpokenSceneRef.current = -1;
      player.play();
    }
  };

  const handleSkipNextChapter = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!videoProps || !playerRef.current) return;
    const nextIdx = activeSceneIndex + 1;
    const targetScene = videoProps.scenes[nextIdx];
    if (!targetScene) return;
    const targetFrame = Math.round((targetScene.startMs / 1000) * VIDEO_FPS);
    speechService.stop();
    lastSpokenSceneRef.current = -1;
    playerRef.current.seekTo(targetFrame);
    setCurrentFrame(targetFrame);
  };

  const handleSeekBar = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (!playerRef.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const targetFrame = Math.round(ratio * Math.max(1, durationInFrames - 1));
    speechService.stop();
    lastSpokenSceneRef.current = -1;
    playerRef.current.seekTo(targetFrame);
    setCurrentFrame(targetFrame);
  };

  const handleCycleSpeed = (e: React.MouseEvent) => {
    e.stopPropagation();
    const idx = SPEED_OPTIONS.indexOf(playbackRate as (typeof SPEED_OPTIONS)[number]);
    const next = SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length] ?? 1;
    setPlaybackRate(next);
    speechService.setRate(next);
  };

  const handleToggleFullscreen = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const el = frameWrapperRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement === el) {
        await document.exitFullscreen();
      } else {
        await el.requestFullscreen();
      }
    } catch {
      // Fullscreen optional
    }
  };

  const handleAskRemi = (e: React.MouseEvent) => {
    e.stopPropagation();
    playerRef.current?.pause();
    speechService.stop();
    if (!videoProps || !activeScene) return;
    const promptText = `In "${videoProps.title}" (${activeScene.headline}): ${activeScene.subheadline || activeScene.narration} — explain this concept deeper.`;
    try {
      void navigator.clipboard?.writeText(promptText);
    } catch {
      // Optional
    }
    window.dispatchEvent(
      new CustomEvent(OPEN_REMI_DOCK_EVENT, { detail: { prompt: promptText } }),
    );
    toast.success("Opened Remi with this video moment.");
  };

  if (!hasLessonContent) return null;

  const renderedVideo = renderedVideoQuery.data;

  // Serve full pre-rendered 1080p MP4 if available
  if (renderedVideo?.status === "ready" && renderedVideo.videoUrl) {
    return (
      <section className="mt-6">
        <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-border/80 bg-black shadow-soft">
          <video
            src={renderedVideo.videoUrl}
            controls
            playsInline
            preload="metadata"
            className="h-full w-full object-contain bg-black"
          />
        </div>
        <div className="mt-3 flex items-center justify-between gap-4 border-b border-border/50 pb-4">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-semibold tracking-tight text-foreground truncate">
              {renderedVideo.title || itemTitle}
            </h2>
            <p className="text-xs text-muted-foreground">
              1080p HD Video
              {renderedVideo.durationSeconds
                ? ` · ${formatTimecode(renderedVideo.durationSeconds)}`
                : ""}
            </p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <Button
              asChild
              variant="ghost"
              size="icon-sm"
              title="Download MP4"
              aria-label="Download MP4"
              className="rounded-lg text-muted-foreground hover:text-foreground"
            >
              <a href={renderedVideo.videoUrl} download>
                <Download className="size-4" />
              </a>
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => {
                void runRequestRenderedVideo({ data: { itemId, force: true } }).then(() => {
                  void qc.invalidateQueries({ queryKey: ["lesson-rendered-video", itemId] });
                  toast.success("Re-queued 1080p video render.");
                });
              }}
              title="Re-render video"
              aria-label="Re-render video"
              className="rounded-lg text-muted-foreground hover:text-foreground"
            >
              <RefreshCw className="size-4" />
            </Button>
          </div>
        </div>
      </section>
    );
  }

  // Clean classic loading state
  if (!videoProps || !mounted) {
    const errorMsg = videoPropsQuery.isError
      ? videoPropsQuery.error instanceof Error
        ? videoPropsQuery.error.message
        : "Video unavailable right now."
      : null;

    return (
      <section className="mt-6">
        <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-border/80 bg-zinc-950 shadow-soft">
          <div className="flex h-full flex-col items-center justify-center px-6 text-center">
            {errorMsg ? (
              <>
                <p className="text-sm text-zinc-300">{errorMsg}</p>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => void videoPropsQuery.refetch()}
                  disabled={videoPropsQuery.isFetching}
                  className="mt-4 rounded-lg gap-1.5"
                >
                  <RefreshCw
                    className={`size-3.5 ${videoPropsQuery.isFetching ? "animate-spin" : ""}`}
                  />
                  Retry
                </Button>
              </>
            ) : (
              <>
                <div className="size-9 animate-spin rounded-full border-2 border-amber-400 border-t-transparent" />
                <p className="mt-4 font-display text-base font-medium text-zinc-100">
                  {itemTitle}
                </p>
                <p className="mt-1 text-xs text-zinc-400">Preparing 3D lesson video…</p>
              </>
            )}
          </div>
        </div>
      </section>
    );
  }

  const totalSec = Math.round(videoProps.totalDurationMs / 1000);
  const currentSec = Math.round(currentFrame / VIDEO_FPS);
  const progressPct = Math.min(
    100,
    Math.max(0, (currentFrame / Math.max(1, durationInFrames - 1)) * 100),
  );

  return (
    <section className="mt-6">
      {/* Classic 16:9 Remotion 3D Cinema Frame */}
      <div
        ref={frameWrapperRef}
        onClick={togglePlay}
        className={`group relative overflow-hidden bg-black select-none cursor-pointer ${
          isFullscreen
            ? "h-screen w-screen rounded-none"
            : "aspect-video w-full rounded-xl border border-border/80 shadow-soft"
        }`}
      >
        <Player
          ref={playerRef}
          component={CourseExplainerVideo}
          inputProps={{
            ...videoProps,
            showCaptions,
          }}
          durationInFrames={durationInFrames}
          fps={VIDEO_FPS}
          compositionWidth={VIDEO_WIDTH}
          compositionHeight={VIDEO_HEIGHT}
          playbackRate={playbackRate}
          controls={false}
          clickToPlay={false}
          style={{ width: "100%", height: "100%" }}
        />

        {/* Classic Clean Play Button Trigger (Translucent frosted disc only when paused) */}
        {!isPlaying && (
          <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-black/20 transition-opacity">
            <div className="flex size-14 sm:size-16 items-center justify-center rounded-full border border-white/25 bg-black/70 text-white backdrop-blur-md shadow-xl transition-transform group-hover:scale-105">
              <Play className="size-6 fill-current ml-0.5" />
            </div>
          </div>
        )}

        {/* Classic Sleek Bottom Transport Controls */}
        <div
          onClick={(e) => e.stopPropagation()}
          className={`absolute inset-x-0 bottom-0 z-30 flex flex-col gap-1.5 bg-gradient-to-t from-black/90 via-black/65 to-transparent px-4 pt-8 pb-2.5 transition-opacity duration-200 ${
            isPlaying ? "opacity-0 group-hover:opacity-100" : "opacity-100"
          }`}
        >
          {/* Thin Classic Scrubber Track */}
          <div
            onClick={handleSeekBar}
            role="slider"
            aria-label="Video progress"
            aria-valuemin={0}
            aria-valuemax={durationInFrames}
            aria-valuenow={currentFrame}
            className="group/bar flex h-3 cursor-pointer items-center"
          >
            <div className="h-1 w-full overflow-hidden rounded-full bg-white/25 transition-all group-hover/bar:h-1.5">
              <div
                className="h-full rounded-full bg-amber-400 transition-[width] duration-75"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          {/* Control Buttons */}
          <div className="flex items-center justify-between text-xs text-zinc-200">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={togglePlay}
                aria-label={isPlaying ? "Pause" : "Play"}
                className="flex size-8 items-center justify-center rounded-md hover:bg-white/15 transition-colors"
              >
                {isPlaying ? (
                  <Pause className="size-4 fill-current" />
                ) : (
                  <Play className="size-4 fill-current" />
                )}
              </button>

              <button
                type="button"
                onClick={handleSkipNextChapter}
                disabled={activeSceneIndex >= videoProps.scenes.length - 1}
                aria-label="Next chapter"
                className="flex size-8 items-center justify-center rounded-md hover:bg-white/15 disabled:opacity-40 transition-colors"
              >
                <SkipForward className="size-4" />
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsMuted((m) => !m);
                }}
                aria-label={isMuted ? "Unmute" : "Mute"}
                className="flex size-8 items-center justify-center rounded-md hover:bg-white/15 transition-colors"
              >
                {isMuted ? (
                  <VolumeX className="size-4 text-zinc-400" />
                ) : (
                  <Volume2 className="size-4 text-zinc-100" />
                )}
              </button>

              <span className="ml-1 font-mono text-[11px] tabular-nums text-zinc-300">
                {formatTimecode(currentSec)} / {formatTimecode(totalSec)}
              </span>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleAskRemi}
                title="Ask Remi about this concept"
                className="flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-medium text-zinc-200 hover:bg-white/15 transition-colors"
              >
                <MessageSquarePlus className="size-3.5 text-amber-400" />
                <span className="hidden sm:inline">Ask Remi</span>
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowCaptions((c) => !c);
                }}
                aria-label="Toggle captions"
                title="Captions"
                className={`flex size-7 items-center justify-center rounded-md transition-colors ${
                  showCaptions
                    ? "bg-white/20 text-amber-400"
                    : "text-zinc-400 hover:bg-white/15"
                }`}
              >
                <Captions className="size-4" />
              </button>

              <button
                type="button"
                onClick={handleCycleSpeed}
                title="Playback speed"
                className="h-7 rounded-md px-2 font-mono text-[11px] font-semibold text-zinc-200 hover:bg-white/15 transition-colors"
              >
                {playbackRate}x
              </button>

              <button
                type="button"
                onClick={handleToggleFullscreen}
                aria-label="Fullscreen"
                className="flex size-7 items-center justify-center rounded-md text-zinc-200 hover:bg-white/15 transition-colors"
              >
                {isFullscreen ? (
                  <Minimize2 className="size-4" />
                ) : (
                  <Maximize2 className="size-4" />
                )}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Classic Editorial Video Info Footer */}
      <div className="mt-3 flex items-center justify-between gap-4 border-b border-border/50 pb-4">
        <div className="min-w-0">
          <h2 className="font-display text-base sm:text-lg font-semibold tracking-tight text-foreground truncate">
            {videoProps.title}
          </h2>
          <p className="mt-0.5 text-xs sm:text-sm text-muted-foreground line-clamp-1">
            {videoProps.subtitle} · {videoProps.scenes.length} chapters
            {renderedVideo?.status === "rendering"
              ? " · Rendering 1080p MP4…"
              : ""}
          </p>
        </div>

        <Button
          variant="ghost"
          size="icon-sm"
          onClick={() => {
            playerRef.current?.pause();
            speechService.stop();
            refreshMutation.mutate();
          }}
          disabled={refreshMutation.isPending}
          title="Regenerate video"
          aria-label="Regenerate video"
          className="shrink-0 rounded-lg text-muted-foreground hover:text-foreground"
        >
          <RefreshCw
            className={`size-4 ${refreshMutation.isPending ? "animate-spin" : ""}`}
          />
        </Button>
      </div>
    </section>
  );
}
