import React from "react";
import {
  AbsoluteFill,
  Audio,
  Sequence,
  interpolate,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";

import type { StudioScene, StudioVideoProps } from "../../lib/course-reel-schema";
import { KineticCaptions } from "./KineticCaptions";
import { MotionVisualStage } from "./MotionStages";
import { TheoryHudOverlay } from "./TheoryHud";

function resolveAudioSrc(src: string): string {
  if (src.startsWith("http://") || src.startsWith("https://") || src.startsWith("data:")) {
    return src;
  }
  return staticFile(src.replace(/^\/+/, ""));
}

const SceneFrame: React.FC<{
  scene: StudioScene;
  durationFrames: number;
  whooshSrc?: string | undefined;
  playWhoosh: boolean;
}> = ({ scene, durationFrames, whooshSrc, playWhoosh }) => {
  const localFrame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const globalTimeMs = scene.startMs + (localFrame / fps) * 1000;

  // Dynamic cinema cut transitions: slide, wipe clip-path, or gentle zoom-in
  const tProgress = interpolate(localFrame, [0, 12], [0, 1], { extrapolateRight: "clamp" });
  const enterOpacity = interpolate(localFrame, [0, 8], [0, 1], { extrapolateRight: "clamp" });
  const exitOpacity = interpolate(
    localFrame,
    [Math.max(0, durationFrames - 7), Math.max(1, durationFrames)],
    [1, 0.25],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );
  const opacity = enterOpacity * exitOpacity;

  let transitionStyleObj: React.CSSProperties = { opacity };
  if (scene.transitionStyle === "wipe") {
    const pct = Math.round(tProgress * 100);
    transitionStyleObj = {
      clipPath: `inset(0 ${100 - pct}% 0 0)`,
    };
  } else if (scene.transitionStyle === "zoom") {
    const s = interpolate(tProgress, [0, 1], [1.08, 1]);
    transitionStyleObj = {
      opacity,
      transform: `scale(${s})`,
    };
  } else {
    const tx = interpolate(tProgress, [0, 1], [44, 0]);
    transitionStyleObj = {
      opacity,
      transform: `translateX(${tx}px)`,
    };
  }

  return (
    <AbsoluteFill style={{ backgroundColor: "#08090e", ...transitionStyleObj }}>
      {playWhoosh && whooshSrc && <Audio src={resolveAudioSrc(whooshSrc)} volume={0.32} />}

      <MotionVisualStage
        scene={scene}
        localFrame={localFrame}
        durationFrames={durationFrames}
        globalTimeMs={globalTimeMs}
      />

      <TheoryHudOverlay
        scene={scene}
        localFrame={localFrame}
        globalTimeMs={globalTimeMs}
      />
    </AbsoluteFill>
  );
};

export const CourseExplainerVideo: React.FC<StudioVideoProps> = ({
  audioSrc,
  whooshSrc,
  showCaptions = true,
  captions,
  scenes,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const overallProgress = Math.min(1, Math.max(0, frame / Math.max(1, durationInFrames)));
  const totalMs = Math.max(1, (durationInFrames / fps) * 1000);

  return (
    <AbsoluteFill style={{ backgroundColor: "#08090e" }}>
      {audioSrc && <Audio src={resolveAudioSrc(audioSrc)} volume={1.0} />}

      {scenes.map((scene, idx) => {
        const startFrame = Math.round((scene.startMs / 1000) * fps);
        const rawDurFrames = Math.max(30, Math.round((scene.durationMs / 1000) * fps));
        const durFrames =
          idx === scenes.length - 1
            ? Math.max(rawDurFrames, durationInFrames - startFrame)
            : rawDurFrames;

        return (
          <Sequence key={scene.id} from={startFrame} durationInFrames={durFrames}>
            <SceneFrame
              scene={scene}
              durationFrames={durFrames}
              whooshSrc={whooshSrc}
              playWhoosh={idx > 0}
            />
          </Sequence>
        );
      })}

      {showCaptions && <KineticCaptions captions={captions} />}

      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: 5,
          backgroundColor: "rgba(255,255,255,0.12)",
          zIndex: 50,
        }}
      >
        <div
          style={{
            height: "100%",
            width: `${overallProgress * 100}%`,
            backgroundColor: "#fbbf24",
          }}
        />
        {scenes.slice(1).map((s) => (
          <div
            key={`tick-${s.id}`}
            style={{
              position: "absolute",
              top: 0,
              bottom: 0,
              left: `${Math.min(99, (s.startMs / totalMs) * 100)}%`,
              width: 2,
              backgroundColor: "rgba(8,9,14,0.85)",
            }}
          />
        ))}
      </div>
    </AbsoluteFill>
  );
};
