import { Player, type PlayerRef } from "@remotion/player";
import {
  Captions,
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
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { OPEN_REMI_DOCK_EVENT } from "@/components/remi-dock";
import { CourseExplainerVideo } from "@/components/remotion/CourseExplainerVideo";
import { Button } from "@/components/ui/button";
import {
  VIDEO_FPS,
  VIDEO_HEIGHT,
  VIDEO_WIDTH,
  type StudioVideoProps,
} from "@/lib/course-reel-schema";
import { speechService, useSpeech } from "@/lib/speech-service";

const SPEED_OPTIONS = [0.85, 1, 1.25, 1.5] as const;

function formatTimecode(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function StudioVideoPlayer({
  videoProps,
  onRegenerate,
  regenerating = false,
}: {
  videoProps: StudioVideoProps;
  onRegenerate?: () => void;
  regenerating?: boolean;
}) {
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
  const lastSpokenSceneRef = useRef<number>(-1);

  useEffect(() => {
    setMounted(true);
    return () => {
      speechService.stop();
    };
  }, []);

  useEffect(() => {
    speechService.stop();
    setIsPlaying(false);
    setCurrentFrame(0);
    lastSpokenSceneRef.current = -1;
    playerRef.current?.seekTo(0);
  }, [videoProps.title, videoProps.totalDurationMs]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement === frameWrapperRef.current));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  const durationInFrames = useMemo(
    () => Math.max(90, Math.ceil((videoProps.totalDurationMs / 1000) * VIDEO_FPS)),
    [videoProps.totalDurationMs],
  );

  const currentTimeMs = (currentFrame / VIDEO_FPS) * 1000;
  const activeSceneIndex = useMemo(() => {
    if (videoProps.scenes.length === 0) return 0;
    const idx = videoProps.scenes.findIndex(
      (s) => currentTimeMs >= s.startMs && currentTimeMs < s.startMs + s.durationMs,
    );
    return idx >= 0 ? idx : videoProps.scenes.length - 1;
  }, [videoProps.scenes, currentTimeMs]);

  const activeScene = videoProps.scenes[activeSceneIndex] ?? null;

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
      `studio-video-${videoProps.title}-${activeScene.id}-${activeSceneIndex}`,
    );
  }, [isPlaying, isMuted, speech.isSupported, activeScene, activeSceneIndex, playbackRate, videoProps.title]);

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

  const jumpToChapter = (sceneIdx: number) => {
    const targetScene = videoProps.scenes[sceneIdx];
    if (!targetScene || !playerRef.current) return;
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
      // Optional
    }
  };

  const handleAskRemi = (e: React.MouseEvent) => {
    e.stopPropagation();
    playerRef.current?.pause();
    speechService.stop();
    if (!activeScene) return;
    const promptText = `In "${videoProps.title}" (${activeScene.headline}): ${activeScene.subheadline || activeScene.narration} — explain this concept deeper.`;
    window.dispatchEvent(
      new CustomEvent(OPEN_REMI_DOCK_EVENT, { detail: { prompt: promptText } }),
    );
    toast.success("Opened Remi with this video moment.");
  };

  const totalSec = Math.round(videoProps.totalDurationMs / 1000);
  const currentSec = Math.round(currentFrame / VIDEO_FPS);
  const progressPct = Math.min(
    100,
    Math.max(0, (currentFrame / Math.max(1, durationInFrames - 1)) * 100),
  );

  if (!mounted) {
    return (
      <div className="aspect-video w-full rounded-2xl border border-border/80 bg-zinc-950" />
    );
  }

  return (
    <div>
      <div
        ref={frameWrapperRef}
        onClick={togglePlay}
        className={`group relative overflow-hidden bg-black select-none cursor-pointer ${
          isFullscreen
            ? "h-screen w-screen rounded-none"
            : "aspect-video w-full rounded-2xl border border-border/80 shadow-lift"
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

        {!isPlaying && (
          <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-black/20 transition-opacity">
            <div className="flex size-14 sm:size-16 items-center justify-center rounded-full border border-white/25 bg-black/70 text-white backdrop-blur-md shadow-xl transition-transform group-hover:scale-105">
              <Play className="size-6 fill-current ml-0.5" />
            </div>
          </div>
        )}

        <div
          onClick={(e) => e.stopPropagation()}
          className={`absolute inset-x-0 bottom-0 z-30 flex flex-col gap-1.5 bg-gradient-to-t from-black/90 via-black/65 to-transparent px-4 pt-8 pb-2.5 transition-opacity duration-200 ${
            isPlaying ? "opacity-0 group-hover:opacity-100" : "opacity-100"
          }`}
        >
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
                onClick={(e) => {
                  e.stopPropagation();
                  jumpToChapter(activeSceneIndex + 1);
                }}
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

      {/* Title Bar & Regenerate Action */}
      <div className="mt-3.5 flex items-center justify-between gap-4 border-b border-border/50 pb-4">
        <div className="min-w-0">
          <h2 className="font-display text-lg font-bold tracking-tight text-foreground truncate">
            {videoProps.title}
          </h2>
          <p className="mt-0.5 text-xs sm:text-sm text-muted-foreground line-clamp-1">
            {videoProps.subtitle} · {videoProps.scenes.length} chapters
          </p>
        </div>

        {onRegenerate && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              playerRef.current?.pause();
              speechService.stop();
              onRegenerate();
            }}
            disabled={regenerating}
            className="shrink-0 gap-1.5 rounded-xl text-xs"
          >
            <RefreshCw className={`size-3.5 ${regenerating ? "animate-spin" : ""}`} />
            <span>{regenerating ? "Regenerating…" : "Regenerate"}</span>
          </Button>
        )}
      </div>

      {/* Interactive Chapters List — click to jump right to any animated scene */}
      <div className="mt-4">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Chapters
        </p>
        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {videoProps.scenes.map((scene, idx) => {
            const isCurrent = idx === activeSceneIndex;
            return (
              <button
                key={scene.id}
                type="button"
                onClick={() => jumpToChapter(idx)}
                className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition-all cursor-pointer ${
                  isCurrent
                    ? "border-primary/50 bg-primary/10 shadow-xs"
                    : "border-border/70 bg-card/50 hover:border-border hover:bg-card"
                }`}
              >
                <span
                  className={`mt-0.5 font-mono text-xs font-semibold ${
                    isCurrent ? "text-primary" : "text-muted-foreground"
                  }`}
                >
                  {String(idx + 1).padStart(2, "0")}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-foreground">
                    {scene.headline}
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground line-clamp-1">
                    {scene.chapterTitle} · {formatTimecode(scene.startMs / 1000)}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
