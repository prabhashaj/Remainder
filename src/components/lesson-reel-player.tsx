import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight,
  Captions,
  CheckCircle2,
  ChevronRight,
  Download,
  HelpCircle,
  Maximize2,
  MessageSquarePlus,
  Minimize2,
  Pause,
  Play,
  RefreshCw,
  SkipForward,
  Volume2,
  VolumeX,
  XCircle,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { OPEN_REMI_DOCK_EVENT } from "@/components/remi-dock";
import {
  RealisticSceneObject,
  StudioInstructorPip,
} from "@/components/reel-visuals";
import { SpeechHighlightRegion } from "@/components/speech-highlight-region";
import { Button } from "@/components/ui/button";
import {
  fetchLessonVideoStatus,
  generateLessonReel,
  requestRenderedLessonVideo,
} from "@/lib/course-reel.functions";
import {
  estimateSceneDuration,
  normalizeLessonReel,
  type LessonReel,
  type ReelScene,
} from "@/lib/course-reel-schema";
import { speechService, useSpeech } from "@/lib/speech-service";

const REEL_STORAGE_PREFIX = "remispace:lesson-reel:v2:";
const SPEED_OPTIONS = [0.85, 1, 1.25, 1.5] as const;

function readCachedReel(itemId: string): LessonReel | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(`${REEL_STORAGE_PREFIX}${itemId}`);
    if (!raw) return null;
    return normalizeLessonReel(JSON.parse(raw));
  } catch {
    return null;
  }
}

function writeCachedReel(itemId: string, reel: LessonReel) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(`${REEL_STORAGE_PREFIX}${itemId}`, JSON.stringify(reel));
  } catch {
    // Ignore storage quota errors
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
  const queuedItemRef = useRef<string | null>(null);

  const [sceneIndex, setSceneIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [hasStartedOnce, setHasStartedOnce] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [showCaptions, setShowCaptions] = useState(true);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [beatOverride, setBeatOverride] = useState<number | null>(null);
  const [checkpointAnswer, setCheckpointAnswer] = useState<Record<string, number>>({});
  const [isTheaterFullscreen, setIsTheaterFullscreen] = useState(false);

  const playerFrameRef = useRef<HTMLDivElement>(null);
  const advanceTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Reset player state when switching lessons
  useEffect(() => {
    speechService.stop();
    if (advanceTimeoutRef.current) clearTimeout(advanceTimeoutRef.current);
    setSceneIndex(0);
    setIsPlaying(false);
    setHasStartedOnce(false);
    setElapsedSec(0);
    setBeatOverride(null);
    setCheckpointAnswer({});
  }, [itemId]);

  const stopAllPlayback = useCallback(() => {
    if (advanceTimeoutRef.current) {
      clearTimeout(advanceTimeoutRef.current);
      advanceTimeoutRef.current = null;
    }
    speechService.stop();
    setIsPlaying(false);
  }, []);

  useEffect(() => {
    return () => {
      if (advanceTimeoutRef.current) clearTimeout(advanceTimeoutRef.current);
      speechService.stop();
    };
  }, []);

  // Sync native browser fullscreen exit
  useEffect(() => {
    const onFsChange = () => {
      setIsTheaterFullscreen(Boolean(document.fullscreenElement === playerFrameRef.current));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  const fetchWithTimeout = useCallback(
    async (force: boolean): Promise<LessonReel> => {
      if (!force) {
        const localHit = readCachedReel(itemId);
        if (localHit) return localHit;
      }

      const timeoutPromise = new Promise<never>((_, reject) => {
        setTimeout(() => reject(new Error("Video generation timed out. Tap Retry.")), 28000);
      });

      const res = await Promise.race([
        runGenerateReel({ data: { itemId, force } }),
        timeoutPromise,
      ]);

      if (!res.success || !res.reel) {
        throw new Error(res.error || "Could not prepare lesson video.");
      }

      const normalized = normalizeLessonReel(res.reel) ?? res.reel;
      writeCachedReel(itemId, normalized);
      return normalized;
    },
    [itemId, runGenerateReel],
  );

  const reelQuery = useQuery({
    queryKey: ["lesson-reel", itemId],
    enabled: hasLessonContent,
    staleTime: Infinity,
    retry: 0,
    queryFn: () => fetchWithTimeout(false),
  });

  // Check for rendered 1920x1080 MP4 in Supabase Storage and poll while rendering
  const renderedVideoQuery = useQuery({
    queryKey: ["lesson-rendered-video", itemId],
    enabled: hasLessonContent,
    queryFn: () => runFetchVideoStatus({ data: { itemId } }),
    refetchInterval: (query) => {
      const st = query.state.data?.status;
      return st === "queued" || st === "rendering" ? 5000 : false;
    },
  });

  // Automatically queue a 1080p Remotion MP4 render job once when lesson content is available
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
    mutationFn: (opts: { force: boolean; autoStart?: boolean }) => fetchWithTimeout(opts.force),
    onSuccess: (newReel, variables) => {
      qc.setQueryData(["lesson-reel", itemId], newReel);
      setSceneIndex(0);
      setElapsedSec(0);
      setBeatOverride(null);
      setCheckpointAnswer({});
      if (variables.autoStart) {
        setHasStartedOnce(true);
        setIsPlaying(true);
      }
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Could not refresh video.");
    },
  });

  const reel = reelQuery.data ?? null;
  const generationError = reelQuery.isError
    ? reelQuery.error instanceof Error
      ? reelQuery.error.message
      : "Video is temporarily unavailable."
    : null;

  const scenes = reel?.scenes ?? [];
  const currentScene = scenes[sceneIndex] ?? null;

  const sceneDurations = useMemo(
    () => scenes.map((s) => estimateSceneDuration(s)),
    [scenes],
  );
  const totalDuration = useMemo(
    () => sceneDurations.reduce((sum, d) => sum + d, 0),
    [sceneDurations],
  );
  const elapsedBeforeCurrentScene = useMemo(
    () => sceneDurations.slice(0, sceneIndex).reduce((sum, d) => sum + d, 0),
    [sceneDurations, sceneIndex],
  );
  const sceneDuration = sceneDurations[sceneIndex] ?? 10;
  const globalElapsed = Math.min(totalDuration, elapsedBeforeCurrentScene + elapsedSec);

  const beatCount = useMemo(() => {
    if (!currentScene) return 1;
    if (currentScene.kind === "concept_steps") return Math.max(1, currentScene.steps?.length ?? 1);
    if (currentScene.kind === "visual_story") return Math.max(1, currentScene.callouts?.length ?? 1);
    if (currentScene.kind === "code_walkthrough") return Math.max(1, currentScene.focusBeats?.length ?? 1);
    if (currentScene.kind === "diagram_flow") return Math.max(1, currentScene.nodes?.length ?? 1);
    if (currentScene.kind === "split_compare") return Math.max(1, currentScene.rows?.length ?? 1);
    if (currentScene.kind === "title_hook") return Math.max(1, currentScene.highlights?.length ?? 1);
    return 1;
  }, [currentScene]);

  const activeBeat = useMemo(() => {
    if (beatOverride !== null) return Math.min(beatCount - 1, Math.max(0, beatOverride));
    const ratio = Math.min(0.999, Math.max(0, elapsedSec / Math.max(1, sceneDuration)));
    return Math.min(beatCount - 1, Math.floor(ratio * beatCount));
  }, [beatOverride, beatCount, elapsedSec, sceneDuration]);

  const goToScene = useCallback(
    (nextIdx: number, keepPlaying?: boolean) => {
      if (!reel || nextIdx < 0 || nextIdx >= reel.scenes.length) {
        stopAllPlayback();
        return;
      }
      if (advanceTimeoutRef.current) {
        clearTimeout(advanceTimeoutRef.current);
        advanceTimeoutRef.current = null;
      }
      speechService.stop();
      setSceneIndex(nextIdx);
      setElapsedSec(0);
      setBeatOverride(null);
      if (typeof keepPlaying === "boolean") {
        setIsPlaying(keepPlaying);
        if (keepPlaying) setHasStartedOnce(true);
      }
    },
    [reel, stopAllPlayback],
  );

  // Auto-pause at checkpoint scenes
  useEffect(() => {
    if (!currentScene) return;
    if (currentScene.kind === "checkpoint_pause" && isPlaying) {
      speechService.stop();
      setIsPlaying(false);
    }
  }, [currentScene, isPlaying]);

  // Narration audio playback synced to scene progression
  useEffect(() => {
    if (!currentScene || !isPlaying) return;
    if (currentScene.kind === "checkpoint_pause") return;

    if (isMuted || !speech.isSupported) {
      speechService.stop();
      return;
    }

    speechService.setRate(playbackRate);
    const speechId = `reel-${itemId}-${currentScene.id}-${sceneIndex}`;

    speechService.start(currentScene.narration, speechId, () => {
      advanceTimeoutRef.current = setTimeout(() => {
        if (sceneIndex + 1 < scenes.length) {
          setSceneIndex((prev) => prev + 1);
          setElapsedSec(0);
          setBeatOverride(null);
        } else {
          setIsPlaying(false);
          setElapsedSec(sceneDuration);
        }
      }, 260);
    });

    return () => {
      if (advanceTimeoutRef.current) {
        clearTimeout(advanceTimeoutRef.current);
        advanceTimeoutRef.current = null;
      }
    };
  }, [
    currentScene,
    isPlaying,
    isMuted,
    playbackRate,
    itemId,
    sceneIndex,
    scenes.length,
    sceneDuration,
    speech.isSupported,
  ]);

  // Timeline clock + silent fallback auto-advance
  useEffect(() => {
    if (!isPlaying || !currentScene) return;
    if (currentScene.kind === "checkpoint_pause") return;

    const tickMs = 200;
    const timer = setInterval(() => {
      setElapsedSec((prev) => {
        const next = prev + (tickMs / 1000) * playbackRate;
        const shouldTimerAdvance = isMuted || !speech.isSupported;
        if (shouldTimerAdvance && next >= sceneDuration) {
          if (sceneIndex + 1 < scenes.length) {
            setSceneIndex((i) => i + 1);
            setBeatOverride(null);
            return 0;
          }
          setIsPlaying(false);
          return sceneDuration;
        }
        return Math.min(sceneDuration, next);
      });
    }, tickMs);

    return () => clearInterval(timer);
  }, [
    isPlaying,
    currentScene,
    playbackRate,
    isMuted,
    speech.isSupported,
    sceneDuration,
    sceneIndex,
    scenes.length,
  ]);

  const togglePlay = () => {
    if (!currentScene) return;
    if (isPlaying) {
      speechService.stop();
      setIsPlaying(false);
      return;
    }
    setHasStartedOnce(true);
    if (sceneIndex >= scenes.length - 1 && elapsedSec >= sceneDuration - 0.3) {
      goToScene(0, true);
      return;
    }
    setBeatOverride(null);
    setIsPlaying(true);
  };

  const handleToggleMute = (e: React.MouseEvent) => {
    e.stopPropagation();
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    if (nextMuted) speechService.stop();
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
    const el = playerFrameRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement === el) {
        await document.exitFullscreen();
      } else {
        await el.requestFullscreen();
      }
    } catch {
      // Fallback if fullscreen API is blocked
    }
  };

  const handleSeekTimeline = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (!totalDuration || scenes.length === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const targetTime = ratio * totalDuration;

    let accumulated = 0;
    for (let i = 0; i < scenes.length; i++) {
      const dur = sceneDurations[i] ?? 10;
      if (targetTime <= accumulated + dur || i === scenes.length - 1) {
        goToScene(i, isPlaying || hasStartedOnce);
        return;
      }
      accumulated += dur;
    }
  };

  const handleAskRemi = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!currentScene || !reel) return;
    stopAllPlayback();
    const promptText = `In "${reel.title}" (${currentScene.title}): ${currentScene.keyTakeaway} — explain this part clearly.`;
    try {
      void navigator.clipboard?.writeText(promptText);
    } catch {
      // Clipboard optional
    }
    window.dispatchEvent(
      new CustomEvent(OPEN_REMI_DOCK_EVENT, { detail: { prompt: promptText } }),
    );
    toast.success("Opened Remi with this video moment.");
  };

  if (!hasLessonContent) return null;

  const renderedVideo = renderedVideoQuery.data;

  // Serve the full 1920x1080 rendered MP4 directly like YouTube when ready
  if (renderedVideo?.status === "ready" && renderedVideo.videoUrl) {
    return (
      <section className="mt-7">
        <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-white/10 bg-black shadow-[0_24px_60px_-20px_rgba(0,0,0,0.8)]">
          <video
            src={renderedVideo.videoUrl}
            controls
            playsInline
            preload="metadata"
            className="h-full w-full object-contain bg-black"
          />
        </div>
        <div className="mt-3 flex items-start justify-between gap-3 px-1">
          <div className="min-w-0">
            <h2 className="font-display text-base sm:text-lg font-bold tracking-tight text-foreground truncate">
              {renderedVideo.title || itemTitle}
            </h2>
            <p className="text-xs sm:text-sm text-muted-foreground">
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
              className="rounded-xl text-muted-foreground hover:text-foreground"
            >
              <a href={renderedVideo.videoUrl} download>
                <Download className="size-3.5" />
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
              title="Re-render 1080p video"
              aria-label="Re-render 1080p video"
              className="rounded-xl text-muted-foreground hover:text-foreground"
            >
              <RefreshCw className="size-3.5" />
            </Button>
          </div>
        </div>
      </section>
    );
  }

  // YouTube-style Preparing / Buffering Video Frame
  if (!reel) {
    return (
      <section className="mt-7">
        <div className="relative aspect-[16/10] sm:aspect-video w-full overflow-hidden rounded-2xl border border-border/80 bg-zinc-950 shadow-[0_24px_60px_-24px_rgba(0,0,0,0.8)]">
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-[radial-gradient(circle_at_50%_35%,rgba(245,158,11,0.16),transparent_65%)]"
          />
          <div className="relative z-10 flex h-full flex-col items-center justify-center px-6 text-center">
            {generationError ? (
              <>
                <p className="text-sm font-medium text-zinc-200">{generationError}</p>
                <Button
                  size="sm"
                  onClick={() => void reelQuery.refetch()}
                  disabled={reelQuery.isFetching}
                  className="press mt-4 rounded-full gap-1.5"
                >
                  <RefreshCw className={`size-3.5 ${reelQuery.isFetching ? "animate-spin" : ""}`} />
                  Retry Video
                </Button>
              </>
            ) : (
              <>
                <div className="flex size-14 items-center justify-center rounded-full border border-amber-400/30 bg-amber-400/10">
                  <div className="size-7 animate-spin rounded-full border-2 border-amber-400 border-t-transparent" />
                </div>
                <p className="mt-4 font-display text-base sm:text-lg font-semibold text-white">
                  {itemTitle}
                </p>
                <p className="mt-1 text-xs sm:text-sm text-zinc-400">
                  Preparing lesson video…
                </p>
              </>
            )}
          </div>
        </div>
      </section>
    );
  }

  const totalProgressPct =
    totalDuration > 0 ? Math.min(100, Math.max(0, (globalElapsed / totalDuration) * 100)) : 0;
  const isSpeakingNow = isPlaying && !isMuted && currentScene?.kind !== "checkpoint_pause";
  const isCheckpoint = currentScene?.kind === "checkpoint_pause";

  return (
    <section className="mt-7">
      {/* YouTube-Style 16:9 Cinema Frame */}
      <div
        ref={playerFrameRef}
        onClick={() => {
          if (!isCheckpoint) togglePlay();
        }}
        className={`group relative flex flex-col justify-between overflow-hidden bg-zinc-950 text-white select-none ${
          isTheaterFullscreen
            ? "h-screen w-screen rounded-none"
            : "aspect-[16/10] sm:aspect-video w-full rounded-2xl border border-white/10 shadow-[0_24px_60px_-20px_rgba(0,0,0,0.8)]"
        } ${!isCheckpoint ? "cursor-pointer" : ""}`}
      >
        {/* Scene Visual Backdrop: Real Photography with Ken Burns Motion */}
        <AnimatePresence mode="wait">
          {currentScene?.imageUrl ? (
            <motion.img
              key={`bg-${currentScene.id}-${currentScene.imageUrl}`}
              src={currentScene.imageUrl}
              alt={currentScene.title}
              initial={{ opacity: 0, scale: 1.01 }}
              animate={{ opacity: 0.34, scale: isPlaying ? 1.08 : 1.02 }}
              exit={{ opacity: 0 }}
              transition={{
                opacity: { duration: 0.5 },
                scale: { duration: sceneDuration, ease: "linear" },
              }}
              className="pointer-events-none absolute inset-0 h-full w-full object-cover"
            />
          ) : (
            <motion.div
              key={`bg-grad-${currentScene?.id ?? "none"}`}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_60%_25%,rgba(245,158,11,0.14),transparent_60%)]"
            />
          )}
        </AnimatePresence>

        {/* Cinematic Dark Scrim for crisp contrast over photography */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-b from-zinc-950/75 via-zinc-950/60 to-zinc-950/95"
        />

        {/* Subtle Top Chapter Pill */}
        {currentScene && (
          <div className="relative z-10 flex items-center justify-between px-4 pt-3 sm:px-6 sm:pt-4">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/45 px-2.5 py-0.5 text-[11px] font-medium text-amber-300 backdrop-blur-md">
              <span className="size-1.5 rounded-full bg-amber-400" />
              {currentScene.badge} · {sceneIndex + 1}/{scenes.length}
            </span>

            {beatCount > 1 && (
              <div
                className="flex items-center gap-1"
                onClick={(e) => e.stopPropagation()}
              >
                {Array.from({ length: beatCount }).map((_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setBeatOverride(idx)}
                    aria-label={`Beat ${idx + 1}`}
                    className={`h-1.5 rounded-full transition-all ${
                      idx === activeBeat
                        ? "w-5 bg-amber-400"
                        : idx < activeBeat
                          ? "w-2 bg-amber-400/50"
                          : "w-2 bg-white/25 hover:bg-white/45"
                    }`}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {/* Main Active Stage */}
        <div className="relative z-10 flex flex-1 items-center justify-center px-4 py-2 sm:px-8 overflow-y-auto">
          <AnimatePresence mode="wait">
            {currentScene && (
              <motion.div
                key={currentScene.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.28, ease: "easeOut" }}
                className="w-full"
              >
                <SceneRenderer
                  scene={currentScene}
                  activeBeat={activeBeat}
                  onSelectBeat={(idx) => setBeatOverride(idx)}
                  selectedOption={checkpointAnswer[currentScene.id]}
                  onSelectOption={(optIdx) =>
                    setCheckpointAnswer((prev) => ({ ...prev, [currentScene.id]: optIdx }))
                  }
                  onContinueCheckpoint={() => goToScene(sceneIndex + 1, true)}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Center YouTube Play Overlay when paused/unstarted */}
        {!isPlaying && !isCheckpoint && (
          <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              className="flex size-14 sm:size-16 items-center justify-center rounded-full bg-amber-500/95 text-zinc-950 shadow-[0_12px_40px_rgba(245,158,11,0.5)] backdrop-blur-md transition-transform group-hover:scale-105"
            >
              <Play className="size-6 sm:size-7 fill-current ml-0.5" />
            </motion.div>
          </div>
        )}

        {/* Bottom Area: PiP Host + Subtitles + YouTube Controls */}
        <div className="relative z-20 flex flex-col gap-2 px-3 pb-2.5 sm:px-5 sm:pb-3.5">
          {/* Instructor PiP + Captions Row */}
          <div className="flex items-end justify-between gap-3">
            <StudioInstructorPip isSpeaking={isSpeakingNow} className="hidden sm:flex" />

            {currentScene && showCaptions && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="mx-auto max-w-2xl rounded-xl border border-white/12 bg-black/75 px-3.5 py-2 text-center backdrop-blur-md shadow-md"
              >
                {isPlaying && !isMuted && speech.isSupported ? (
                  <SpeechHighlightRegion speechId={`reel-${itemId}-${currentScene.id}-${sceneIndex}`}>
                    <p className="font-serif text-xs sm:text-sm leading-snug text-zinc-100">
                      {currentScene.narration}
                    </p>
                  </SpeechHighlightRegion>
                ) : (
                  <p className="font-serif text-xs sm:text-sm leading-snug text-zinc-100">
                    {currentScene.keyTakeaway}
                  </p>
                )}
              </div>
            )}

            <div className="hidden sm:block w-24" />
          </div>

          {/* Scrubbable Chapter Timeline */}
          <div
            onClick={handleSeekTimeline}
            role="slider"
            aria-label="Video timeline"
            aria-valuemin={0}
            aria-valuemax={totalDuration}
            aria-valuenow={Math.round(globalElapsed)}
            className="group/bar relative flex h-3 cursor-pointer items-center"
          >
            <div className="relative h-1 w-full overflow-hidden rounded-full bg-white/25 transition-all group-hover/bar:h-1.5">
              <div
                className="h-full rounded-full bg-amber-400 transition-all duration-150"
                style={{ width: `${totalProgressPct}%` }}
              />
            </div>
          </div>

          {/* Bottom Control Row */}
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex items-center justify-between gap-2 text-xs text-zinc-200"
          >
            <div className="flex items-center gap-1 sm:gap-2">
              <button
                type="button"
                onClick={togglePlay}
                aria-label={isPlaying ? "Pause video" : "Play video"}
                className="flex size-8 items-center justify-center rounded-lg hover:bg-white/10 transition-colors"
              >
                {isPlaying ? <Pause className="size-4 fill-current" /> : <Play className="size-4 fill-current" />}
              </button>

              <button
                type="button"
                onClick={() => goToScene(sceneIndex + 1, isPlaying)}
                disabled={sceneIndex >= scenes.length - 1}
                aria-label="Next chapter"
                className="flex size-8 items-center justify-center rounded-lg hover:bg-white/10 disabled:opacity-40 transition-colors"
              >
                <SkipForward className="size-4" />
              </button>

              <button
                type="button"
                onClick={handleToggleMute}
                aria-label={isMuted ? "Unmute narration" : "Mute narration"}
                className="flex size-8 items-center justify-center rounded-lg hover:bg-white/10 transition-colors"
              >
                {isMuted ? <VolumeX className="size-4 text-zinc-400" /> : <Volume2 className="size-4 text-amber-400" />}
              </button>

              <span className="ml-1 font-mono text-[11px] tabular-nums text-zinc-300">
                {formatTimecode(globalElapsed)} / {formatTimecode(totalDuration)}
              </span>
            </div>

            <div className="flex items-center gap-1 sm:gap-1.5">
              <button
                type="button"
                onClick={handleAskRemi}
                title="Ask Remi about this moment"
                className="flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-medium text-zinc-300 hover:bg-white/10 hover:text-white transition-colors"
              >
                <MessageSquarePlus className="size-3.5 text-amber-400" />
                <span className="hidden md:inline">Ask Remi</span>
              </button>

              <button
                type="button"
                onClick={() => setShowCaptions((c) => !c)}
                aria-label="Toggle captions"
                title="Captions"
                className={`flex size-7 items-center justify-center rounded-lg transition-colors ${
                  showCaptions ? "bg-white/15 text-amber-400" : "text-zinc-400 hover:bg-white/10"
                }`}
              >
                <Captions className="size-4" />
              </button>

              <button
                type="button"
                onClick={handleCycleSpeed}
                title="Playback speed"
                className="h-7 rounded-lg px-2 font-mono text-[11px] font-semibold text-zinc-200 hover:bg-white/10 transition-colors"
              >
                {playbackRate}x
              </button>

              <button
                type="button"
                onClick={handleToggleFullscreen}
                aria-label="Toggle video fullscreen"
                className="flex size-7 items-center justify-center rounded-lg text-zinc-200 hover:bg-white/10 transition-colors"
              >
                {isTheaterFullscreen ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Minimal YouTube-Style Title Strip Under Video */}
      <div className="mt-3 flex items-start justify-between gap-3 px-1">
        <div className="min-w-0">
          <h2 className="font-display text-base sm:text-lg font-bold tracking-tight text-foreground truncate">
            {reel.title}
          </h2>
          <p className="text-xs sm:text-sm text-muted-foreground line-clamp-1">
            {reel.subtitle} · {scenes.length} chapters
            {renderedVideo?.status === "rendering"
              ? " · Rendering 1080p MP4…"
              : renderedVideo?.status === "queued"
                ? " · 1080p MP4 queued"
                : ""}
          </p>
        </div>

        <Button
          variant="ghost"
          size="icon-sm"
          onClick={() => {
            stopAllPlayback();
            refreshMutation.mutate({ force: true, autoStart: true });
          }}
          disabled={refreshMutation.isPending}
          title="Refresh video"
          aria-label="Refresh video"
          className="shrink-0 rounded-xl text-muted-foreground hover:text-foreground"
        >
          <RefreshCw className={`size-3.5 ${refreshMutation.isPending ? "animate-spin" : ""}`} />
        </Button>
      </div>
    </section>
  );
}

/* =========================================================================
   SCENE RENDERERS (With Realistic Props, Imagery & Motion)
   ========================================================================= */

function SceneRenderer({
  scene,
  activeBeat,
  onSelectBeat,
  selectedOption,
  onSelectOption,
  onContinueCheckpoint,
}: {
  scene: ReelScene;
  activeBeat: number;
  onSelectBeat: (idx: number) => void;
  selectedOption: number | undefined;
  onSelectOption: (idx: number) => void;
  onContinueCheckpoint: () => void;
}) {
  switch (scene.kind) {
    case "title_hook": {
      const highlights = scene.highlights ?? [];
      return (
        <div
          onClick={(e) => e.stopPropagation()}
          className="mx-auto flex max-w-3xl flex-col sm:flex-row items-center gap-6"
        >
          {scene.sceneObject && (
            <RealisticSceneObject
              kind={scene.sceneObject}
              className="size-24 sm:size-32 hidden sm:block"
            />
          )}
          <div className="flex-1 text-center sm:text-left">
            <h3 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
              {scene.title}
            </h3>
            {scene.hookQuestion && (
              <p className="mt-2.5 font-serif text-base sm:text-lg italic text-zinc-200">
                “{scene.hookQuestion}”
              </p>
            )}
            {highlights.length > 0 && (
              <div className="mt-4 flex flex-wrap justify-center sm:justify-start gap-2">
                {highlights.map((item, idx) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => onSelectBeat(idx)}
                    className={`rounded-full border px-3 py-1 text-xs font-medium transition-all ${
                      idx === activeBeat
                        ? "border-amber-400/70 bg-amber-400/20 text-white"
                        : "border-white/20 bg-black/35 text-zinc-300"
                    }`}
                  >
                    {item}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      );
    }

    case "visual_story": {
      const callouts = scene.callouts ?? scene.steps ?? [];
      return (
        <div
          onClick={(e) => e.stopPropagation()}
          className="mx-auto grid max-w-4xl items-center gap-5 sm:grid-cols-[0.85fr_1.15fr]"
        >
          <div className="relative flex flex-col items-center justify-center rounded-2xl border border-white/15 bg-black/45 p-4 backdrop-blur-md">
            {scene.imageUrl ? (
              <img
                src={scene.imageUrl}
                alt={scene.title}
                className="h-32 sm:h-40 w-full rounded-xl object-cover shadow-md"
              />
            ) : (
              <RealisticSceneObject kind={scene.sceneObject ?? "database"} className="size-28 sm:size-36" />
            )}
            {scene.imageUrl && scene.sceneObject && (
              <div className="absolute -bottom-3 -right-2 rounded-xl border border-white/15 bg-zinc-950/90 p-1.5 shadow-lg">
                <RealisticSceneObject kind={scene.sceneObject} className="size-12" />
              </div>
            )}
          </div>

          <div className="space-y-2.5">
            <h3 className="font-display text-xl sm:text-2xl font-bold text-white">{scene.title}</h3>
            {callouts.map((c, idx) => {
              const isActive = idx === activeBeat;
              return (
                <button
                  key={`${c.label}-${idx}`}
                  type="button"
                  onClick={() => onSelectBeat(idx)}
                  className={`block w-full rounded-xl border px-3.5 py-2.5 text-left transition-all ${
                    isActive
                      ? "border-amber-400/70 bg-amber-400/15 text-white"
                      : "border-white/12 bg-black/40 text-zinc-300 opacity-75 hover:opacity-100"
                  }`}
                >
                  <span className="font-display text-xs font-bold uppercase tracking-wider text-amber-300">
                    {c.label}
                  </span>
                  <p className="mt-0.5 text-xs sm:text-sm text-zinc-100">{c.detail}</p>
                </button>
              );
            })}
          </div>
        </div>
      );
    }

    case "concept_steps": {
      const steps = scene.steps ?? [];
      return (
        <div onClick={(e) => e.stopPropagation()} className="mx-auto max-w-3xl">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h3 className="font-display text-xl sm:text-2xl font-bold text-white">{scene.title}</h3>
            {scene.sceneObject && (
              <RealisticSceneObject kind={scene.sceneObject} className="size-12 hidden sm:block" />
            )}
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {steps.map((step, idx) => {
              const isActive = idx === activeBeat;
              return (
                <button
                  key={`${step.label}-${idx}`}
                  type="button"
                  onClick={() => onSelectBeat(idx)}
                  className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition-all ${
                    isActive
                      ? "border-amber-400/75 bg-amber-400/16 text-white shadow-md"
                      : "border-white/12 bg-black/45 text-zinc-300 opacity-75 hover:opacity-100"
                  }`}
                >
                  <span
                    className={`flex size-6 shrink-0 items-center justify-center rounded-lg font-mono text-xs font-bold ${
                      isActive ? "bg-amber-400 text-zinc-950" : "bg-white/10 text-zinc-300"
                    }`}
                  >
                    {idx + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="font-display text-xs sm:text-sm font-semibold text-white">
                      {step.label}
                    </p>
                    <p className="mt-0.5 text-xs leading-snug text-zinc-300">{step.detail}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      );
    }

    case "code_walkthrough": {
      const lines = (scene.code ?? "").split("\n");
      const beats = scene.focusBeats ?? [];
      const currentFocus = beats[Math.min(activeBeat, Math.max(0, beats.length - 1))];

      return (
        <div onClick={(e) => e.stopPropagation()} className="mx-auto max-w-4xl">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <h3 className="font-display text-lg sm:text-xl font-bold text-white">{scene.title}</h3>
            {scene.language && (
              <span className="rounded-md border border-white/15 bg-black/50 px-2 py-0.5 font-mono text-[10px] uppercase text-amber-300">
                {scene.language}
              </span>
            )}
          </div>

          <div className="grid gap-3 lg:grid-cols-[1.4fr_0.85fr]">
            <div className="overflow-x-auto rounded-xl border border-white/15 bg-black/80 p-3 font-mono text-[11px] sm:text-xs text-zinc-100">
              {lines.map((line, i) => {
                const lineNum = i + 1;
                const isFocused =
                  currentFocus &&
                  lineNum >= currentFocus.lineStart &&
                  lineNum <= currentFocus.lineEnd;
                return (
                  <div
                    key={lineNum}
                    className={`flex items-start gap-2.5 rounded px-1.5 py-0.5 transition-all ${
                      isFocused
                        ? "bg-amber-400/20 text-amber-100 ring-1 ring-amber-400/45"
                        : currentFocus
                          ? "opacity-45"
                          : ""
                    }`}
                  >
                    <span className="w-5 shrink-0 select-none text-right text-zinc-500">
                      {lineNum}
                    </span>
                    <pre className="whitespace-pre font-mono leading-relaxed">{line || " "}</pre>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-col gap-2">
              {beats.map((beat, idx) => {
                const isCurrent = idx === activeBeat;
                return (
                  <button
                    key={`${beat.lineStart}-${beat.lineEnd}-${idx}`}
                    type="button"
                    onClick={() => onSelectBeat(idx)}
                    className={`rounded-xl border p-2.5 text-left transition-all ${
                      isCurrent
                        ? "border-amber-400/75 bg-amber-400/16 text-white"
                        : "border-white/12 bg-black/45 text-zinc-300 opacity-70 hover:opacity-100"
                    }`}
                  >
                    <span className="font-mono text-[10px] font-semibold text-amber-300">
                      Lines {beat.lineStart}
                      {beat.lineEnd !== beat.lineStart ? `–${beat.lineEnd}` : ""}
                    </span>
                    <p className="mt-0.5 text-xs text-zinc-100">{beat.caption}</p>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      );
    }

    case "diagram_flow": {
      const nodes = scene.nodes ?? [];
      const edges = scene.edges ?? [];
      const activeNode = nodes[Math.min(activeBeat, Math.max(0, nodes.length - 1))];

      return (
        <div onClick={(e) => e.stopPropagation()} className="mx-auto max-w-4xl">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h3 className="font-display text-xl sm:text-2xl font-bold text-white">{scene.title}</h3>
            {scene.sceneObject && (
              <RealisticSceneObject kind={scene.sceneObject} className="size-12 hidden sm:block" />
            )}
          </div>

          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-center gap-2">
            {nodes.map((node, idx) => {
              const isActive = idx === activeBeat;
              const edgeOut = edges.find((e) => e.from === node.id);
              return (
                <div key={node.id} className="flex flex-col sm:flex-row items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectBeat(idx)}
                    className={`w-full sm:w-40 rounded-xl border p-3 text-left transition-all ${
                      isActive
                        ? "border-amber-400 bg-amber-400/18 text-white shadow-lg"
                        : "border-white/15 bg-black/50 text-zinc-200 hover:border-white/35"
                    }`}
                  >
                    {node.role && (
                      <span className="block text-[10px] font-semibold uppercase tracking-wider text-amber-300">
                        {node.role}
                      </span>
                    )}
                    <span className="mt-0.5 block font-display text-xs sm:text-sm font-bold">
                      {node.label}
                    </span>
                  </button>

                  {idx < nodes.length - 1 && (
                    <div className="flex flex-col items-center gap-0.5 text-zinc-400">
                      <ArrowRight
                        className={`size-4 rotate-90 sm:rotate-0 ${isActive ? "text-amber-400" : ""}`}
                      />
                      {edgeOut?.label && (
                        <span className="font-mono text-[10px] text-zinc-400">{edgeOut.label}</span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {activeNode?.detail && (
            <div className="mx-auto mt-4 max-w-xl rounded-xl border border-amber-400/30 bg-black/60 px-4 py-2.5 text-center backdrop-blur-md">
              <p className="text-xs sm:text-sm text-zinc-100">{activeNode.detail}</p>
            </div>
          )}
        </div>
      );
    }

    case "split_compare": {
      const rows = scene.rows ?? [];
      return (
        <div onClick={(e) => e.stopPropagation()} className="mx-auto max-w-3xl">
          <h3 className="mb-3 font-display text-xl sm:text-2xl font-bold text-white">{scene.title}</h3>
          <div className="overflow-hidden rounded-xl border border-white/15 bg-black/60 backdrop-blur-md">
            <div className="grid grid-cols-3 border-b border-white/12 bg-white/5 px-3.5 py-2 text-[11px] font-bold uppercase tracking-wider">
              <span className="text-zinc-400">Aspect</span>
              <span className="text-zinc-200">{scene.leftTitle || "Standard"}</span>
              <span className="text-amber-300">{scene.rightTitle || "Optimized"}</span>
            </div>
            <div className="divide-y divide-white/10">
              {rows.map((row, idx) => {
                const isActive = idx === activeBeat;
                return (
                  <button
                    key={`${row.dimension}-${idx}`}
                    type="button"
                    onClick={() => onSelectBeat(idx)}
                    className={`grid w-full grid-cols-3 gap-2 px-3.5 py-2.5 text-left text-xs sm:text-sm transition-colors ${
                      isActive ? "bg-amber-400/15" : "hover:bg-white/5"
                    }`}
                  >
                    <span className="font-semibold text-white">{row.dimension}</span>
                    <span className="text-zinc-300">{row.left}</span>
                    <span className="font-medium text-amber-100">{row.right}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      );
    }

    case "checkpoint_pause": {
      const options = scene.options ?? [];
      const correctIdx = scene.correctIndex ?? 0;
      const answered = typeof selectedOption === "number";
      const isCorrect = answered && selectedOption === correctIdx;

      return (
        <div
          onClick={(e) => e.stopPropagation()}
          className="mx-auto max-w-2xl rounded-2xl border border-amber-400/35 bg-black/75 p-4 sm:p-5 backdrop-blur-md shadow-xl"
        >
          <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/15 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-amber-300">
            <HelpCircle className="size-3.5" />
            Quick Check
          </div>
          <h3 className="mt-2 font-display text-base sm:text-lg font-bold text-white">
            {scene.title}
          </h3>
          {scene.question && (
            <p className="mt-1 font-serif text-sm sm:text-base text-zinc-200">{scene.question}</p>
          )}

          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {options.map((opt, idx) => {
              const picked = selectedOption === idx;
              const rightOpt = idx === correctIdx;
              let styleClass = "border-white/15 bg-white/5 hover:border-amber-400/50 text-zinc-100";
              if (answered) {
                if (rightOpt) {
                  styleClass = "border-emerald-400/70 bg-emerald-500/20 text-white";
                } else if (picked) {
                  styleClass = "border-rose-400/70 bg-rose-500/20 text-white";
                } else {
                  styleClass = "border-white/10 opacity-55";
                }
              }

              return (
                <button
                  key={`${opt}-${idx}`}
                  type="button"
                  onClick={() => onSelectOption(idx)}
                  className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs sm:text-sm font-medium transition-all ${styleClass}`}
                >
                  <span>{opt}</span>
                  {answered && rightOpt && (
                    <CheckCircle2 className="size-4 shrink-0 text-emerald-400" />
                  )}
                  {answered && picked && !rightOpt && (
                    <XCircle className="size-4 shrink-0 text-rose-400" />
                  )}
                </button>
              );
            })}
          </div>

          {answered && (
            <div className="mt-3 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between rounded-xl border border-white/12 bg-white/8 p-2.5">
              <p className="text-xs text-zinc-100">
                <span className="font-semibold text-amber-300">
                  {isCorrect ? "Spot on! " : "Good try — "}
                </span>
                {scene.explanation}
              </p>
              <Button
                size="sm"
                onClick={onContinueCheckpoint}
                className="press shrink-0 rounded-full gap-1 bg-amber-400 text-zinc-950 hover:bg-amber-300"
              >
                Continue <ChevronRight className="size-3.5" />
              </Button>
            </div>
          )}
        </div>
      );
    }
  }
}
