import React, { useMemo } from "react";
import "@fontsource/caveat/600.css";
import "@fontsource/caveat/700.css";
import "@fontsource/patrick-hand/400.css";
import { AbsoluteFill, Audio, Sequence, useCurrentFrame, useVideoConfig } from "remotion";

import { resolveSceneLayout } from "../../lib/whiteboard-layout";
import {
  WB_BACKGROUND,
  WB_CHALK_COLOR,
  WB_MUTED_CHALK,
  WB_SAFE_STAGE,
  resolveElementColor,
  type WhiteboardScene,
  type WhiteboardStoryboard,
} from "../../lib/whiteboard-schema";
import {
  HANDWRITTEN_BODY_FONT,
  HANDWRITTEN_TITLE_FONT,
  WhiteboardBoxElement,
} from "./WhiteboardElements";

const WhiteboardSceneView: React.FC<{
  scene: WhiteboardScene;
  sceneIndex: number;
  totalScenes: number;
  palette: readonly string[];
  elapsedMsInScene: number;
  fps: number;
}> = ({ scene, sceneIndex, totalScenes, palette, elapsedMsInScene, fps }) => {
  const layout = useMemo(() => resolveSceneLayout(scene.elements), [scene.elements]);
  const accent = palette[0] ?? "#f59e0b";

  return (
    <AbsoluteFill>
      {/* Top chapter badge sits cleanly above WB_SAFE_STAGE.top */}
      <div
        style={{
          position: "absolute",
          top: 24,
          left: WB_SAFE_STAGE.left,
          right: 1920 - WB_SAFE_STAGE.right,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          pointerEvents: "none",
        }}
      >
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 12,
            padding: "6px 18px",
            borderRadius: 999,
            border: "1px solid rgba(255,255,255,0.16)",
            backgroundColor: "rgba(24,24,27,0.72)",
          }}
        >
          <span
            style={{
              width: 10,
              height: 10,
              borderRadius: "50%",
              backgroundColor: accent,
            }}
          />
          <span
            style={{
              fontFamily: HANDWRITTEN_TITLE_FONT,
              fontSize: 28,
              fontWeight: 700,
              color: WB_CHALK_COLOR,
              lineHeight: 1,
            }}
          >
            {scene.title}
          </span>
        </div>

        <div
          style={{
            fontFamily: HANDWRITTEN_BODY_FONT,
            fontSize: 24,
            color: WB_MUTED_CHALK,
          }}
        >
          Scene {sceneIndex + 1} / {totalScenes}
        </div>
      </div>

      {/* Per-scene audio stays 100% locked to its Sequence after edits/reordering */}
      {scene.audioUrl ? <Audio src={scene.audioUrl} /> : null}

      {/* Anti-overlap hand-drawn whiteboard elements */}
      {scene.elements.map((el) => (
        <WhiteboardBoxElement
          key={el.id}
          element={el}
          rect={layout.rectsById[el.id]}
          arrowEndpoints={layout.arrowsById[el.id]}
          color={resolveElementColor(el.colorSlot, palette)}
          sceneElapsedMs={elapsedMsInScene}
          fps={fps}
        />
      ))}
    </AbsoluteFill>
  );
};

export const WhiteboardVideo: React.FC<WhiteboardStoryboard> = (props) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const currentMs = (frame / fps) * 1000;

  // Locate active scene
  let activeSceneIndex = 0;
  for (let i = 0; i < props.scenes.length; i++) {
    const s = props.scenes[i];
    if (!s) continue;
    if (currentMs >= s.startMs) {
      activeSceneIndex = i;
    }
  }
  const activeScene = props.scenes[activeSceneIndex];

  // Windowed synchronized word captions strictly inside bottom safe margin
  const captions = props.captions ?? [];
  let activeWordIdx = -1;
  for (let i = 0; i < captions.length; i++) {
    const cap = captions[i];
    if (!cap) continue;
    if (currentMs >= cap.startMs && currentMs <= cap.endMs + 160) {
      activeWordIdx = i;
      break;
    }
    if (currentMs > cap.endMs) {
      activeWordIdx = i;
    }
  }

  const windowSize = 8;
  const pageStart =
    activeWordIdx >= 0
      ? Math.floor(activeWordIdx / windowSize) * windowSize
      : 0;
  const visibleCaptions = captions.slice(pageStart, pageStart + windowSize);
  const highlightColor = props.palette[0] ?? "#f59e0b";

  return (
    <AbsoluteFill
      style={{
        backgroundColor: WB_BACKGROUND,
        overflow: "hidden",
      }}
    >
      {/* Subtle chalkboard grain dots */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          backgroundImage:
            "radial-gradient(rgba(244,244,245,0.08) 1px, transparent 1px)",
          backgroundSize: "32px 32px",
          pointerEvents: "none",
        }}
      />

      {!props.scenes.some((s) => Boolean(s.audioUrl)) && props.audioUrl ? (
        <Audio src={props.audioUrl} />
      ) : null}

      {props.scenes.map((scene, index) => {
        const fromFrame = Math.max(0, Math.round((scene.startMs / 1000) * fps));
        const durationFrames = Math.max(
          15,
          Math.round((scene.durationMs / 1000) * fps),
        );
        return (
          <Sequence
            key={scene.id}
            from={fromFrame}
            durationInFrames={durationFrames}
          >
            <WhiteboardSceneView
              scene={scene}
              sceneIndex={index}
              totalScenes={props.scenes.length}
              palette={props.palette}
              elapsedMsInScene={Math.max(0, currentMs - scene.startMs)}
              fps={fps}
            />
          </Sequence>
        );
      })}

      {/* Synced captions inside the reserved bottom margin (y >= 868) */}
      {visibleCaptions.length > 0 && activeScene && (
        <div
          style={{
            position: "absolute",
            left: WB_SAFE_STAGE.left,
            width: WB_SAFE_STAGE.width,
            bottom: 48,
            minHeight: 88,
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            pointerEvents: "none",
          }}
        >
          <div
            style={{
              display: "inline-flex",
              flexWrap: "wrap",
              justifyContent: "center",
              gap: "8px 14px",
              maxWidth: 1360,
              padding: "14px 30px",
              borderRadius: 18,
              backgroundColor: "rgba(24, 24, 27, 0.88)",
              border: "1px solid rgba(255, 255, 255, 0.14)",
            }}
          >
            {visibleCaptions.map((cap, idx) => {
              const globalIdx = pageStart + idx;
              const isActive = globalIdx === activeWordIdx;
              const isSpoken = globalIdx <= activeWordIdx;
              return (
                <span
                  key={`${cap.startMs}-${idx}`}
                  style={{
                    fontFamily: HANDWRITTEN_BODY_FONT,
                    fontSize: 36,
                    lineHeight: 1.2,
                    color: isActive
                      ? highlightColor
                      : isSpoken
                        ? WB_CHALK_COLOR
                        : WB_MUTED_CHALK,
                    fontWeight: isActive ? 700 : 400,
                    transform: isActive ? "scale(1.06)" : "scale(1)",
                  }}
                >
                  {cap.text}
                </span>
              );
            })}
          </div>
        </div>
      )}
    </AbsoluteFill>
  );
};
