import React from "react";
import { spring, useVideoConfig } from "remotion";

import type { StudioScene } from "../../lib/course-reel-schema";
import { computeBeatState, getAccentColor } from "./MotionStages";

export const TheoryHudOverlay: React.FC<{
  scene: StudioScene;
  localFrame: number;
  globalTimeMs: number;
}> = ({ scene, localFrame, globalTimeMs }) => {
  const { fps } = useVideoConfig();
  const enter = spring({ frame: localFrame, fps, config: { damping: 16, stiffness: 120 } });
  const { activeBeatIdx } = computeBeatState(scene, globalTimeMs, fps);
  const beats = scene.actionBeats ?? [];
  const accent = getAccentColor(scene.accentHue);

  return (
    <div style={{ position: "absolute", inset: 0, pointerEvents: "none", zIndex: 25 }}>
      {/* Clean Top-Left Headline + Chapter Pill */}
      <div
        style={{
          position: "absolute",
          top: 48,
          left: 72,
          right: 620,
          opacity: enter,
          transform: `translateY(${(1 - enter) * 14}px)`,
        }}
      >
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
            padding: "6px 16px",
            borderRadius: 999,
            backgroundColor: "rgba(9,9,11,0.78)",
            border: `1px solid ${accent}66`,
            fontFamily: "Inter, system-ui, sans-serif",
            fontSize: 16,
            fontWeight: 700,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            color: accent,
          }}
        >
          {scene.chapterTitle}
        </div>
        <div
          style={{
            marginTop: 10,
            fontFamily: "Inter, system-ui, sans-serif",
            fontSize: 48,
            fontWeight: 800,
            letterSpacing: "-0.02em",
            lineHeight: 1.1,
            color: "#ffffff",
          }}
        >
          {scene.headline}
        </div>
        {scene.subheadline && (
          <div
            style={{
              marginTop: 6,
              fontFamily: "Georgia, serif",
              fontSize: 22,
              color: "#d4d4d8",
            }}
          >
            {scene.subheadline}
          </div>
        )}
      </div>

      {/* Top-Right Compact Beat Track */}
      {beats.length > 0 && (
        <div
          style={{
            position: "absolute",
            top: 48,
            right: 72,
            display: "flex",
            flexDirection: "column",
            gap: 8,
            width: 390,
          }}
        >
          {beats.slice(0, 3).map((beat, idx) => {
            const isCurrent = idx === activeBeatIdx;
            const isPast = idx < activeBeatIdx;
            return (
              <div
                key={`${beat.label}-${idx}`}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  padding: "10px 16px",
                  borderRadius: 12,
                  backgroundColor: isCurrent ? `${accent}26` : "rgba(15,16,22,0.82)",
                  border: `1px solid ${isCurrent ? accent : "rgba(255,255,255,0.14)"}`,
                  opacity: isCurrent ? 1 : isPast ? 0.65 : 0.38,
                  fontFamily: "Inter, system-ui, sans-serif",
                  fontSize: 18,
                  fontWeight: isCurrent ? 700 : 500,
                  color: isCurrent ? "#ffffff" : "#d4d4d8",
                }}
              >
                <span
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: "50%",
                    backgroundColor: isCurrent ? accent : "rgba(255,255,255,0.28)",
                    flexShrink: 0,
                  }}
                />
                <span>{beat.label}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
