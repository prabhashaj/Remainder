import React from "react";
import { spring, useVideoConfig } from "remotion";

import { computeBeatState } from "../three/ThreeWorld";
import type { StudioScene } from "../types";

/**
 * Clean 1920x1080 widescreen HUD overlay displaying headline context,
 * audio-synced Beat Callout cards on the right, and diagram/cutaway/scale labels.
 * Zero code blocks rendered — pure conceptual visuals.
 */
export const TheoryHudOverlay: React.FC<{
  scene: StudioScene;
  localFrame: number;
  globalTimeMs: number;
}> = ({ scene, localFrame, globalTimeMs }) => {
  const { fps } = useVideoConfig();
  const enter = spring({ frame: localFrame, fps, config: { damping: 15, stiffness: 120 } });
  const { activeBeatIdx } = computeBeatState(scene, globalTimeMs, fps);
  const beats = scene.actionBeats ?? [];

  return (
    <div style={{ position: "absolute", inset: 0, pointerEvents: "none", zIndex: 25 }}>
      {/* Top-Left Minimal Headline Banner */}
      <div
        style={{
          position: "absolute",
          top: 54,
          left: 72,
          maxWidth: 960,
          opacity: enter,
          transform: `translateY(${(1 - enter) * 18}px)`,
        }}
      >
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 10,
            padding: "8px 18px",
            borderRadius: 999,
            backgroundColor: "rgba(9,9,11,0.72)",
            border: "1px solid rgba(251,191,36,0.4)",
            fontFamily: "Inter, system-ui, sans-serif",
            fontSize: 18,
            fontWeight: 700,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            color: "#fbbf24",
          }}
        >
          {scene.chapterTitle}
        </div>
        <div
          style={{
            marginTop: 12,
            fontFamily: "Inter, system-ui, sans-serif",
            fontSize: 52,
            fontWeight: 800,
            letterSpacing: "-0.02em",
            lineHeight: 1.1,
            color: "#ffffff",
            textShadow: "0 6px 24px rgba(0,0,0,0.75)",
          }}
        >
          {scene.headline}
        </div>
        {scene.subheadline && (
          <div
            style={{
              marginTop: 8,
              fontFamily: "Georgia, serif",
              fontSize: 24,
              color: "#e4e4e7",
              textShadow: "0 4px 16px rgba(0,0,0,0.8)",
            }}
          >
            {scene.subheadline}
          </div>
        )}
      </div>

      {/* Audio-Synced Live Beat Callouts (Top-Right) */}
      {beats.length > 0 && scene.kind !== "flow_highway" && (
        <div
          style={{
            position: "absolute",
            top: 215,
            right: 78,
            display: "flex",
            flexDirection: "column",
            gap: 12,
            width: 460,
          }}
        >
          {beats.slice(0, 3).map((beat, idx) => {
            const isCurrent = idx === activeBeatIdx;
            const isPast = idx < activeBeatIdx;
            return (
              <div
                key={`${beat.label}-${idx}`}
                style={{
                  padding: "14px 20px",
                  borderRadius: 16,
                  backgroundColor: isCurrent
                    ? "rgba(251,191,36,0.18)"
                    : "rgba(9,9,11,0.74)",
                  border: isCurrent
                    ? "1.5px solid rgba(251,191,36,0.85)"
                    : "1px solid rgba(255,255,255,0.14)",
                  opacity: isCurrent ? 1 : isPast ? 0.72 : 0.4,
                  transform: isCurrent ? "translateX(-8px)" : "translateX(0px)",
                  fontFamily: "Inter, system-ui, sans-serif",
                  fontSize: 22,
                  fontWeight: isCurrent ? 700 : 500,
                  color: isCurrent ? "#fef3c7" : "#e4e4e7",
                  boxShadow: isCurrent ? "0 12px 32px rgba(245,158,11,0.2)" : "none",
                }}
              >
                {beat.label}
              </div>
            );
          })}
        </div>
      )}

      {/* Cutaway Cross-Section Labels */}
      {scene.kind === "cutaway_mechanism" && (
        <>
          {scene.cutawayTopLabel && (
            <div
              style={{
                position: "absolute",
                top: 215,
                left: 520,
                padding: "10px 20px",
                borderRadius: 12,
                backgroundColor: "rgba(9,9,11,0.82)",
                border: "1px solid rgba(255,255,255,0.22)",
                fontFamily: "Inter, system-ui, sans-serif",
                fontSize: 22,
                fontWeight: 700,
                color: "#f4f4f5",
              }}
            >
              ↑ {scene.cutawayTopLabel}
            </div>
          )}
          {scene.cutawayBottomLabel && (
            <div
              style={{
                position: "absolute",
                bottom: 188,
                right: 84,
                padding: "10px 20px",
                borderRadius: 12,
                backgroundColor: "rgba(9,9,11,0.86)",
                border: "1px solid rgba(251,191,36,0.55)",
                fontFamily: "Inter, system-ui, sans-serif",
                fontSize: 22,
                fontWeight: 700,
                color: "#fbbf24",
              }}
            >
              ↓ {scene.cutawayBottomLabel}
            </div>
          )}
        </>
      )}

      {/* Scale Comparison Labels */}
      {scene.kind === "scale_comparison" && (
        <div
          style={{
            position: "absolute",
            left: 340,
            right: 220,
            bottom: 195,
            display: "flex",
            justifyContent: "space-between",
            gap: 40,
          }}
        >
          <div
            style={{
              padding: "12px 24px",
              borderRadius: 14,
              backgroundColor: "rgba(9,9,11,0.82)",
              border: "1px solid rgba(148,163,184,0.4)",
              fontFamily: "Inter, system-ui, sans-serif",
              fontSize: 24,
              fontWeight: 700,
              color: "#cbd5e1",
            }}
          >
            {scene.leftLabel || "Traditional Approach"}
          </div>
          <div
            style={{
              padding: "12px 24px",
              borderRadius: 14,
              backgroundColor: "rgba(9,9,11,0.86)",
              border: "1px solid rgba(251,191,36,0.6)",
              fontFamily: "Inter, system-ui, sans-serif",
              fontSize: 24,
              fontWeight: 700,
              color: "#fbbf24",
            }}
          >
            {scene.rightLabel || "Optimized Approach"}
          </div>
        </div>
      )}

      {/* Diagram Node Labels for Flow Highway */}
      {scene.kind === "flow_highway" && scene.diagramNodes && (
        <div
          style={{
            position: "absolute",
            left: 110,
            right: 110,
            bottom: 195,
            display: "flex",
            justifyContent: "space-around",
            gap: 24,
          }}
        >
          {scene.diagramNodes.map((n, idx) => {
            const isLit = idx === activeBeatIdx % Math.max(1, scene.diagramNodes?.length ?? 1);
            return (
              <div
                key={n.id}
                style={{
                  flex: 1,
                  maxWidth: 360,
                  padding: "16px 20px",
                  borderRadius: 16,
                  backgroundColor: isLit ? "rgba(251,191,36,0.16)" : "rgba(9,9,11,0.82)",
                  border: isLit
                    ? "1.5px solid rgba(251,191,36,0.8)"
                    : "1px solid rgba(255,255,255,0.18)",
                  textAlign: "center",
                }}
              >
                <div
                  style={{
                    fontFamily: "Inter, system-ui, sans-serif",
                    fontSize: 15,
                    fontWeight: 700,
                    textTransform: "uppercase",
                    color: "#fbbf24",
                  }}
                >
                  {n.role || `Stage ${idx + 1}`}
                </div>
                <div
                  style={{
                    marginTop: 4,
                    fontFamily: "Inter, system-ui, sans-serif",
                    fontSize: 25,
                    fontWeight: 700,
                    color: "#ffffff",
                  }}
                >
                  {n.label}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Synthesis Finale Highlight Pills */}
      {scene.kind === "synthesis_finale" &&
        scene.highlights &&
        scene.highlights.length > 0 &&
        beats.length === 0 && (
          <div
            style={{
              position: "absolute",
              top: 230,
              right: 84,
              display: "flex",
              flexDirection: "column",
              gap: 14,
              maxWidth: 520,
            }}
          >
            {scene.highlights.slice(0, 3).map((item, idx) => (
              <div
                key={`${item}-${idx}`}
                style={{
                  padding: "16px 24px",
                  borderRadius: 16,
                  backgroundColor: "rgba(9,9,11,0.78)",
                  border: "1px solid rgba(251,191,36,0.35)",
                  fontFamily: "Inter, system-ui, sans-serif",
                  fontSize: 24,
                  fontWeight: 600,
                  color: "#fef3c7",
                }}
              >
                {item}
              </div>
            ))}
          </div>
        )}
    </div>
  );
};
