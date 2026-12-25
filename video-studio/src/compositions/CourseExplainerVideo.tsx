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

import { KineticCaptions } from "../components/KineticCaptions";
import { TheoryHudOverlay } from "../components/TheoryHud";
import { ThreeSceneCanvas } from "../three/ThreeWorld";
import type { StudioScene, StudioVideoProps, WordCaption } from "../types";

function resolveAudioSrc(src: string): string {
  if (src.startsWith("http://") || src.startsWith("https://") || src.startsWith("data:")) {
    return src;
  }
  return staticFile(src.replace(/^\/+/, ""));
}

const SceneFrame: React.FC<{
  scene: StudioScene;
  durationFrames: number;
  captions: WordCaption[];
  whooshSrc?: string | undefined;
  playWhoosh: boolean;
}> = ({ scene, durationFrames, captions, whooshSrc, playWhoosh }) => {
  const localFrame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const globalTimeMs = scene.startMs + (localFrame / fps) * 1000;
  const fadeIn = interpolate(localFrame, [0, 8], [0, 1], { extrapolateRight: "clamp" });

  return (
    <AbsoluteFill style={{ opacity: fadeIn, backgroundColor: "#09090b" }}>
      {playWhoosh && whooshSrc && <Audio src={resolveAudioSrc(whooshSrc)} volume={0.32} />}

      <ThreeSceneCanvas
        scene={scene}
        localFrame={localFrame}
        durationFrames={durationFrames}
        globalTimeMs={globalTimeMs}
        captions={captions}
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
  captions,
  scenes,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const overallProgress = Math.min(1, Math.max(0, frame / Math.max(1, durationInFrames)));

  return (
    <AbsoluteFill style={{ backgroundColor: "#09090b" }}>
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
              captions={captions}
              whooshSrc={whooshSrc}
              playWhoosh={idx > 0}
            />
          </Sequence>
        );
      })}

      {/* Word-level Outlined Captions */}
      <KineticCaptions captions={captions} />

      {/* Top Amber Progress Bar */}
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
      </div>
    </AbsoluteFill>
  );
};
