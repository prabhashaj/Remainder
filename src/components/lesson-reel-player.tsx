import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight,
  Captions,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Code2,
  FileCode2,
  Film,
  GitBranch,
  HelpCircle,
  Layers,
  ListChecks,
  MessageSquarePlus,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Sparkle,
  Volume2,
  VolumeX,
  XCircle,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import courseReelSkillMd from "../../skills/course-video-reel/SKILL.md?raw";
import { OPEN_REMI_DOCK_EVENT } from "@/components/remi-dock";
import { SpeechHighlightRegion } from "@/components/speech-highlight-region";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { generateLessonReel } from "@/lib/course-reel.functions";
import {
  estimateSceneDuration,
  normalizeLessonReel,
  type LessonReel,
  type ReelScene,
} from "@/lib/course-reel-schema";
import { speechService, useSpeech } from "@/lib/speech-service";

const REEL_STORAGE_PREFIX = "remispace:lesson-reel:v1:";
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

function sceneIcon(kind: ReelScene["kind"]) {
  switch (kind) {
    case "code_walkthrough":
      return Code2;
    case "diagram_flow":
      return GitBranch;
    case "split_compare":
      return Layers;
    case "checkpoint_pause":
      return HelpCircle;
    case "concept_steps":
      return ListChecks;
    default:
      return Film;
  }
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
  const runGenerateReel = useServerFn(generateLessonReel);
  const speech = useSpeech();

  const [reel, setReel] = useState<LessonReel | null>(() => readCachedReel(itemId));
  const [sceneIndex, setSceneIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [showCaptions, setShowCaptions] = useState(true);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [beatOverride, setBeatOverride] = useState<number | null>(null);
  const [checkpointAnswer, setCheckpointAnswer] = useState<Record<string, number>>({});
  const [focusAngle, setFocusAngle] = useState("");
  const [skillDialogOpen, setSkillDialogOpen] = useState(false);

  const advanceTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Reset local state when switching between lessons
  useEffect(() => {
    speechService.stop();
    if (advanceTimeoutRef.current) clearTimeout(advanceTimeoutRef.current);
    setReel(readCachedReel(itemId));
    setSceneIndex(0);
    setIsPlaying(false);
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

  // Stop speech when unmounting the lesson page
  useEffect(() => {
    return () => {
      if (advanceTimeoutRef.current) clearTimeout(advanceTimeoutRef.current);
      speechService.stop();
    };
  }, []);

  const generateMutation = useMutation({
    mutationFn: (opts: { force: boolean; focus?: string }) =>
      runGenerateReel({
        data: {
          itemId,
          force: opts.force,
          ...(opts.focus ? { focus: opts.focus } : {}),
        },
      }),
    onSuccess: (res) => {
      if (res.success && res.reel) {
        const normalized = normalizeLessonReel(res.reel) ?? res.reel;
        setReel(normalized);
        writeCachedReel(itemId, normalized);
        setSceneIndex(0);
        setElapsedSec(0);
        setBeatOverride(null);
        setCheckpointAnswer({});
        setIsPlaying(true);
        toast.success(
          res.cached
            ? "Loaded Course Reel directed by SKILL.md"
            : "Course Reel generated from SKILL.md!",
        );
      } else {
        toast.error(res.error || "Could not generate Course Reel.");
      }
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to generate Course Reel.");
    },
  });

  const scenes = reel?.scenes ?? [];
  const currentScene = scenes[sceneIndex] ?? null;
  const sceneDuration = currentScene ? estimateSceneDuration(currentScene) : 10;

  const beatCount = useMemo(() => {
    if (!currentScene) return 1;
    if (currentScene.kind === "concept_steps") {
      return Math.max(1, currentScene.steps?.length ?? 1);
    }
    if (currentScene.kind === "code_walkthrough") {
      return Math.max(1, currentScene.focusBeats?.length ?? 1);
    }
    if (currentScene.kind === "diagram_flow") {
      return Math.max(1, currentScene.nodes?.length ?? 1);
    }
    if (currentScene.kind === "split_compare") {
      return Math.max(1, currentScene.rows?.length ?? 1);
    }
    if (currentScene.kind === "title_hook") {
      return Math.max(1, currentScene.highlights?.length ?? 1);
    }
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
      }
    },
    [reel, stopAllPlayback],
  );

  // Checkpoint scenes pause automatically so learners think before continuing
  useEffect(() => {
    if (!currentScene) return;
    if (currentScene.kind === "checkpoint_pause" && isPlaying) {
      speechService.stop();
      setIsPlaying(false);
    }
  }, [currentScene, isPlaying]);

  // Synchronize narration speech for the active scene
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
      }, 280);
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

  // Visual progress clock + silent fallback auto-advance when muted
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
    if (sceneIndex >= scenes.length - 1 && elapsedSec >= sceneDuration - 0.3) {
      goToScene(0, true);
      return;
    }
    setBeatOverride(null);
    setIsPlaying(true);
  };

  const handleToggleMute = () => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    if (nextMuted) {
      speechService.stop();
    }
  };

  const handleCycleSpeed = () => {
    const idx = SPEED_OPTIONS.indexOf(playbackRate as (typeof SPEED_OPTIONS)[number]);
    const next = SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length] ?? 1;
    setPlaybackRate(next);
    speechService.setRate(next);
  };

  const handleAskRemi = () => {
    if (!currentScene || !reel) return;
    stopAllPlayback();
    const promptText = `In the "${reel.title}" reel, frame "${currentScene.title}": ${currentScene.keyTakeaway} — can you explain this deeper?`;
    try {
      void navigator.clipboard?.writeText(promptText);
    } catch {
      // Clipboard optional
    }
    window.dispatchEvent(
      new CustomEvent(OPEN_REMI_DOCK_EVENT, { detail: { prompt: promptText } }),
    );
    toast.success("Opened Remi with this scene's context.");
  };

  if (!hasLessonContent) return null;

  // Compact launch banner before a reel is generated
  if (!reel) {
    return (
      <section className="mt-8 overflow-hidden rounded-3xl border border-primary/25 bg-gradient-to-br from-primary/8 via-card to-card p-5 sm:p-6 shadow-soft">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 rounded-full border border-primary/25 bg-primary/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-primary">
              <Film className="size-3.5" />
              <span>Code-Rendered Course Video</span>
            </div>
            <h2 className="font-display text-lg sm:text-xl font-bold tracking-tight">
              Watch Interactive Walkthrough
            </h2>
            <p className="max-w-xl text-sm text-muted-foreground">
              Directed by{" "}
              <button
                type="button"
                onClick={() => setSkillDialogOpen(true)}
                className="font-mono text-xs text-primary underline underline-offset-4 hover:opacity-80"
              >
                course-video-reel/SKILL.md
              </button>{" "}
              — turns <span className="font-medium text-foreground">{itemTitle}</span> into animated
              diagrams, traced code beats, and an active checkpoint with voice narration.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setSkillDialogOpen(true)}
              className="press rounded-2xl gap-1.5"
            >
              <FileCode2 className="size-3.5 text-primary" />
              Inspect SKILL.md
            </Button>
            <Button
              size="sm"
              onClick={() => generateMutation.mutate({ force: false })}
              disabled={generateMutation.isPending}
              className="press rounded-2xl gap-1.5 shadow-xs"
            >
              {generateMutation.isPending ? (
                <>
                  <RefreshCw className="size-3.5 animate-spin" />
                  Directing scenes…
                </>
              ) : (
                <>
                  <Sparkle className="size-3.5" />
                  Generate Course Reel
                </>
              )}
            </Button>
          </div>
        </div>

        <SkillSpecDialog open={skillDialogOpen} onOpenChange={setSkillDialogOpen} />
      </section>
    );
  }

  const ActiveSceneIcon = currentScene ? sceneIcon(currentScene.kind) : Film;
  const totalElapsedRatio =
    scenes.length > 0
      ? ((sceneIndex + Math.min(1, elapsedSec / Math.max(1, sceneDuration))) / scenes.length) * 100
      : 0;

  return (
    <section className="mt-8 overflow-hidden rounded-3xl border border-border/80 bg-card shadow-lift">
      {/* Top Studio Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 bg-muted/25 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-xl border border-primary/25 bg-primary/10 text-primary">
            <Film className="size-4" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="truncate font-display text-sm sm:text-base font-bold tracking-tight">
                {reel.title}
              </h2>
              <span className="hidden sm:inline-flex items-center rounded-full border border-primary/25 bg-primary/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-primary">
                SKILL.md Directed
              </span>
            </div>
            <p className="truncate text-xs text-muted-foreground">{reel.subtitle}</p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setSkillDialogOpen(true)}
            className="press h-8 rounded-xl gap-1.5 px-2.5 text-xs text-muted-foreground hover:text-foreground"
            title="Inspect the SKILL.md rules directing this video"
          >
            <FileCode2 className="size-3.5 text-primary" />
            <span className="hidden sm:inline font-mono">SKILL.md</span>
          </Button>

          <Button
            variant="ghost"
            size="sm"
            onClick={handleAskRemi}
            className="press h-8 rounded-xl gap-1.5 px-2.5 text-xs text-muted-foreground hover:text-foreground"
            title="Pause and ask Remi about this exact frame"
          >
            <MessageSquarePlus className="size-3.5 text-primary" />
            <span className="hidden sm:inline">Ask Remi</span>
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              stopAllPlayback();
              generateMutation.mutate({
                force: true,
                ...(focusAngle.trim() ? { focus: focusAngle.trim() } : {}),
              });
            }}
            disabled={generateMutation.isPending}
            className="press h-8 rounded-xl gap-1.5 px-2.5 text-xs"
          >
            <RefreshCw className={`size-3.5 ${generateMutation.isPending ? "animate-spin" : ""}`} />
            <span className="hidden sm:inline">Regenerate</span>
          </Button>
        </div>
      </div>

      {/* Main Animated Stage */}
      <div className="relative flex min-h-[340px] sm:min-h-[410px] flex-col justify-between overflow-hidden bg-gradient-to-b from-background via-background to-muted/20 p-5 sm:p-8">
        {/* Subtle studio radial glow & hairline grid */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_0%,hsl(var(--primary)/0.09),transparent_65%)]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.04]"
          style={{
            backgroundImage:
              "linear-gradient(to right, currentColor 1px, transparent 1px), linear-gradient(to bottom, currentColor 1px, transparent 1px)",
            backgroundSize: "36px 36px",
          }}
        />

        {/* Scene Meta Bar */}
        {currentScene && (
          <div className="relative z-10 flex items-center justify-between gap-2">
            <div className="inline-flex items-center gap-2 rounded-full border border-border/80 bg-card/85 px-3 py-1 text-xs font-medium backdrop-blur-sm">
              <ActiveSceneIcon className="size-3.5 text-primary" />
              <span className="font-semibold text-primary">{currentScene.badge}</span>
              <span className="text-muted-foreground">
                · {sceneIndex + 1}/{scenes.length}
              </span>
            </div>

            {beatCount > 1 && (
              <div className="flex items-center gap-1">
                {Array.from({ length: beatCount }).map((_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setBeatOverride(idx)}
                    aria-label={`Jump to beat ${idx + 1}`}
                    className={`h-1.5 rounded-full transition-all ${
                      idx === activeBeat
                        ? "w-6 bg-primary"
                        : idx < activeBeat
                          ? "w-2.5 bg-primary/45"
                          : "w-2.5 bg-border hover:bg-muted-foreground/40"
                    }`}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {/* Active Animated Scene Viewport */}
        <div className="relative z-10 my-5 flex-1 flex flex-col justify-center">
          <AnimatePresence mode="wait">
            {currentScene && (
              <motion.div
                key={currentScene.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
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

        {/* Subtitle / Key Takeaway Bar */}
        {currentScene && showCaptions && (
          <motion.div
            key={`cap-${currentScene.id}`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="relative z-10 mx-auto max-w-2xl rounded-2xl border border-border/70 bg-card/90 px-4 py-2.5 text-center backdrop-blur-md shadow-xs"
          >
            {isPlaying && !isMuted && speech.isSupported ? (
              <SpeechHighlightRegion speechId={`reel-${itemId}-${currentScene.id}-${sceneIndex}`}>
                <p className="font-serif text-sm sm:text-base text-foreground">
                  {currentScene.narration}
                </p>
              </SpeechHighlightRegion>
            ) : (
              <p className="font-serif text-sm sm:text-base text-foreground">
                {currentScene.keyTakeaway}
              </p>
            )}
          </motion.div>
        )}
      </div>

      {/* Interactive Chapter Progress Timeline */}
      <div className="border-t border-border/70 bg-muted/20 px-4 pt-3 pb-2 sm:px-6">
        <div className="mb-1.5 flex items-center justify-between text-[11px] font-medium text-muted-foreground">
          <span>{currentScene?.title ?? ""}</span>
          <span className="font-mono tabular-nums">
            {Math.min(sceneDuration, Math.floor(elapsedSec))}s / {sceneDuration}s
          </span>
        </div>

        {/* Continuous progress track */}
        <div className="h-1 w-full overflow-hidden rounded-full bg-border/70">
          <div
            className="h-full rounded-full bg-gradient-to-r from-primary via-amber-400 to-primary transition-all duration-200"
            style={{ width: `${Math.min(100, Math.max(0, totalElapsedRatio))}%` }}
          />
        </div>

        {/* Scene Chapter Pills */}
        <div className="mt-2.5 flex gap-1.5 overflow-x-auto pb-1">
          {scenes.map((scene, idx) => {
            const Icon = sceneIcon(scene.kind);
            const active = idx === sceneIndex;
            const visited = idx < sceneIndex;
            return (
              <button
                key={scene.id}
                type="button"
                onClick={() => goToScene(idx, isPlaying)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-2.5 py-1 text-xs font-medium transition-all ${
                  active
                    ? "border-primary/60 bg-primary/12 text-foreground shadow-2xs"
                    : visited
                      ? "border-border/70 bg-background/70 text-foreground/80 hover:border-primary/40"
                      : "border-transparent bg-transparent text-muted-foreground hover:bg-muted/50 hover:text-foreground"
                }`}
              >
                <Icon className={`size-3 ${active ? "text-primary" : ""}`} />
                <span className="max-w-[130px] truncate">{scene.title}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Bottom Transport Controls + Custom Focus Regenerator */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/70 bg-card px-4 py-3 sm:px-6">
        <div className="flex items-center gap-1.5">
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => goToScene(sceneIndex - 1, isPlaying)}
            disabled={sceneIndex === 0}
            className="rounded-xl"
            aria-label="Previous scene"
          >
            <ChevronLeft className="size-4" />
          </Button>

          <Button
            size="sm"
            onClick={togglePlay}
            className="press rounded-2xl gap-1.5 px-4 font-semibold"
          >
            {isPlaying ? (
              <>
                <Pause className="size-3.5" />
                Pause
              </>
            ) : (
              <>
                <Play className="size-3.5" />
                {sceneIndex > 0 && elapsedSec === 0 ? "Play Scene" : "Play Reel"}
              </>
            )}
          </Button>

          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => goToScene(sceneIndex + 1, isPlaying)}
            disabled={sceneIndex >= scenes.length - 1}
            className="rounded-xl"
            aria-label="Next scene"
          >
            <ChevronRight className="size-4" />
          </Button>

          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => goToScene(0, true)}
            className="rounded-xl text-muted-foreground"
            aria-label="Replay from start"
            title="Replay from start"
          >
            <RotateCcw className="size-3.5" />
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Speed Selector */}
          <Button
            variant="outline"
            size="sm"
            onClick={handleCycleSpeed}
            className="h-8 rounded-xl px-2.5 font-mono text-xs"
            title="Playback speed"
          >
            {playbackRate}x
          </Button>

          {/* Narration Audio Toggle */}
          <Button
            variant="outline"
            size="sm"
            onClick={handleToggleMute}
            className={`h-8 rounded-xl gap-1.5 px-2.5 text-xs ${
              isMuted ? "text-muted-foreground" : "border-primary/35 text-foreground"
            }`}
            title={isMuted ? "Unmute narration" : "Mute narration"}
          >
            {isMuted ? (
              <>
                <VolumeX className="size-3.5" />
                <span className="hidden sm:inline">Muted</span>
              </>
            ) : (
              <>
                <Volume2 className="size-3.5 text-primary" />
                <span className="hidden sm:inline">Voice On</span>
              </>
            )}
          </Button>

          {/* Captions Toggle */}
          <Button
            variant="outline"
            size="icon-sm"
            onClick={() => setShowCaptions((c) => !c)}
            className={`h-8 w-8 rounded-xl ${showCaptions ? "border-primary/35 text-primary" : "text-muted-foreground"}`}
            title="Toggle takeaway captions"
            aria-label="Toggle takeaway captions"
          >
            <Captions className="size-3.5" />
          </Button>

          {/* Custom Angle Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              stopAllPlayback();
              generateMutation.mutate({ force: true, focus: focusAngle.trim() });
            }}
            className="hidden md:flex items-center gap-1.5"
          >
            <Input
              value={focusAngle}
              onChange={(e) => setFocusAngle(e.target.value)}
              placeholder="Custom focus (e.g. code trace)"
              className="h-8 w-48 rounded-xl text-xs"
            />
            <Button
              type="submit"
              variant="secondary"
              size="sm"
              disabled={!focusAngle.trim() || generateMutation.isPending}
              className="h-8 rounded-xl px-2.5 text-xs"
            >
              Re-direct
            </Button>
          </form>
        </div>
      </div>

      <SkillSpecDialog open={skillDialogOpen} onOpenChange={setSkillDialogOpen} />
    </section>
  );
}

/* =========================================================================
   SCENE RENDERERS (Typed Visual Primitives)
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
        <div className="mx-auto max-w-2xl text-center">
          <motion.h3
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="font-display text-2xl sm:text-4xl font-bold tracking-tight"
          >
            {scene.title}
          </motion.h3>
          {scene.hookQuestion && (
            <motion.p
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.12 }}
              className="mt-4 font-serif text-lg sm:text-xl italic text-muted-foreground"
            >
              “{scene.hookQuestion}”
            </motion.p>
          )}
          {highlights.length > 0 && (
            <div className="mt-6 flex flex-wrap justify-center gap-2.5">
              {highlights.map((item, idx) => (
                <motion.button
                  key={item}
                  type="button"
                  onClick={() => onSelectBeat(idx)}
                  initial={{ opacity: 0, scale: 0.94 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: 0.15 + idx * 0.08 }}
                  className={`rounded-2xl border px-3.5 py-1.5 text-xs sm:text-sm font-medium transition-all ${
                    idx === activeBeat
                      ? "border-primary/60 bg-primary/12 text-foreground shadow-xs"
                      : "border-border/80 bg-card/70 text-muted-foreground"
                  }`}
                >
                  {item}
                </motion.button>
              ))}
            </div>
          )}
        </div>
      );
    }

    case "concept_steps": {
      const steps = scene.steps ?? [];
      return (
        <div className="mx-auto max-w-3xl">
          <h3 className="mb-4 font-display text-xl sm:text-2xl font-bold tracking-tight">
            {scene.title}
          </h3>
          <div className="grid gap-3 sm:grid-cols-2">
            {steps.map((step, idx) => {
              const isActive = idx === activeBeat;
              const isRevealed = idx <= activeBeat;
              return (
                <motion.button
                  key={`${step.label}-${idx}`}
                  type="button"
                  onClick={() => onSelectBeat(idx)}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: isRevealed ? 1 : 0.48, y: 0 }}
                  transition={{ delay: idx * 0.06 }}
                  className={`flex items-start gap-3 rounded-2xl border p-4 text-left transition-all ${
                    isActive
                      ? "border-primary/70 bg-primary/10 shadow-soft"
                      : "border-border/70 bg-card/75 hover:border-border"
                  }`}
                >
                  <span
                    className={`flex size-7 shrink-0 items-center justify-center rounded-xl font-mono text-xs font-bold ${
                      isActive
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted text-muted-foreground"
                    }`}
                  >
                    {idx + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="font-display text-sm font-semibold text-foreground">
                      {step.label}
                    </p>
                    <p className="mt-1 text-xs sm:text-sm leading-relaxed text-muted-foreground">
                      {step.detail}
                    </p>
                  </div>
                </motion.button>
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
        <div className="mx-auto max-w-4xl">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-xl sm:text-2xl font-bold tracking-tight">
              {scene.title}
            </h3>
            {scene.language && (
              <span className="rounded-lg border border-border/80 bg-muted/60 px-2.5 py-0.5 font-mono text-[11px] uppercase text-muted-foreground">
                {scene.language}
              </span>
            )}
          </div>

          <div className="grid gap-4 lg:grid-cols-[1.35fr_0.9fr]">
            <div className="overflow-x-auto rounded-2xl border border-border/80 bg-zinc-950 p-3.5 font-mono text-xs sm:text-sm text-zinc-100 shadow-soft">
              {lines.map((line, i) => {
                const lineNum = i + 1;
                const isFocused =
                  currentFocus &&
                  lineNum >= currentFocus.lineStart &&
                  lineNum <= currentFocus.lineEnd;
                return (
                  <div
                    key={lineNum}
                    className={`flex items-start gap-3 rounded-lg px-2 py-0.5 transition-all duration-200 ${
                      isFocused
                        ? "bg-amber-400/18 text-amber-100 ring-1 ring-amber-400/40"
                        : currentFocus
                          ? "opacity-45"
                          : ""
                    }`}
                  >
                    <span className="w-6 shrink-0 select-none text-right text-zinc-500">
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
                    className={`rounded-2xl border p-3 text-left transition-all ${
                      isCurrent
                        ? "border-primary/70 bg-primary/10 shadow-xs"
                        : "border-border/70 bg-card/70 opacity-70 hover:opacity-100"
                    }`}
                  >
                    <span className="font-mono text-[11px] font-semibold text-primary">
                      Lines {beat.lineStart}
                      {beat.lineEnd !== beat.lineStart ? `–${beat.lineEnd}` : ""}
                    </span>
                    <p className="mt-1 text-xs sm:text-sm text-foreground">{beat.caption}</p>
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
        <div className="mx-auto max-w-4xl">
          <h3 className="mb-5 font-display text-xl sm:text-2xl font-bold tracking-tight">
            {scene.title}
          </h3>

          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-center gap-2.5">
            {nodes.map((node, idx) => {
              const isActive = idx === activeBeat;
              const edgeOut = edges.find((e) => e.from === node.id);
              return (
                <div key={node.id} className="flex flex-col sm:flex-row items-center gap-2.5">
                  <motion.button
                    type="button"
                    onClick={() => onSelectBeat(idx)}
                    animate={{ scale: isActive ? 1.03 : 1 }}
                    className={`w-full sm:w-44 rounded-2xl border p-3.5 text-left transition-all ${
                      isActive
                        ? "border-primary bg-primary/12 shadow-soft ring-1 ring-primary/30"
                        : "border-border/80 bg-card/80 hover:border-primary/40"
                    }`}
                  >
                    {node.role && (
                      <span className="block text-[10px] font-semibold uppercase tracking-wider text-primary">
                        {node.role}
                      </span>
                    )}
                    <span className="mt-0.5 block font-display text-sm font-bold text-foreground">
                      {node.label}
                    </span>
                  </motion.button>

                  {idx < nodes.length - 1 && (
                    <div className="flex flex-col items-center gap-0.5 text-muted-foreground">
                      <ArrowRight
                        className={`size-4 rotate-90 sm:rotate-0 transition-colors ${
                          isActive ? "text-primary" : ""
                        }`}
                      />
                      {edgeOut?.label && (
                        <span className="font-mono text-[10px] text-muted-foreground">
                          {edgeOut.label}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {activeNode?.detail && (
            <motion.div
              key={activeNode.id}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              className="mx-auto mt-5 max-w-xl rounded-2xl border border-primary/25 bg-primary/8 px-4 py-3 text-center"
            >
              <span className="font-display text-xs font-bold uppercase tracking-wider text-primary">
                {activeNode.label}
              </span>
              <p className="mt-1 text-sm text-foreground">{activeNode.detail}</p>
            </motion.div>
          )}
        </div>
      );
    }

    case "split_compare": {
      const rows = scene.rows ?? [];
      return (
        <div className="mx-auto max-w-3xl">
          <h3 className="mb-4 font-display text-xl sm:text-2xl font-bold tracking-tight">
            {scene.title}
          </h3>
          <div className="overflow-hidden rounded-2xl border border-border/80 bg-card/85">
            <div className="grid grid-cols-3 border-b border-border/70 bg-muted/40 px-4 py-2.5 text-xs font-bold uppercase tracking-wider">
              <span className="text-muted-foreground">Aspect</span>
              <span className="text-foreground">{scene.leftTitle || "Option A"}</span>
              <span className="text-primary">{scene.rightTitle || "Option B"}</span>
            </div>
            <div className="divide-y divide-border/60">
              {rows.map((row, idx) => {
                const isActive = idx === activeBeat;
                return (
                  <button
                    key={`${row.dimension}-${idx}`}
                    type="button"
                    onClick={() => onSelectBeat(idx)}
                    className={`grid w-full grid-cols-3 gap-2 px-4 py-3 text-left text-xs sm:text-sm transition-colors ${
                      isActive ? "bg-primary/8" : "hover:bg-muted/30"
                    }`}
                  >
                    <span className="font-semibold text-foreground">{row.dimension}</span>
                    <span className="text-muted-foreground">{row.left}</span>
                    <span className="font-medium text-foreground">{row.right}</span>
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
        <div className="mx-auto max-w-2xl rounded-2xl border border-primary/30 bg-card/90 p-5 sm:p-6 shadow-soft">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-primary/12 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-primary">
            <HelpCircle className="size-3.5" />
            Paused for Prediction
          </div>
          <h3 className="mt-2.5 font-display text-lg sm:text-xl font-bold">{scene.title}</h3>
          {scene.question && (
            <p className="mt-1.5 font-serif text-base sm:text-lg text-foreground/90">
              {scene.question}
            </p>
          )}

          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            {options.map((opt, idx) => {
              const picked = selectedOption === idx;
              const rightOpt = idx === correctIdx;
              let styleClass =
                "border-border/80 bg-background/80 hover:border-primary/50 hover:bg-primary/5";
              if (answered) {
                if (rightOpt) {
                  styleClass = "border-emerald-500/60 bg-emerald-500/12 text-foreground";
                } else if (picked) {
                  styleClass = "border-rose-500/60 bg-rose-500/12 text-foreground";
                } else {
                  styleClass = "border-border/50 opacity-60";
                }
              }

              return (
                <button
                  key={`${opt}-${idx}`}
                  type="button"
                  onClick={() => onSelectOption(idx)}
                  className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left text-xs sm:text-sm font-medium transition-all ${styleClass}`}
                >
                  <span>{opt}</span>
                  {answered && rightOpt && <CheckCircle2 className="size-4 shrink-0 text-emerald-500" />}
                  {answered && picked && !rightOpt && (
                    <XCircle className="size-4 shrink-0 text-rose-500" />
                  )}
                </button>
              );
            })}
          </div>

          {answered && (
            <motion.div
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-xl border border-border/70 bg-muted/40 p-3"
            >
              <p className="text-xs sm:text-sm text-foreground">
                <span className="font-semibold">
                  {isCorrect ? "Spot on! " : "Good try — "}
                </span>
                {scene.explanation}
              </p>
              <Button
                size="sm"
                onClick={onContinueCheckpoint}
                className="press shrink-0 rounded-xl gap-1"
              >
                Continue <ChevronRight className="size-3.5" />
              </Button>
            </motion.div>
          )}
        </div>
      );
    }
  }
}

function SkillSpecDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[82vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-display">
            <FileCode2 className="size-4 text-primary" />
            <span>skills/course-video-reel/SKILL.md</span>
          </DialogTitle>
        </DialogHeader>
        <p className="text-xs text-muted-foreground">
          This live Skill specification instructs Remi how to direct every scene, code beat,
          diagram, narration script, and active checkpoint from code.
        </p>
        <pre className="mt-2 flex-1 overflow-auto rounded-2xl border border-border/70 bg-muted/40 p-4 font-mono text-xs leading-relaxed text-foreground whitespace-pre-wrap">
          {courseReelSkillMd}
        </pre>
      </DialogContent>
    </Dialog>
  );
}
