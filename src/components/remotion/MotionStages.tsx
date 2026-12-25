import React, { useMemo } from "react";
import { interpolate, spring, useVideoConfig } from "remotion";

import type { StudioScene } from "../../lib/course-reel-schema";

const PALETTE = ["#fbbf24", "#38bdf8", "#34d399", "#a78bfa"] as const;

export function getAccentColor(hue: StudioScene["accentHue"]): string {
  switch (hue) {
    case "cyan":
      return "#38bdf8";
    case "emerald":
      return "#34d399";
    case "violet":
      return "#a78bfa";
    default:
      return "#fbbf24";
  }
}

export function computeBeatState(
  scene: StudioScene,
  globalTimeMs: number,
  fps: number,
): { activeBeatIdx: number; beatPulse: number } {
  const beats = scene.actionBeats ?? [];
  if (beats.length === 0) {
    const localProgress = Math.max(
      0,
      (globalTimeMs - scene.startMs) / Math.max(1, scene.durationMs),
    );
    return { activeBeatIdx: Math.floor(localProgress * 3), beatPulse: 0 };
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
  const pulse = framesSinceCue < 22 ? Math.sin((framesSinceCue / 22) * Math.PI) : 0;

  return { activeBeatIdx: activeIdx, beatPulse: pulse };
}

/* =========================================================================
   1. PARTICLE CLUSTERING (K-Means, Embeddings, Segmentation, Grouping)
   ========================================================================= */
const ParticleClusteringStage: React.FC<{
  scene: StudioScene;
  localFrame: number;
  durationFrames: number;
  activeBeatIdx: number;
}> = ({ scene, localFrame, durationFrames, activeBeatIdx }) => {
  const { fps } = useVideoConfig();
  const progress = Math.min(1, Math.max(0, localFrame / Math.max(1, durationFrames)));

  const clusterNames = scene.clusterNames?.length
    ? scene.clusterNames.slice(0, 4)
    : ["Cluster A", "Cluster B", "Cluster C"];

  const centroids = useMemo(() => {
    const presets: Array<{ x: number; y: number; initX: number; initY: number }> = [
      { x: 295, y: 205, initX: 430, initY: 310 },
      { x: 775, y: 165, initX: 640, initY: 320 },
      { x: 560, y: 405, initX: 470, initY: 165 },
      { x: 865, y: 385, initX: 730, initY: 270 },
    ];
    return clusterNames.map((name, idx) => ({
      name,
      color: PALETTE[idx % PALETTE.length] ?? "#fbbf24",
      x: presets[idx]?.x ?? 520,
      y: presets[idx]?.y ?? 280,
      initX: presets[idx]?.initX ?? 500,
      initY: presets[idx]?.initY ?? 260,
    }));
  }, [clusterNames]);

  const points = useMemo(() => {
    return Array.from({ length: 24 }).map((_, i) => {
      const cIdx = i % centroids.length;
      const c = centroids[cIdx]!;
      const angle = (i * 137.5 * Math.PI) / 180;
      const rawX = 180 + ((i * 193) % 760);
      const rawY = 95 + ((i * 127) % 370);
      const targetX = c.x + Math.cos(angle) * (42 + (i % 4) * 18);
      const targetY = c.y + Math.sin(angle) * (36 + (i % 3) * 16);
      return { rawX, rawY, targetX, targetY, cIdx, color: c.color };
    });
  }, [centroids]);

  const showCentroids = progress >= 0.16 || activeBeatIdx >= 1;
  const centroidMove = interpolate(progress, [0.3, 0.72], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const clusterGather = interpolate(progress, [0.25, 0.78], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const centroidSpring = spring({
    frame: Math.max(0, localFrame - Math.round(durationFrames * 0.16)),
    fps,
    config: { damping: 12, stiffness: 130 },
  });

  return (
    <div style={{ position: "relative", width: 1120, height: 560 }}>
      <svg viewBox="0 0 1120 560" style={{ width: "100%", height: "100%", overflow: "visible" }}>
        <line x1="90" y1="490" x2="1040" y2="490" stroke="rgba(255,255,255,0.28)" strokeWidth="2.5" />
        <line x1="90" y1="490" x2="90" y2="45" stroke="rgba(255,255,255,0.28)" strokeWidth="2.5" />
        <text x="560" y="534" textAnchor="middle" fill="#a1a1aa" fontSize="20" fontWeight="600">
          {scene.axisX || "Feature Dimension X"}
        </text>
        <text
          x="44"
          y="270"
          textAnchor="middle"
          fill="#a1a1aa"
          fontSize="20"
          fontWeight="600"
          transform="rotate(-90 44 270)"
        >
          {scene.axisY || "Feature Dimension Y"}
        </text>

        {/* Moving Centroid Trails & Final Cluster Halos */}
        {centroids.map((c, idx) => {
          const cx = interpolate(centroidMove, [0, 1], [c.initX, c.x]);
          const cy = interpolate(centroidMove, [0, 1], [c.initY, c.y]);
          const countInGroup = points.filter((p) => p.cIdx === idx).length;
          return (
            <g key={c.name}>
              {showCentroids && centroidMove > 0.05 && (
                <line
                  x1={c.initX}
                  y1={c.initY}
                  x2={cx}
                  y2={cy}
                  stroke={c.color}
                  strokeOpacity={0.35}
                  strokeWidth="2.5"
                  strokeDasharray="6 6"
                />
              )}
              {clusterGather > 0.3 && (
                <g opacity={Math.min(1, (clusterGather - 0.3) * 1.45)}>
                  <circle
                    cx={cx}
                    cy={cy}
                    r={126 * Math.min(1, clusterGather)}
                    fill={c.color}
                    fillOpacity={0.12}
                    stroke={c.color}
                    strokeOpacity={0.62}
                    strokeWidth="2.5"
                    strokeDasharray="8 6"
                  />
                  <rect
                    x={cx - 88}
                    y={cy - 160}
                    width="176"
                    height="32"
                    rx="16"
                    fill="rgba(9,10,15,0.92)"
                    stroke={c.color}
                    strokeOpacity="0.6"
                  />
                  <text
                    x={cx}
                    y={cy - 139}
                    textAnchor="middle"
                    fill={c.color}
                    fontSize="17"
                    fontWeight="700"
                  >
                    {c.name} ({countInGroup})
                  </text>
                </g>
              )}
            </g>
          );
        })}

        {/* Assignment Rays from Points to Live Moving Centroids */}
        {showCentroids &&
          points.map((p, idx) => {
            const c = centroids[p.cIdx]!;
            const cx = interpolate(centroidMove, [0, 1], [c.initX, c.x]);
            const cy = interpolate(centroidMove, [0, 1], [c.initY, c.y]);
            const driftX = Math.sin(localFrame * 0.06 + idx) * 4;
            const driftY = Math.cos(localFrame * 0.05 + idx) * 4;
            const px = interpolate(clusterGather, [0, 1], [p.rawX, p.targetX]) + driftX;
            const py = interpolate(clusterGather, [0, 1], [p.rawY, p.targetY]) + driftY;
            return (
              <line
                key={`ray-${idx}`}
                x1={px}
                y1={py}
                x2={cx}
                y2={cy}
                stroke={p.color}
                strokeOpacity={0.34 * (1 - clusterGather * 0.45)}
                strokeWidth="1.6"
                strokeDasharray="4 4"
              />
            );
          })}

        {/* Animated Data Particles */}
        {points.map((p, idx) => {
          const driftX = Math.sin(localFrame * 0.06 + idx) * 4;
          const driftY = Math.cos(localFrame * 0.05 + idx) * 4;
          const px = interpolate(clusterGather, [0, 1], [p.rawX, p.targetX]) + driftX;
          const py = interpolate(clusterGather, [0, 1], [p.rawY, p.targetY]) + driftY;
          const activeColor = clusterGather > 0.12 ? p.color : "#e4e4e7";
          return (
            <circle
              key={`pt-${idx}`}
              cx={px}
              cy={py}
              r={10.5}
              fill={activeColor}
              stroke="#09090b"
              strokeWidth="2.5"
            />
          );
        })}

        {/* Moving Centroid Beacons */}
        {showCentroids &&
          centroids.map((c, idx) => {
            const cx = interpolate(centroidMove, [0, 1], [c.initX, c.x]);
            const cy = interpolate(centroidMove, [0, 1], [c.initY, c.y]);
            return (
              <g
                key={`c-${idx}`}
                transform={`translate(${cx}, ${cy}) scale(${centroidSpring})`}
              >
                <circle r="24" fill={c.color} fillOpacity="0.22" />
                <polygon
                  points="0,-15 4.5,-4.5 15,-4.5 6.5,3 9.5,14 0,7.5 -9.5,14 -6.5,3 -15,-4.5 -4.5,-4.5"
                  fill={c.color}
                  stroke="#09090b"
                  strokeWidth="2"
                />
              </g>
            );
          })}
      </svg>
    </div>
  );
};

/* =========================================================================
   2. CURVE LANDSCAPE (Gradient Descent, Loss Valleys, Scaling Curves)
   ========================================================================= */
function evalCurveY(shape: NonNullable<StudioScene["curveShape"]>, u: number): number {
  if (shape === "valley") return Math.max(125, 435 - Math.pow(u * 2 - 1.15, 2) * 265);
  if (shape === "growth") return 460 - Math.pow(u, 1.8) * 350;
  if (shape === "sigmoid") return 460 - 340 / (1 + Math.exp(-(u * 10 - 5)));
  if (shape === "bell") return 460 - 330 * Math.exp(-Math.pow((u - 0.5) * 4, 2));
  return 280 - Math.sin(u * Math.PI * 2.5) * 140;
}

const CurveLandscapeStage: React.FC<{
  scene: StudioScene;
  localFrame: number;
  durationFrames: number;
}> = ({ scene, localFrame, durationFrames }) => {
  const shape = scene.curveShape ?? "valley";
  const accent = getAccentColor(scene.accentHue);
  const progress = Math.min(1, Math.max(0, localFrame / Math.max(1, durationFrames)));

  const pathPoints = useMemo(() => {
    const pts: Array<{ x: number; y: number }> = [];
    for (let i = 0; i <= 40; i++) {
      const u = i / 40;
      const x = 130 + u * 880;
      pts.push({ x, y: evalCurveY(shape, u) });
    }
    return pts;
  }, [shape]);

  const dPath = useMemo(
    () =>
      pathPoints
        .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
        .join(" "),
    [pathPoints],
  );

  const areaPath = `${dPath} L 1010 475 L 130 475 Z`;

  const markerU =
    shape === "valley"
      ? interpolate(progress, [0.1, 0.85], [0.12, 0.575], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        })
      : interpolate(progress, [0.1, 0.88], [0.06, 0.92], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        });

  const markerIdx = Math.min(40, Math.max(0, Math.round(markerU * 40)));
  const markerPos = pathPoints[markerIdx] ?? { x: 520, y: 260 };
  const prevPos = pathPoints[Math.max(0, markerIdx - 2)] ?? markerPos;
  const nextPos = pathPoints[Math.min(40, markerIdx + 2)] ?? markerPos;
  const tangentAngleDeg =
    (Math.atan2(nextPos.y - prevPos.y, Math.max(1, nextPos.x - prevPos.x)) * 180) / Math.PI;

  const drawReveal = interpolate(progress, [0, 0.25], [1400, 0], { extrapolateRight: "clamp" });
  const markers = scene.markerLabels ?? ["Initial State", "Optimal Point"];

  return (
    <div style={{ position: "relative", width: 1120, height: 550 }}>
      <svg viewBox="0 0 1120 550" style={{ width: "100%", height: "100%", overflow: "visible" }}>
        <defs>
          <linearGradient id={`area-${scene.id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={accent} stopOpacity="0.34" />
            <stop offset="100%" stopColor={accent} stopOpacity="0.01" />
          </linearGradient>
        </defs>

        <line x1="100" y1="475" x2="1040" y2="475" stroke="rgba(255,255,255,0.28)" strokeWidth="2.5" />
        <line x1="100" y1="475" x2="100" y2="55" stroke="rgba(255,255,255,0.28)" strokeWidth="2.5" />
        <text x="570" y="520" textAnchor="middle" fill="#a1a1aa" fontSize="20" fontWeight="600">
          {scene.axisX || "Parameter / Time"}
        </text>
        <text
          x="52"
          y="265"
          textAnchor="middle"
          fill="#a1a1aa"
          fontSize="20"
          fontWeight="600"
          transform="rotate(-90 52 265)"
        >
          {scene.axisY || "Cost / Metric"}
        </text>

        <path d={areaPath} fill={`url(#area-${scene.id})`} opacity={interpolate(progress, [0.1, 0.3], [0, 1], { extrapolateRight: "clamp" })} />

        <path
          d={dPath}
          fill="none"
          stroke={accent}
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray="1400"
          strokeDashoffset={drawReveal}
        />

        {/* Breadcrumb Step Trail */}
        {[0.18, 0.32, 0.48, 0.65].map((stepT, i) => {
          if (progress < stepT) return null;
          const uStep =
            shape === "valley"
              ? interpolate(stepT, [0.1, 0.85], [0.12, 0.575])
              : interpolate(stepT, [0.1, 0.88], [0.06, 0.92]);
          const p = pathPoints[Math.round(uStep * 40)];
          if (!p) return null;
          return <circle key={`trail-${i}`} cx={p.x} cy={p.y} r="6" fill={accent} fillOpacity="0.45" />;
        })}

        {/* Vertical + Horizontal Projection Crosshair */}
        <line
          x1={markerPos.x}
          y1={markerPos.y}
          x2={markerPos.x}
          y2="475"
          stroke={accent}
          strokeOpacity="0.42"
          strokeWidth="2"
          strokeDasharray="6 6"
        />
        <line
          x1="100"
          y1={markerPos.y}
          x2={markerPos.x}
          y2={markerPos.y}
          stroke={accent}
          strokeOpacity="0.28"
          strokeWidth="1.5"
          strokeDasharray="6 6"
        />

        {/* Rotating Tangent Slope Vector */}
        <g transform={`translate(${markerPos.x}, ${markerPos.y}) rotate(${tangentAngleDeg})`}>
          <line x1="-68" y1="0" x2="68" y2="0" stroke="#38bdf8" strokeWidth="3.5" strokeLinecap="round" />
          <polygon points="68,-6 80,0 68,6" fill="#38bdf8" />
        </g>

        {/* Glowing Active Orb */}
        <circle cx={markerPos.x} cy={markerPos.y} r="30" fill={accent} fillOpacity="0.24" />
        <circle
          cx={markerPos.x}
          cy={markerPos.y}
          r="14"
          fill={accent}
          stroke="#ffffff"
          strokeWidth="3"
        />

        {/* Dynamic Marker Tag */}
        <g transform={`translate(${markerPos.x}, ${Math.max(70, markerPos.y - 46)})`}>
          <rect x="-118" y="-22" width="236" height="38" rx="12" fill="rgba(9,10,15,0.92)" stroke={accent} />
          <text x="0" y="3" textAnchor="middle" fill="#ffffff" fontSize="18" fontWeight="700">
            {progress < 0.55 ? (markers[0] ?? "Moving") : (markers[1] ?? "Converged")}
          </text>
        </g>
      </svg>
    </div>
  );
};

/* =========================================================================
   3. DATA TRANSFORMATION (Buffers, Sorting, LSM Compaction, Queues)
   ========================================================================= */
const DataTransformationStage: React.FC<{
  scene: StudioScene;
  localFrame: number;
  durationFrames: number;
  activeBeatIdx: number;
}> = ({ scene, localFrame, durationFrames, activeBeatIdx }) => {
  const accent = getAccentColor(scene.accentHue);
  const progress = Math.min(1, Math.max(0, localFrame / Math.max(1, durationFrames)));
  const inputs = scene.inputItems?.slice(0, 4) ?? ["Item A", "Item B", "Item C"];
  const outputs = scene.outputLayers?.slice(0, 3) ?? ["Sorted Batch 1", "Merged Storage"];

  return (
    <div style={{ position: "relative", width: 1180 }}>
      {/* SVG Bezier Signal Streams Connecting Left -> Center -> Right */}
      <svg
        viewBox="0 0 1180 380"
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }}
      >
        {inputs.map((_, idx) => {
          const yStart = 90 + idx * 80;
          const tPacket = (progress * 2.2 + idx * 0.28) % 1;
          const px = 340 + tPacket * 145;
          const py = yStart + (190 - yStart) * tPacket;
          return (
            <g key={`in-wire-${idx}`}>
              <path
                d={`M 340 ${yStart} C 410 ${yStart}, 415 190, 485 190`}
                fill="none"
                stroke={PALETTE[idx % PALETTE.length]}
                strokeOpacity="0.4"
                strokeWidth="2.5"
              />
              <circle cx={px} cy={py} r="6" fill={PALETTE[idx % PALETTE.length]} />
            </g>
          );
        })}
        {outputs.map((_, idx) => {
          const yEnd = 115 + idx * 95;
          const tPacket = (progress * 2.2 + 0.5 + idx * 0.25) % 1;
          const px = 695 + tPacket * 125;
          const py = 190 + (yEnd - 190) * tPacket;
          return (
            <g key={`out-wire-${idx}`}>
              <path
                d={`M 695 190 C 760 190, 765 ${yEnd}, 820 ${yEnd}`}
                fill="none"
                stroke={accent}
                strokeOpacity="0.48"
                strokeWidth="2.8"
              />
              <circle cx={px} cy={py} r="6.5" fill={accent} />
            </g>
          );
        })}
      </svg>

      <div
        style={{
          position: "relative",
          zIndex: 2,
          display: "grid",
          gridTemplateColumns: "1fr 0.72fr 1.1fr",
          alignItems: "center",
          gap: 36,
          width: 1180,
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div style={{ fontSize: 18, fontWeight: 700, color: "#a1a1aa", textTransform: "uppercase" }}>
            Incoming Stream
          </div>
          {inputs.map((item, idx) => {
            const slide = interpolate(progress, [idx * 0.08, 0.35 + idx * 0.08], [0, 1], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            });
            return (
              <div
                key={`${item}-${idx}`}
                style={{
                  padding: "16px 22px",
                  borderRadius: 14,
                  backgroundColor: "rgba(24,24,30,0.9)",
                  border: `1.5px solid ${PALETTE[idx % PALETTE.length]}`,
                  color: "#ffffff",
                  fontSize: 22,
                  fontWeight: 600,
                  transform: `translateX(${slide * 18}px)`,
                }}
              >
                {item}
              </div>
            );
          })}
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            padding: "36px 24px",
            borderRadius: 24,
            backgroundColor: "rgba(9,10,15,0.95)",
            border: `2px solid ${accent}`,
            boxShadow: `0 0 ${28 + (activeBeatIdx % 2) * 18}px ${accent}45`,
            textAlign: "center",
          }}
        >
          <div
            style={{
              width: 62,
              height: 62,
              borderRadius: "50%",
              border: `4px solid ${accent}`,
              borderTopColor: "transparent",
              transform: `rotate(${localFrame * 6}deg)`,
              marginBottom: 18,
            }}
          />
          <div style={{ fontSize: 24, fontWeight: 800, color: accent }}>
            {scene.processorLabel || "Transform Engine"}
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div style={{ fontSize: 18, fontWeight: 700, color: accent, textTransform: "uppercase" }}>
            Structured Result
          </div>
          {outputs.map((layer, idx) => {
            const reveal = interpolate(progress, [0.3 + idx * 0.16, 0.55 + idx * 0.16], [0.25, 1], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            });
            return (
              <div
                key={`${layer}-${idx}`}
                style={{
                  padding: "20px 24px",
                  borderRadius: 16,
                  backgroundColor: "rgba(251,191,36,0.14)",
                  border: `1.5px solid ${accent}`,
                  color: "#fef3c7",
                  fontSize: 24,
                  fontWeight: 700,
                  opacity: reveal,
                  transform: `scale(${0.92 + reveal * 0.08})`,
                }}
              >
                {layer}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

/* =========================================================================
   4. NETWORK ATTENTION (Weighted Signal Graph & Nodes)
   ========================================================================= */
const NetworkAttentionStage: React.FC<{
  scene: StudioScene;
  localFrame: number;
  activeBeatIdx: number;
}> = ({ scene, localFrame, activeBeatIdx }) => {
  const { fps } = useVideoConfig();
  const accent = getAccentColor(scene.accentHue);
  const nodes = scene.diagramNodes?.slice(0, 5) ?? [
    { id: "n1", label: "Input", role: "Signal" },
    { id: "n2", label: "Core", role: "Process" },
    { id: "n3", label: "Output", role: "Result" },
  ];

  const positioned = useMemo(() => {
    const count = nodes.length;
    return nodes.map((n, i) => {
      const x = count === 1 ? 560 : 140 + (i / (count - 1)) * 840;
      const y = count >= 4 && i % 2 === 1 ? 180 : count >= 3 && i === 1 ? 210 : 320;
      return { ...n, x, y };
    });
  }, [nodes]);

  const links = useMemo(() => {
    if (scene.links && scene.links.length > 0) return scene.links;
    return positioned.slice(0, -1).map((n, idx) => ({
      from: n.id,
      to: positioned[idx + 1]!.id,
      weight: 2,
    }));
  }, [scene.links, positioned]);

  const t = localFrame / fps;

  return (
    <div style={{ position: "relative", width: 1120, height: 500 }}>
      <svg viewBox="0 0 1120 500" style={{ width: "100%", height: "100%", overflow: "visible" }}>
        {links.map((lk, idx) => {
          const a = positioned.find((n) => n.id === lk.from);
          const b = positioned.find((n) => n.id === lk.to);
          if (!a || !b) return null;
          const cx = (a.x + b.x) / 2;
          const cy = Math.min(a.y, b.y) - 85;
          const pathD = `M ${a.x} ${a.y} Q ${cx} ${cy} ${b.x} ${b.y}`;
          const pulseU = (t * 0.6 + idx * 0.25) % 1;
          const px =
            (1 - pulseU) * (1 - pulseU) * a.x +
            2 * (1 - pulseU) * pulseU * cx +
            pulseU * pulseU * b.x;
          const py =
            (1 - pulseU) * (1 - pulseU) * a.y +
            2 * (1 - pulseU) * pulseU * cy +
            pulseU * pulseU * b.y;

          return (
            <g key={`${lk.from}-${lk.to}-${idx}`}>
              <path
                d={pathD}
                fill="none"
                stroke={accent}
                strokeOpacity="0.55"
                strokeWidth={2 + lk.weight * 1.4}
              />
              <circle cx={px} cy={py} r="9" fill="#38bdf8" />
            </g>
          );
        })}

        {positioned.map((n, idx) => {
          const lit = idx === activeBeatIdx % positioned.length;
          return (
            <g key={n.id} transform={`translate(${n.x}, ${n.y})`}>
              {lit && <circle r="86" fill={accent} fillOpacity="0.16" />}
              <rect
                x="-110"
                y="-50"
                width="220"
                height="100"
                rx="20"
                fill={lit ? "rgba(251,191,36,0.22)" : "rgba(24,24,27,0.92)"}
                stroke={lit ? accent : "rgba(255,255,255,0.25)"}
                strokeWidth={lit ? "3" : "1.8"}
              />
              <text
                y="-10"
                textAnchor="middle"
                fill={accent}
                fontSize="15"
                fontWeight="700"
              >
                {(n.role || `Step ${idx + 1}`).toUpperCase()}
              </text>
              <text y="22" textAnchor="middle" fill="#ffffff" fontSize="22" fontWeight="700">
                {n.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};

/* =========================================================================
   5. CYCLE FEEDBACK (Iterative Loops, RL, Biology Cycles)
   ========================================================================= */
const CycleFeedbackStage: React.FC<{
  scene: StudioScene;
  localFrame: number;
  durationFrames: number;
}> = ({ scene, localFrame, durationFrames }) => {
  const accent = getAccentColor(scene.accentHue);
  const nodes = scene.diagramNodes?.slice(0, 5) ?? [
    { id: "c1", label: "Observe", role: "Step 1" },
    { id: "c2", label: "Evaluate", role: "Step 2" },
    { id: "c3", label: "Refine", role: "Step 3" },
  ];
  const progress = Math.min(1, Math.max(0, localFrame / Math.max(1, durationFrames)));
  const activeIdx = Math.floor(progress * nodes.length * 1.5) % nodes.length;
  const iterationNum = Math.min(4, Math.floor(progress * 4) + 1);
  const cx = 560;
  const cy = 265;
  const radius = 185;
  const angle = progress * Math.PI * 2.4 - Math.PI / 2;

  return (
    <div style={{ position: "relative", width: 1120, height: 530 }}>
      <svg viewBox="0 0 1120 530" style={{ width: "100%", height: "100%", overflow: "visible" }}>
        <circle
          cx={cx}
          cy={cy}
          r={radius}
          fill="none"
          stroke={accent}
          strokeOpacity="0.32"
          strokeWidth="6"
          strokeDasharray="12 10"
        />
        <circle
          cx={cx}
          cy={cy}
          r={78}
          fill="rgba(16,18,26,0.9)"
          stroke={accent}
          strokeOpacity="0.45"
          strokeWidth="2"
        />
        <text x={cx} y={cy - 8} textAnchor="middle" fill={accent} fontSize="15" fontWeight="700">
          ITERATION
        </text>
        <text x={cx} y={cy + 24} textAnchor="middle" fill="#ffffff" fontSize="28" fontWeight="800">
          Pass {iterationNum}
        </text>

        <circle
          cx={cx + Math.cos(angle) * radius}
          cy={cy + Math.sin(angle) * radius}
          r="20"
          fill="#38bdf8"
          fillOpacity="0.25"
        />
        <circle
          cx={cx + Math.cos(angle) * radius}
          cy={cy + Math.sin(angle) * radius}
          r="11"
          fill="#38bdf8"
          stroke="#ffffff"
          strokeWidth="2.5"
        />

        {nodes.map((n, idx) => {
          const theta = (idx / nodes.length) * Math.PI * 2 - Math.PI / 2;
          const x = cx + Math.cos(theta) * radius;
          const y = cy + Math.sin(theta) * radius;
          const lit = idx === activeIdx;
          return (
            <g key={n.id} transform={`translate(${x}, ${y})`}>
              {lit && <circle r="86" fill={accent} fillOpacity="0.12" />}
              <rect
                x="-116"
                y="-42"
                width="232"
                height="84"
                rx="18"
                fill={lit ? "rgba(251,191,36,0.22)" : "rgba(18,19,26,0.95)"}
                stroke={lit ? accent : "rgba(255,255,255,0.24)"}
                strokeWidth={lit ? "3" : "1.8"}
              />
              <text y="-12" textAnchor="middle" fill={accent} fontSize="14" fontWeight="700">
                {(n.role || `STEP 0${idx + 1}`).toUpperCase()}
              </text>
              <text y="18" textAnchor="middle" fill="#ffffff" fontSize="22" fontWeight="700">
                {n.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};

/* =========================================================================
   6. SPLIT CONTRAST (Dual Live Simulation Race: Slow vs Optimal)
   ========================================================================= */
const SplitContrastStage: React.FC<{
  scene: StudioScene;
  localFrame: number;
  durationFrames: number;
}> = ({ scene, localFrame, durationFrames }) => {
  const accent = getAccentColor(scene.accentHue);
  const progress = Math.min(1, Math.max(0, localFrame / Math.max(1, durationFrames)));

  const slowPct = Math.min(40, Math.round(progress * 44));
  const fastPct = Math.min(98, Math.round(progress * 118));
  const jitterX = Math.sin(localFrame * 0.4) * 5;

  return (
    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 40, width: 1180 }}>
      {/* Left: Naive / Bottleneck */}
      <div
        style={{
          padding: 36,
          borderRadius: 24,
          backgroundColor: "rgba(18,18,24,0.92)",
          border: "1.5px solid rgba(251,113,133,0.45)",
          boxShadow: "0 16px 40px rgba(0,0,0,0.4)",
        }}
      >
        <div style={{ fontSize: 16, fontWeight: 700, color: "#fb7185", textTransform: "uppercase" }}>
          Conventional Bottleneck
        </div>
        <div style={{ fontSize: 32, fontWeight: 800, color: "#ffffff", marginTop: 8 }}>
          {scene.leftLabel || "Naive Approach"}
        </div>
        <div style={{ fontSize: 20, color: "#a1a1aa", marginTop: 8 }}>
          {scene.leftSubtitle || "Fragmented jumps stall progress under load."}
        </div>

        {/* Stalled Single-Lane Packet Track */}
        <div
          style={{
            marginTop: 28,
            padding: 12,
            borderRadius: 14,
            backgroundColor: "rgba(255,255,255,0.04)",
            border: "1px solid rgba(251,113,133,0.22)",
            display: "flex",
            gap: 10,
            alignItems: "center",
          }}
        >
          {[0, 1, 2].map((b) => (
            <div
              key={b}
              style={{
                width: 28,
                height: 14,
                borderRadius: 6,
                backgroundColor: "#fb7185",
                opacity: 0.45 + b * 0.2,
                transform: `translateX(${b === 2 ? jitterX : 0}px)`,
              }}
            />
          ))}
          <span style={{ fontSize: 15, color: "#fda4af", marginLeft: "auto", fontFamily: "monospace" }}>
            BLOCKED
          </span>
        </div>

        <div
          style={{
            marginTop: 20,
            height: 20,
            borderRadius: 99,
            backgroundColor: "rgba(255,255,255,0.08)",
            overflow: "hidden",
          }}
        >
          <div
            style={{
              height: "100%",
              width: `${slowPct}%`,
              backgroundColor: "#fb7185",
              borderRadius: 99,
            }}
          />
        </div>
        <div style={{ marginTop: 14, fontFamily: "monospace", fontSize: 21, color: "#fda4af" }}>
          Efficiency: {slowPct}% (Bottlenecked)
        </div>
      </div>

      {/* Right: Optimized / Solution */}
      <div
        style={{
          padding: 36,
          borderRadius: 24,
          backgroundColor: "rgba(251,191,36,0.08)",
          border: `2px solid ${accent}`,
          boxShadow: `0 16px 40px ${accent}1f`,
        }}
      >
        <div style={{ fontSize: 16, fontWeight: 700, color: accent, textTransform: "uppercase" }}>
          Modern Mechanism
        </div>
        <div style={{ fontSize: 32, fontWeight: 800, color: "#ffffff", marginTop: 8 }}>
          {scene.rightLabel || "Optimized Design"}
        </div>
        <div style={{ fontSize: 20, color: "#e4e4e7", marginTop: 8 }}>
          {scene.rightSubtitle || "Streamlined flow runs continuously without blocking."}
        </div>

        {/* High-Speed Smooth Flowing Track */}
        <div
          style={{
            marginTop: 28,
            padding: 12,
            borderRadius: 14,
            backgroundColor: "rgba(255,255,255,0.05)",
            border: `1px solid ${accent}44`,
            position: "relative",
            overflow: "hidden",
            height: 40,
            display: "flex",
            alignItems: "center",
          }}
        >
          {[0, 1, 2, 3].map((p) => {
            const leftPct = ((progress * 180 + p * 25) % 100);
            return (
              <div
                key={p}
                style={{
                  position: "absolute",
                  left: `${leftPct}%`,
                  width: 34,
                  height: 12,
                  borderRadius: 99,
                  backgroundColor: accent,
                }}
              />
            );
          })}
        </div>

        <div
          style={{
            marginTop: 20,
            height: 20,
            borderRadius: 99,
            backgroundColor: "rgba(255,255,255,0.1)",
            overflow: "hidden",
          }}
        >
          <div
            style={{
              height: "100%",
              width: `${fastPct}%`,
              backgroundColor: accent,
              borderRadius: 99,
            }}
          />
        </div>
        <div style={{ marginTop: 14, fontFamily: "monospace", fontSize: 21, color: accent }}>
          Efficiency: {fastPct}% (Optimal Flow)
        </div>
      </div>
    </div>
  );
};

/* =========================================================================
   7. ANATOMY LAYERS (2.5D Isometric Expanding Stack)
   ========================================================================= */
const AnatomyLayersStage: React.FC<{
  scene: StudioScene;
  localFrame: number;
  durationFrames: number;
  activeBeatIdx: number;
}> = ({ scene, localFrame, durationFrames, activeBeatIdx }) => {
  const accent = getAccentColor(scene.accentHue);
  const progress = Math.min(1, Math.max(0, localFrame / Math.max(1, durationFrames)));
  const spread = interpolate(progress, [0.08, 0.45], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const layers = scene.layers?.slice(0, 4) ?? [
    { title: "Surface Interface", detail: "Accepts external requests." },
    { title: "Core Engine", detail: "Transforms inputs efficiently." },
    { title: "Persistent Layer", detail: "Guarantees durable state." },
  ];

  return (
    <div style={{ display: "grid", gridTemplateColumns: "0.75fr 1.25fr", gap: 48, alignItems: "center", width: 1120 }}>
      {/* Left: True 2.5D Isometric Layered Slabs */}
      <div style={{ position: "relative", height: 340, display: "flex", alignItems: "center", justifyContent: "center" }}>
        {layers.map((layer, idx) => {
          const lit = idx === activeBeatIdx % layers.length;
          const yOffset = (idx - (layers.length - 1) / 2) * (36 + spread * 34);
          return (
            <div
              key={`slab-${idx}`}
              style={{
                position: "absolute",
                width: 240,
                height: 150,
                borderRadius: 20,
                backgroundColor: lit ? `${accent}36` : "rgba(30,32,42,0.88)",
                border: `2.5px solid ${lit ? accent : "rgba(255,255,255,0.22)"}`,
                boxShadow: lit ? `0 20px 44px ${accent}33` : "0 14px 28px rgba(0,0,0,0.5)",
                transform: `translateY(${yOffset}px) rotateX(56deg) rotateZ(-32deg) scale(${lit ? 1.07 : 1})`,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: lit ? "#ffffff" : "#a1a1aa",
                fontWeight: 800,
                fontSize: 20,
                zIndex: layers.length - idx,
              }}
            >
              L{idx + 1}: {layer.title.split(" ").slice(0, 2).join(" ")}
            </div>
          );
        })}
      </div>

      {/* Right: Synchronized Layer Breakdown Cards */}
      <div style={{ display: "flex", flexDirection: "column", gap: 14 + spread * 8 }}>
        {layers.map((layer, idx) => {
          const lit = idx === activeBeatIdx % layers.length;
          return (
            <div
              key={`${layer.title}-${idx}`}
              style={{
                padding: "20px 28px",
                borderRadius: 18,
                backgroundColor: lit ? "rgba(251,191,36,0.16)" : "rgba(20,21,28,0.9)",
                border: `2px solid ${lit ? accent : "rgba(255,255,255,0.16)"}`,
                transform: `translateX(${lit ? 14 : 0}px)`,
              }}
            >
              <div style={{ fontSize: 14, fontWeight: 700, color: accent, textTransform: "uppercase" }}>
                Layer 0{idx + 1}
              </div>
              <div style={{ fontSize: 25, fontWeight: 800, color: "#ffffff", marginTop: 2 }}>
                {layer.title}
              </div>
              <div style={{ fontSize: 18, color: "#d4d4d8", marginTop: 4 }}>{layer.detail}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

/* =========================================================================
   8. TIMELINE EVOLUTION (Magnitude & Sequential Progression)
   ========================================================================= */
const TimelineEvolutionStage: React.FC<{
  scene: StudioScene;
  localFrame: number;
  durationFrames: number;
  activeBeatIdx: number;
}> = ({ scene, localFrame, durationFrames, activeBeatIdx }) => {
  const accent = getAccentColor(scene.accentHue);
  const progress = Math.min(1, Math.max(0, localFrame / Math.max(1, durationFrames)));
  const items = scene.milestones?.slice(0, 4) ?? [
    { label: "Phase 1", metric: "Step 1", detail: "Initial baseline behavior" },
    { label: "Phase 2", metric: "Step 2", detail: "Mechanism shifts efficiency" },
    { label: "Phase 3", metric: "Step 3", detail: "Full mastery at scale" },
  ];

  return (
    <div style={{ display: "flex", alignItems: "flex-end", gap: 28, width: 1180, height: 430 }}>
      {items.map((item, idx) => {
        const reveal = interpolate(progress, [idx * 0.14, 0.35 + idx * 0.14], [0.18, 1], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        });
        const lit = idx === activeBeatIdx % items.length;
        return (
          <div
            key={`${item.label}-${idx}`}
            style={{
              flex: 1,
              height: `${(48 + idx * 17) * reveal}%`,
              minHeight: 170,
              padding: 24,
              borderRadius: 20,
              backgroundColor: lit ? "rgba(251,191,36,0.2)" : "rgba(20,21,28,0.92)",
              border: `2px solid ${lit ? accent : "rgba(255,255,255,0.18)"}`,
              boxShadow: lit ? `0 18px 40px ${accent}25` : "none",
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
            }}
          >
            <div>
              {item.metric && (
                <div style={{ fontSize: 16, fontWeight: 700, color: accent }}>{item.metric}</div>
              )}
              <div style={{ fontSize: 26, fontWeight: 800, color: "#ffffff", marginTop: 6 }}>
                {item.label}
              </div>
            </div>
            <div style={{ fontSize: 18, color: "#d4d4d8", lineHeight: 1.4 }}>{item.detail}</div>
          </div>
        );
      })}
    </div>
  );
};

/* =========================================================================
   MASTER TOPIC VISUAL DISPATCHER
   ========================================================================= */
export const MotionVisualStage: React.FC<{
  scene: StudioScene;
  localFrame: number;
  durationFrames: number;
  globalTimeMs: number;
}> = ({ scene, localFrame, durationFrames, globalTimeMs }) => {
  const { fps } = useVideoConfig();
  const { activeBeatIdx, beatPulse } = computeBeatState(scene, globalTimeMs, fps);
  const accent = getAccentColor(scene.accentHue);
  const sceneProgress = Math.min(1, Math.max(0, localFrame / Math.max(1, durationFrames)));

  const cinemaPush = interpolate(sceneProgress, [0, 1], [0.985, 1.032]);
  const stageZoom = cinemaPush + beatPulse * 0.014;
  const panX = interpolate(sceneProgress, [0, 1], [-8, 8]);

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        backgroundColor: "#08090e",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        paddingTop: 140,
        paddingBottom: 130,
        overflow: "hidden",
      }}
    >
      {/* Subtle Blueprint Coordinate Grid */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          opacity: 0.16,
          backgroundImage:
            "linear-gradient(to right, rgba(255,255,255,0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.08) 1px, transparent 1px)",
          backgroundSize: "64px 64px",
        }}
      />

      {/* Ambient Atmospheric Glow + Moving Spotlight Sweep */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: `radial-gradient(circle at ${48 + sceneProgress * 16}% 46%, ${accent}24, transparent 62%)`,
        }}
      />

      {/* Scaled & Gently Panned Custom Visual Simulation */}
      <div
        style={{
          position: "relative",
          zIndex: 10,
          transform: `translateX(${panX}px) scale(${stageZoom})`,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {scene.kind === "particle_clustering" && (
          <ParticleClusteringStage
            scene={scene}
            localFrame={localFrame}
            durationFrames={durationFrames}
            activeBeatIdx={activeBeatIdx}
          />
        )}
        {scene.kind === "curve_landscape" && (
          <CurveLandscapeStage
            scene={scene}
            localFrame={localFrame}
            durationFrames={durationFrames}
          />
        )}
        {scene.kind === "data_transformation" && (
          <DataTransformationStage
            scene={scene}
            localFrame={localFrame}
            durationFrames={durationFrames}
            activeBeatIdx={activeBeatIdx}
          />
        )}
        {scene.kind === "network_attention" && (
          <NetworkAttentionStage
            scene={scene}
            localFrame={localFrame}
            activeBeatIdx={activeBeatIdx}
          />
        )}
        {scene.kind === "cycle_feedback" && (
          <CycleFeedbackStage
            scene={scene}
            localFrame={localFrame}
            durationFrames={durationFrames}
          />
        )}
        {scene.kind === "split_contrast" && (
          <SplitContrastStage
            scene={scene}
            localFrame={localFrame}
            durationFrames={durationFrames}
          />
        )}
        {scene.kind === "anatomy_layers" && (
          <AnatomyLayersStage
            scene={scene}
            localFrame={localFrame}
            durationFrames={durationFrames}
            activeBeatIdx={activeBeatIdx}
          />
        )}
        {scene.kind === "timeline_evolution" && (
          <TimelineEvolutionStage
            scene={scene}
            localFrame={localFrame}
            durationFrames={durationFrames}
            activeBeatIdx={activeBeatIdx}
          />
        )}
      </div>
    </div>
  );
};
