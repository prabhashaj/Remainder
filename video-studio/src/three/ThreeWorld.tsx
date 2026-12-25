import "@react-three/fiber";
import { useThree } from "@react-three/fiber";
import { ThreeCanvas } from "@remotion/three";
import React, { useEffect, useMemo } from "react";
import { interpolate, spring, useVideoConfig } from "remotion";
import * as THREE from "three";

import { VIDEO_HEIGHT, VIDEO_WIDTH, type SceneKind, type StudioScene, type WordCaption } from "../types";
import { ThreeCharacter } from "./ThreeCharacter";
import { ThreeEnvironmentSet } from "./ThreeEnvironments";
import {
  ThreeCutawayMechanism,
  ThreeFlowHighway,
  ThreeScaleComparison,
  ThreeTopicProp,
} from "./ThreeModels";

/** Resolve active action beat index and transient spring pulse from spoken word cues. */
export function computeBeatState(
  scene: StudioScene,
  globalTimeMs: number,
  fps: number,
): { activeBeatIdx: number; beatPulse: number } {
  const beats = scene.actionBeats ?? [];
  if (beats.length === 0) {
    const localProgress = Math.max(0, (globalTimeMs - scene.startMs) / Math.max(1, scene.durationMs));
    return { activeBeatIdx: Math.floor(localProgress * 2), beatPulse: 0 };
  }

  let activeIdx = 0;
  let triggerMs = scene.startMs;

  for (let i = 0; i < beats.length; i++) {
    const cue = beats[i]?.cueMs ?? scene.startMs + (scene.durationMs * i) / beats.length;
    if (globalTimeMs >= cue) {
      activeIdx = i;
      triggerMs = cue;
    }
  }

  const framesSinceCue = Math.max(0, Math.round(((globalTimeMs - triggerMs) / 1000) * fps));
  const pulse =
    framesSinceCue < 24
      ? Math.sin((framesSinceCue / 24) * Math.PI)
      : 0;

  return { activeBeatIdx: activeIdx, beatPulse: pulse };
}

function CameraRig({
  kind,
  localFrame,
  durationFrames,
  activeBeatIdx,
  fps,
}: {
  kind: SceneKind;
  localFrame: number;
  durationFrames: number;
  activeBeatIdx: number;
  fps: number;
}) {
  const { camera } = useThree();
  const progress = Math.min(1, Math.max(0, localFrame / Math.max(1, durationFrames)));
  const beatZoom = Math.min(0.65, activeBeatIdx * 0.25);
  const introSpring = spring({ frame: localFrame, fps, config: { damping: 18, stiffness: 90 } });

  useEffect(() => {
    let x = 0;
    let y = 2.3;
    let z = 7.6;
    let lookY = 1.05;

    if (kind === "scenario_stage" || kind === "synthesis_finale") {
      x = interpolate(progress, [0, 1], [-0.85, 0.85]);
      y = interpolate(progress, [0, 1], [2.45, 2.15]);
      z = interpolate(introSpring, [0, 1], [8.8, 6.8]) - beatZoom;
      lookY = 1.05;
    } else if (kind === "cutaway_mechanism") {
      x = interpolate(progress, [0, 0.5, 1], [-1.3, 0.25, 1.35]);
      y = interpolate(progress, [0, 0.5, 1], [2.5, 1.35, 1.0]);
      z = interpolate(progress, [0, 0.5, 1], [9.2, 8.0, 7.4]) - beatZoom * 0.6;
      lookY = interpolate(progress, [0, 1], [0.45, 0.05]);
    } else if (kind === "flow_highway") {
      x = Math.sin(progress * Math.PI * 0.7 - 0.35) * 2.1;
      y = interpolate(progress, [0, 1], [3.1, 2.4]);
      z = interpolate(progress, [0, 1], [8.7, 7.4]);
      lookY = 0.85;
    } else if (kind === "scale_comparison") {
      x = interpolate(progress, [0, 1], [-0.6, 0.75]);
      y = 2.35;
      z = interpolate(progress, [0, 1], [8.6, 7.6]);
      lookY = 1.0;
    } else if (kind === "anatomy_orbit") {
      const angle = progress * Math.PI * 0.9 - 0.45;
      x = Math.sin(angle) * 5.2;
      z = Math.cos(angle) * 5.2 + 1.2 - beatZoom;
      y = interpolate(progress, [0, 1], [2.4, 1.85]);
      lookY = 1.0;
    }

    camera.position.set(x, y, z);
    camera.lookAt(0, lookY, 0);
  }, [camera, kind, progress, introSpring, beatZoom]);

  return null;
}

export const ThreeSceneCanvas: React.FC<{
  scene: StudioScene;
  localFrame: number;
  durationFrames: number;
  globalTimeMs: number;
  captions: WordCaption[];
}> = ({ scene, localFrame, durationFrames, globalTimeMs, captions }) => {
  const { fps } = useVideoConfig();

  const { activeBeatIdx, beatPulse } = useMemo(
    () => computeBeatState(scene, globalTimeMs, fps),
    [scene, globalTimeMs, fps],
  );

  // Determine exact millisecond voice activity for lip-sync jaw motion
  const isSpeakingNow = useMemo(
    () =>
      captions.some(
        (w) => globalTimeMs >= w.startMs && globalTimeMs <= w.endMs + 45,
      ),
    [captions, globalTimeMs],
  );

  const bgGradient = useMemo(() => {
    if (scene.environment === "nature_lab") {
      return "linear-gradient(180deg, #075985 0%, #0f172a 70%)";
    }
    if (scene.environment === "neural_cosmos") {
      return "radial-gradient(circle at 55% 25%, #1e1b4b 0%, #09090b 78%)";
    }
    if (scene.environment === "server_hall") {
      return "radial-gradient(circle at 50% 25%, #172554 0%, #09090b 78%)";
    }
    return "radial-gradient(circle at 55% 25%, #272013 0%, #09090b 78%)";
  }, [scene.environment]);

  // Explode layers smoothly over anatomy_orbit duration + beat impulses
  const explodeAmount =
    scene.kind === "anatomy_orbit"
      ? interpolate(
          localFrame / Math.max(1, durationFrames),
          [0.08, 0.45, 0.85, 1],
          [0, 1, 1, 0.25],
          { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
        )
      : 0;

  return (
    <div style={{ position: "absolute", inset: 0, background: bgGradient }}>
      <ThreeCanvas
        width={VIDEO_WIDTH}
        height={VIDEO_HEIGHT}
        shadows
        camera={{ fov: 42, position: [0, 2.4, 7.6], near: 0.1, far: 100 }}
        gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping }}
      >
        <CameraRig
          kind={scene.kind}
          localFrame={localFrame}
          durationFrames={durationFrames}
          activeBeatIdx={activeBeatIdx}
          fps={fps}
        />

        {/* Studio Three-Point + Hemisphere Fill Lighting */}
        <hemisphereLight args={["#f8fafc", "#1e293b", 0.95]} />
        <ambientLight intensity={0.55} />
        <directionalLight
          position={[5, 9, 6]}
          intensity={1.75}
          color="#fffbeb"
          castShadow
          shadow-mapSize-width={1024}
          shadow-mapSize-height={1024}
        />
        <pointLight position={[-5, 4, 3]} intensity={1.45} color="#38bdf8" />
        <pointLight position={[4, 3, -2]} intensity={1.5} color="#f59e0b" />

        {scene.kind !== "cutaway_mechanism" && (
          <ThreeEnvironmentSet
            environment={scene.environment}
            localFrame={localFrame}
            fps={fps}
          />
        )}

        {(scene.kind === "scenario_stage" || scene.kind === "synthesis_finale") && (
          <>
            <ThreeCharacter
              localFrame={localFrame}
              fps={fps}
              mood={scene.kind === "synthesis_finale" ? "celebrating" : scene.characterMood}
              isSpeakingNow={isSpeakingNow}
              beatPulse={beatPulse}
              position={[-1.55, 0, 0.5]}
            />
            <ThreeTopicProp
              propKind={scene.propKind}
              localFrame={localFrame}
              fps={fps}
              beatPulse={beatPulse}
              position={[1.55, 1.05, 0.15]}
            />
          </>
        )}

        {scene.kind === "cutaway_mechanism" && (
          <>
            <ThreeCutawayMechanism
              localFrame={localFrame}
              fps={fps}
              beatProgress={Math.min(1, activeBeatIdx * 0.45 + beatPulse)}
            />
            <ThreeCharacter
              localFrame={localFrame}
              fps={fps}
              mood="pointing"
              isSpeakingNow={isSpeakingNow}
              beatPulse={beatPulse}
              position={[-2.95, -1.05, 0.9]}
            />
          </>
        )}

        {scene.kind === "flow_highway" && (
          <ThreeFlowHighway
            nodeCount={scene.diagramNodes?.length ?? 3}
            activeBeatIdx={activeBeatIdx}
            localFrame={localFrame}
            fps={fps}
          />
        )}

        {scene.kind === "scale_comparison" && (
          <>
            <ThreeScaleComparison
              localFrame={localFrame}
              fps={fps}
              activeBeatIdx={activeBeatIdx}
            />
            <ThreeCharacter
              localFrame={localFrame}
              fps={fps}
              mood={activeBeatIdx >= 1 ? "pointing" : "thinking"}
              isSpeakingNow={isSpeakingNow}
              beatPulse={beatPulse}
              position={[-3.2, 0, 0.9]}
              scale={0.85}
            />
          </>
        )}

        {scene.kind === "anatomy_orbit" && (
          <ThreeTopicProp
            propKind={scene.propKind}
            localFrame={localFrame}
            fps={fps}
            beatPulse={beatPulse}
            explodeAmount={explodeAmount}
            position={[0, 1.15, 0]}
          />
        )}
      </ThreeCanvas>
    </div>
  );
};
