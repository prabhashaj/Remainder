import React, { useMemo } from "react";
import rough from "roughjs";
import type { Drawable, Options, PathInfo } from "roughjs/bin/core";
import { interpolate, spring } from "remotion";

import type { ResolvedArrowEndpoints, ResolvedRect } from "../../lib/whiteboard-layout";
import {
  WB_CHALK_COLOR,
  WB_MUTED_CHALK,
  type WhiteboardElement,
} from "../../lib/whiteboard-schema";

export const HANDWRITTEN_TITLE_FONT = "'Caveat', 'Patrick Hand', cursive";
export const HANDWRITTEN_BODY_FONT = "'Patrick Hand', 'Caveat', cursive";
export const CODE_MONO_FONT =
  "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace";

function hashSeed(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash) % 100000;
}

function buildPaths(
  id: string,
  build: (gen: ReturnType<typeof rough.generator>, opts: Options) => Drawable[],
  baseOpts: Options,
): PathInfo[] {
  const gen = rough.generator();
  const seed = hashSeed(id);
  const drawables = build(gen, {
    roughness: 1.45,
    bowing: 1.2,
    strokeWidth: 3.2,
    seed,
    ...baseOpts,
  });
  return drawables.flatMap((d) => gen.toPaths(d));
}

function clamp01(value: number): number {
  if (value < 0) return 0;
  if (value > 1) return 1;
  return value;
}

function renderAnimatedPaths(
  paths: readonly PathInfo[],
  progress: number,
  keyPrefix: string,
  overrideStrokeWidth?: number,
) {
  const total = Math.max(1, paths.length);
  return paths.map((p, index) => {
    const segStart = (index / total) * 0.72;
    const segEnd = Math.min(1, segStart + 0.34);
    const localProgress = clamp01(
      (progress - segStart) / Math.max(0.05, segEnd - segStart),
    );
    const dashOffset = 1000 * (1 - localProgress);
    const isSolidFill = p.fill && p.fill !== "none" && p.stroke === "none";
    const isHachureStroke = !isSolidFill && (p.strokeWidth ?? 99) <= 1.5;

    return (
      <path
        key={`${keyPrefix}-${index}`}
        d={p.d}
        fill={isSolidFill ? p.fill : "none"}
        fillOpacity={isSolidFill ? Math.min(0.22, localProgress * 0.22) : undefined}
        stroke={p.stroke !== "none" ? p.stroke : undefined}
        strokeWidth={
          isHachureStroke
            ? p.strokeWidth
            : (overrideStrokeWidth ?? p.strokeWidth ?? 3)
        }
        strokeLinecap="round"
        strokeLinejoin="round"
        pathLength={1000}
        strokeDasharray={isSolidFill ? undefined : 1000}
        strokeDashoffset={isSolidFill ? undefined : dashOffset}
        opacity={
          localProgress > 0.01 ? (isHachureStroke ? 0.22 : 1) : 0
        }
      />
    );
  });
}

function computeElementTransform(
  element: WhiteboardElement,
  sceneElapsedMs: number,
  fps: number,
): { drawProgress: number; opacity: number; scale: number } {
  const localMs = sceneElapsedMs - element.enterMs;
  if (localMs < 0) {
    return { drawProgress: 0, opacity: 0, scale: 0.94 };
  }

  const rawProgress = clamp01(
    localMs / Math.max(200, element.drawDurationMs),
  );

  if (element.animation === "pop") {
    const popSpring = spring({
      frame: Math.round((localMs / 1000) * fps),
      fps,
      config: { damping: 12, stiffness: 170, mass: 0.7 },
    });
    return {
      drawProgress: Math.min(1, rawProgress * 1.25),
      opacity: clamp01(popSpring * 1.2),
      scale: interpolate(popSpring, [0, 1], [0.76, 1]),
    };
  }

  if (element.animation === "fade") {
    const fadeProgress = clamp01(localMs / Math.max(250, element.drawDurationMs));
    return {
      drawProgress: fadeProgress,
      opacity: fadeProgress,
      scale: 1,
    };
  }

  if (element.animation === "pulse") {
    const pulseWave = 1 + 0.028 * Math.sin((localMs / 1000) * Math.PI * 2.4);
    return {
      drawProgress: rawProgress,
      opacity: clamp01(localMs / 180),
      scale: rawProgress >= 0.8 ? pulseWave : 1,
    };
  }

  return {
    drawProgress: rawProgress,
    opacity: clamp01(localMs / 140),
    scale: 1,
  };
}

export const WhiteboardBoxElement: React.FC<{
  element: WhiteboardElement;
  rect: ResolvedRect | undefined;
  arrowEndpoints: ResolvedArrowEndpoints | undefined;
  color: string;
  sceneElapsedMs: number;
  fps: number;
}> = ({ element, rect, arrowEndpoints, color, sceneElapsedMs, fps }) => {
  const { drawProgress, opacity, scale } = computeElementTransform(
    element,
    sceneElapsedMs,
    fps,
  );

  if (opacity <= 0.005) return null;

  if (element.kind === "arrow") {
    if (!arrowEndpoints) return null;
    return (
      <ArrowGraphic
        element={element}
        endpoints={arrowEndpoints}
        color={color}
        drawProgress={drawProgress}
        opacity={opacity}
      />
    );
  }

  if (!rect) return null;

  return (
    <div
      style={{
        position: "absolute",
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
        opacity,
        transform: `scale(${scale})`,
        transformOrigin: "center center",
        pointerEvents: "none",
      }}
    >
      {element.kind === "stick_figure" && (
        <StickFigureGraphic
          element={element}
          rect={rect}
          color={color}
          drawProgress={drawProgress}
        />
      )}
      {element.kind === "robot" && (
        <RobotGraphic
          element={element}
          rect={rect}
          color={color}
          drawProgress={drawProgress}
        />
      )}
      {element.kind === "box" && (
        <BoxGraphic
          element={element}
          rect={rect}
          color={color}
          drawProgress={drawProgress}
        />
      )}
      {element.kind === "code_card" && (
        <CodeCardGraphic
          element={element}
          rect={rect}
          color={color}
          drawProgress={drawProgress}
        />
      )}
      {element.kind === "flow_diagram" && (
        <FlowDiagramGraphic
          element={element}
          rect={rect}
          color={color}
          drawProgress={drawProgress}
        />
      )}
      {element.kind === "bullet_list" && (
        <BulletListGraphic
          element={element}
          rect={rect}
          color={color}
          drawProgress={drawProgress}
        />
      )}
      {element.kind === "cross" && (
        <CrossGraphic
          element={element}
          rect={rect}
          color={color}
          drawProgress={drawProgress}
        />
      )}
      {element.kind === "checkmark" && (
        <CheckmarkGraphic
          element={element}
          rect={rect}
          color={color}
          drawProgress={drawProgress}
        />
      )}
      {element.kind === "big_text" && (
        <BigTextGraphic
          element={element}
          rect={rect}
          color={color}
          drawProgress={drawProgress}
        />
      )}
    </div>
  );
};

const StickFigureGraphic: React.FC<{
  element: Extract<WhiteboardElement, { kind: "stick_figure" }>;
  rect: ResolvedRect;
  color: string;
  drawProgress: number;
}> = ({ element, rect, color, drawProgress }) => {
  const labelH = element.label ? 44 : 8;
  const drawH = Math.max(120, rect.height - labelH);
  const cx = rect.width / 2;
  const headR = Math.min(rect.width * 0.16, drawH * 0.14);
  const headY = headR + 14;
  const neckY = headY + headR;
  const hipY = drawH * 0.64;
  const armY = neckY + (hipY - neckY) * 0.24;
  const armSpan = Math.min(rect.width * 0.34, 72);
  const legSpan = Math.min(rect.width * 0.26, 56);
  const footY = drawH - 12;

  const paths = useMemo(() => {
    return buildPaths(
      `${element.id}-${rect.width}-${rect.height}-${element.pose}`,
      (gen, opts) => {
        const list: Drawable[] = [
          gen.circle(cx, headY, headR * 2, opts),
          // eyes & expression
          gen.circle(cx - headR * 0.35, headY - headR * 0.15, 4, {
            ...opts,
            fill: color,
            fillStyle: "solid",
          }),
          gen.circle(cx + headR * 0.35, headY - headR * 0.15, 4, {
            ...opts,
            fill: color,
            fillStyle: "solid",
          }),
          gen.line(cx, neckY, cx, hipY, opts),
          gen.line(cx, hipY, cx - legSpan, footY, opts),
          gen.line(cx, hipY, cx + legSpan, footY, opts),
        ];

        if (element.pose === "pointing") {
          list.push(gen.line(cx, armY, cx - armSpan * 0.8, armY + 34, opts));
          list.push(gen.line(cx, armY, cx + armSpan * 1.2, armY - 18, opts));
        } else if (element.pose === "celebrating") {
          list.push(gen.line(cx, armY, cx - armSpan, armY - 52, opts));
          list.push(gen.line(cx, armY, cx + armSpan, armY - 52, opts));
          list.push(
            gen.arc(cx, headY + 4, headR * 0.7, headR * 0.5, 0.2, Math.PI - 0.2, false, opts),
          );
        } else if (element.pose === "thinking") {
          list.push(gen.line(cx, armY, cx - armSpan * 0.75, armY + 32, opts));
          list.push(gen.line(cx, armY, cx + armSpan * 0.45, armY - 8, opts));
          list.push(
            gen.line(cx + armSpan * 0.45, armY - 8, cx + headR * 0.55, headY + headR * 0.4, opts),
          );
          list.push(gen.circle(cx + headR * 1.25, headY - headR * 0.8, 10, opts));
          list.push(gen.circle(cx + headR * 1.75, headY - headR * 1.25, 16, opts));
        } else {
          list.push(gen.line(cx, armY, cx - armSpan, armY + 36, opts));
          list.push(gen.line(cx, armY, cx + armSpan, armY + 36, opts));
        }

        return list;
      },
      { stroke: color, strokeWidth: 4 },
    );
  }, [element.id, element.pose, rect.width, rect.height, color, cx, headR, headY, neckY, hipY, armY, armSpan, legSpan, footY]);

  return (
    <div
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
      }}
    >
      <svg width={rect.width} height={drawH} style={{ overflow: "visible" }}>
        {renderAnimatedPaths(paths, drawProgress, element.id, 4)}
      </svg>
      {element.label && (
        <div
          style={{
            fontFamily: HANDWRITTEN_BODY_FONT,
            color: WB_CHALK_COLOR,
            fontSize: 27,
            lineHeight: 1.1,
            textAlign: "center",
            opacity: clamp01((drawProgress - 0.4) * 2),
          }}
        >
          {element.label}
        </div>
      )}
    </div>
  );
};

const RobotGraphic: React.FC<{
  element: Extract<WhiteboardElement, { kind: "robot" }>;
  rect: ResolvedRect;
  color: string;
  drawProgress: number;
}> = ({ element, rect, color, drawProgress }) => {
  const labelH = element.label ? 44 : 8;
  const drawH = Math.max(130, rect.height - labelH);
  const cx = rect.width / 2;
  const headW = Math.min(rect.width * 0.56, 112);
  const headH = Math.min(drawH * 0.28, 72);
  const headX = cx - headW / 2;
  const headY = 28;
  const bodyW = headW * 1.15;
  const bodyH = drawH * 0.34;
  const bodyX = cx - bodyW / 2;
  const bodyY = headY + headH + 14;
  const footY = drawH - 12;

  const paths = useMemo(() => {
    return buildPaths(
      `${element.id}-${rect.width}-${rect.height}-${element.mood}`,
      (gen, opts) => {
        const list: Drawable[] = [
          // antenna
          gen.line(cx, headY, cx, headY - 18, opts),
          gen.circle(cx, headY - 22, 10, { ...opts, fill: color, fillStyle: "solid" }),
          // head
          gen.rectangle(headX, headY, headW, headH, opts),
          // eyes
          gen.circle(cx - headW * 0.22, headY + headH * 0.4, 14, opts),
          gen.circle(cx + headW * 0.22, headY + headH * 0.4, 14, opts),
          // body + chest panel
          gen.rectangle(bodyX, bodyY, bodyW, bodyH, {
            ...opts,
            fill: color,
            fillStyle: "hachure",
            hachureGap: 18,
            fillWeight: 1.25,
          }),
          gen.rectangle(
            bodyX + bodyW * 0.22,
            bodyY + bodyH * 0.25,
            bodyW * 0.56,
            bodyH * 0.42,
            opts,
          ),
          // arms
          gen.line(bodyX, bodyY + 18, bodyX - 28, bodyY + bodyH * 0.72, opts),
          gen.line(bodyX + bodyW, bodyY + 18, bodyX + bodyW + 28, bodyY + bodyH * 0.72, opts),
          // legs
          gen.line(cx - bodyW * 0.24, bodyY + bodyH, cx - bodyW * 0.24, footY, opts),
          gen.line(cx + bodyW * 0.24, bodyY + bodyH, cx + bodyW * 0.24, footY, opts),
        ];

        if (element.mood === "alert") {
          list.push(
            gen.line(cx - headW * 0.2, headY + headH * 0.74, cx + headW * 0.2, headY + headH * 0.74, opts),
          );
          list.push(gen.line(headX + headW + 18, headY + 4, headX + headW + 18, headY + 26, opts));
          list.push(gen.circle(headX + headW + 18, headY + 36, 5, opts));
        } else if (element.mood === "thinking") {
          list.push(
            gen.curve(
              [
                [cx - headW * 0.2, headY + headH * 0.74],
                [cx, headY + headH * 0.66],
                [cx + headW * 0.2, headY + headH * 0.74],
              ],
              opts,
            ),
          );
        } else {
          list.push(
            gen.arc(cx, headY + headH * 0.68, headW * 0.36, headH * 0.26, 0.2, Math.PI - 0.2, false, opts),
          );
        }

        return list;
      },
      { stroke: color, strokeWidth: 3.6 },
    );
  }, [element.id, element.mood, rect.width, rect.height, color, cx, headW, headH, headX, headY, bodyW, bodyH, bodyX, bodyY, footY]);

  return (
    <div
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
      }}
    >
      <svg width={rect.width} height={drawH} style={{ overflow: "visible" }}>
        {renderAnimatedPaths(paths, drawProgress, element.id, 3.6)}
      </svg>
      {element.label && (
        <div
          style={{
            fontFamily: HANDWRITTEN_BODY_FONT,
            color: WB_CHALK_COLOR,
            fontSize: 27,
            lineHeight: 1.1,
            textAlign: "center",
            opacity: clamp01((drawProgress - 0.4) * 2),
          }}
        >
          {element.label}
        </div>
      )}
    </div>
  );
};

const BoxGraphic: React.FC<{
  element: Extract<WhiteboardElement, { kind: "box" }>;
  rect: ResolvedRect;
  color: string;
  drawProgress: number;
}> = ({ element, rect, color, drawProgress }) => {
  const paths = useMemo(() => {
    return buildPaths(
      `${element.id}-${rect.width}-${rect.height}-${element.fillStyle}`,
      (gen, opts) => {
        const boxOpts: Options =
          element.fillStyle === "none"
            ? opts
            : {
                ...opts,
                fill: color,
                fillStyle: element.fillStyle === "solid" ? "solid" : "hachure",
                hachureGap: 18,
                fillWeight: 1.3,
              };
        return [
          gen.rectangle(
            6,
            6,
            Math.max(40, rect.width - 12),
            Math.max(40, rect.height - 12),
            boxOpts,
          ),
          gen.line(22, 62, Math.max(60, rect.width - 22), 62, {
            ...opts,
            strokeWidth: 2.2,
          }),
        ];
      },
      { stroke: color, strokeWidth: 3.4 },
    );
  }, [element.id, element.fillStyle, rect.width, rect.height, color]);

  const textOpacity = clamp01((drawProgress - 0.25) * 1.6);

  return (
    <div style={{ position: "relative", width: "100%", height: "100%" }}>
      <svg
        width={rect.width}
        height={rect.height}
        style={{ position: "absolute", inset: 0 }}
      >
        {renderAnimatedPaths(paths, drawProgress, element.id, 3.4)}
      </svg>
      <div
        style={{
          position: "relative",
          zIndex: 1,
          margin: "12px 16px",
          padding: "8px 14px 12px",
          borderRadius: 12,
          backgroundColor: "rgba(9, 9, 11, 0.72)",
          opacity: textOpacity,
          height: "calc(100% - 24px)",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            fontFamily: HANDWRITTEN_TITLE_FONT,
            color,
            fontSize: 38,
            fontWeight: 700,
            lineHeight: 1.15,
            marginBottom: 16,
          }}
        >
          {element.title}
        </div>
        {element.body && (
          <div
            style={{
              fontFamily: HANDWRITTEN_BODY_FONT,
              color: WB_CHALK_COLOR,
              fontSize: 28,
              lineHeight: 1.32,
            }}
          >
            {element.body}
          </div>
        )}
      </div>
    </div>
  );
};

const ArrowGraphic: React.FC<{
  element: Extract<WhiteboardElement, { kind: "arrow" }>;
  endpoints: ResolvedArrowEndpoints;
  color: string;
  drawProgress: number;
  opacity: number;
}> = ({ element, endpoints, color, drawProgress, opacity }) => {
  const { x1, y1, x2, y2 } = endpoints;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const midX = (x1 + x2) / 2;
  const midY = (y1 + y2) / 2 - (element.curved ? 26 : 0);

  const angle = Math.atan2(y2 - midY, x2 - midX);
  const headLen = 18;
  const h1x = x2 - headLen * Math.cos(angle - Math.PI / 6);
  const h1y = y2 - headLen * Math.sin(angle - Math.PI / 6);
  const h2x = x2 - headLen * Math.cos(angle + Math.PI / 6);
  const h2y = y2 - headLen * Math.sin(angle + Math.PI / 6);

  const paths = useMemo(() => {
    return buildPaths(
      `${element.id}-${Math.round(x1)}-${Math.round(y1)}-${Math.round(x2)}-${Math.round(y2)}`,
      (gen, opts) => {
        const shaft = element.curved
          ? gen.curve(
              [
                [x1, y1],
                [midX, midY],
                [x2, y2],
              ],
              opts,
            )
          : gen.line(x1, y1, x2, y2, opts);
        const headA = gen.line(x2, y2, h1x, h1y, opts);
        const headB = gen.line(x2, y2, h2x, h2y, opts);
        return [shaft, headA, headB];
      },
      { stroke: color, strokeWidth: 3.6 },
    );
  }, [element.id, element.curved, x1, y1, x2, y2, midX, midY, h1x, h1y, h2x, h2y, color]);

  const len = Math.hypot(dx, dy);
  if (len < 6) return null;

  return (
    <div style={{ position: "absolute", inset: 0, pointerEvents: "none", opacity }}>
      <svg width={1920} height={1080} style={{ position: "absolute", inset: 0 }}>
        {renderAnimatedPaths(paths, drawProgress, element.id, 3.6)}
      </svg>
      {element.label && (
        <div
          style={{
            position: "absolute",
            left: midX,
            top: midY - 18,
            transform: "translate(-50%, -50%)",
            backgroundColor: "#09090b",
            border: `1.5px solid ${color}`,
            borderRadius: 999,
            padding: "2px 14px",
            fontFamily: HANDWRITTEN_BODY_FONT,
            color: WB_CHALK_COLOR,
            fontSize: 24,
            whiteSpace: "nowrap",
            opacity: clamp01((drawProgress - 0.35) * 2),
          }}
        >
          {element.label}
        </div>
      )}
    </div>
  );
};

const CodeCardGraphic: React.FC<{
  element: Extract<WhiteboardElement, { kind: "code_card" }>;
  rect: ResolvedRect;
  color: string;
  drawProgress: number;
}> = ({ element, rect, color, drawProgress }) => {
  const paths = useMemo(() => {
    return buildPaths(
      `${element.id}-${rect.width}-${rect.height}`,
      (gen, opts) => [
        gen.rectangle(6, 6, Math.max(80, rect.width - 12), Math.max(80, rect.height - 12), {
          ...opts,
          fill: "#18181b",
          fillStyle: "solid",
        }),
        gen.line(10, 58, Math.max(60, rect.width - 10), 58, {
          ...opts,
          strokeWidth: 2.2,
        }),
      ],
      { stroke: color, strokeWidth: 3.2 },
    );
  }, [element.id, rect.width, rect.height, color]);

  const lines = element.code.split("\n").slice(0, 8);
  const codeFontSize = rect.height < 280 ? 20 : 23;

  return (
    <div style={{ position: "relative", width: "100%", height: "100%" }}>
      <svg
        width={rect.width}
        height={rect.height}
        style={{ position: "absolute", inset: 0 }}
      >
        {renderAnimatedPaths(paths, drawProgress, element.id, 3.2)}
      </svg>
      <div
        style={{
          position: "relative",
          zIndex: 1,
          height: "100%",
          padding: "12px 24px 18px",
          opacity: clamp01((drawProgress - 0.2) * 1.6),
          display: "flex",
          flexDirection: "column",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: 18,
          }}
        >
          <span
            style={{
              fontFamily: HANDWRITTEN_TITLE_FONT,
              color,
              fontSize: 32,
              fontWeight: 700,
              lineHeight: 1.1,
            }}
          >
            {element.title}
          </span>
          <span
            style={{
              fontFamily: CODE_MONO_FONT,
              color: WB_MUTED_CHALK,
              fontSize: 16,
              textTransform: "uppercase",
              letterSpacing: "0.08em",
            }}
          >
            {element.language}
          </span>
        </div>
        <pre
          style={{
            margin: 0,
            fontFamily: CODE_MONO_FONT,
            fontSize: codeFontSize,
            lineHeight: 1.48,
            color: WB_CHALK_COLOR,
            whiteSpace: "pre-wrap",
            wordBreak: "break-word",
            overflow: "hidden",
          }}
        >
          {lines.join("\n")}
        </pre>
      </div>
    </div>
  );
};

const FlowDiagramGraphic: React.FC<{
  element: Extract<WhiteboardElement, { kind: "flow_diagram" }>;
  rect: ResolvedRect;
  color: string;
  drawProgress: number;
}> = ({ element, rect, color, drawProgress }) => {
  const count = element.nodes.length;
  const isHoriz = element.direction === "horizontal";
  const arrowGap = isHoriz ? 44 : 36;
  const pad = 12;

  const nodePositions = useMemo(() => {
    if (isHoriz) {
      const usableW = rect.width - pad * 2 - arrowGap * (count - 1);
      const nodeW = Math.max(110, usableW / count);
      const nodeH = Math.min(132, rect.height - pad * 2);
      const y = (rect.height - nodeH) / 2;
      return element.nodes.map((node, i) => ({
        ...node,
        x: pad + i * (nodeW + arrowGap),
        y,
        w: nodeW,
        h: nodeH,
      }));
    } else {
      const usableH = rect.height - pad * 2 - arrowGap * (count - 1);
      const nodeH = Math.max(54, usableH / count);
      const nodeW = Math.min(540, rect.width - pad * 2);
      const x = (rect.width - nodeW) / 2;
      return element.nodes.map((node, i) => ({
        ...node,
        x,
        y: pad + i * (nodeH + arrowGap),
        w: nodeW,
        h: nodeH,
      }));
    }
  }, [element.nodes, count, isHoriz, rect.width, rect.height, arrowGap]);

  const paths = useMemo(() => {
    return buildPaths(
      `${element.id}-${rect.width}-${rect.height}-${element.direction}`,
      (gen, opts) => {
        const list: Drawable[] = [];
        nodePositions.forEach((node, i) => {
          list.push(
            gen.rectangle(node.x, node.y, node.w, node.h, {
              ...opts,
              fill: color,
              fillStyle: "hachure",
              hachureGap: 18,
              fillWeight: 1.2,
            }),
          );
          if (i < nodePositions.length - 1) {
            const next = nodePositions[i + 1];
            if (!next) return;
            if (isHoriz) {
              const ax1 = node.x + node.w + 6;
              const ay = node.y + node.h / 2;
              const ax2 = next.x - 6;
              list.push(gen.line(ax1, ay, ax2, ay, opts));
              list.push(gen.line(ax2, ay, ax2 - 12, ay - 9, opts));
              list.push(gen.line(ax2, ay, ax2 - 12, ay + 9, opts));
            } else {
              const ax = node.x + node.w / 2;
              const ay1 = node.y + node.h + 6;
              const ay2 = next.y - 6;
              list.push(gen.line(ax, ay1, ax, ay2, opts));
              list.push(gen.line(ax, ay2, ax - 9, ay2 - 10, opts));
              list.push(gen.line(ax, ay2, ax + 9, ay2 - 10, opts));
            }
          }
        });
        return list;
      },
      { stroke: color, strokeWidth: 3.2 },
    );
  }, [element.id, element.direction, rect.width, rect.height, nodePositions, isHoriz, color]);

  return (
    <div style={{ position: "relative", width: "100%", height: "100%" }}>
      <svg
        width={rect.width}
        height={rect.height}
        style={{ position: "absolute", inset: 0 }}
      >
        {renderAnimatedPaths(paths, drawProgress, element.id, 3.2)}
      </svg>
      {nodePositions.map((node, i) => {
        const nodeOpacity = clamp01((drawProgress - i * 0.14) * 2.2);
        return (
          <div
            key={node.id}
            style={{
              position: "absolute",
              left: node.x + 12,
              top: node.y + 10,
              width: node.w - 24,
              height: node.h - 20,
              borderRadius: 10,
              backgroundColor: "rgba(9, 9, 11, 0.72)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              textAlign: "center",
              padding: "0 8px",
              fontFamily: HANDWRITTEN_BODY_FONT,
              color: WB_CHALK_COLOR,
              fontSize: 28,
              lineHeight: 1.15,
              opacity: nodeOpacity,
            }}
          >
            {node.label}
          </div>
        );
      })}
    </div>
  );
};

const BulletListGraphic: React.FC<{
  element: Extract<WhiteboardElement, { kind: "bullet_list" }>;
  rect: ResolvedRect;
  color: string;
  drawProgress: number;
}> = ({ element, rect, color, drawProgress }) => {
  const topOffset = element.title ? 66 : 16;
  const rowHeight = Math.min(
    84,
    (rect.height - topOffset - 16) / Math.max(1, element.items.length),
  );

  const paths = useMemo(() => {
    return buildPaths(
      `${element.id}-${rect.width}-${rect.height}-${element.items.length}`,
      (gen, opts) => {
        const list: Drawable[] = [];
        if (element.title) {
          list.push(
            gen.line(12, 50, Math.min(rect.width - 24, 380), 50, {
              ...opts,
              strokeWidth: 2.8,
            }),
          );
        }
        element.items.forEach((_, idx) => {
          const cy = topOffset + idx * rowHeight + 22;
          list.push(
            gen.circle(24, cy, 14, {
              ...opts,
              fill: color,
              fillStyle: "solid",
            }),
          );
        });
        return list;
      },
      { stroke: color, strokeWidth: 3 },
    );
  }, [element.id, element.title, element.items, rect.width, rect.height, topOffset, rowHeight, color]);

  return (
    <div style={{ position: "relative", width: "100%", height: "100%" }}>
      <svg
        width={rect.width}
        height={rect.height}
        style={{ position: "absolute", inset: 0 }}
      >
        {renderAnimatedPaths(paths, drawProgress, element.id, 3)}
      </svg>
      <div
        style={{
          position: "relative",
          zIndex: 1,
          padding: "4px 12px",
        }}
      >
        {element.title && (
          <div
            style={{
              fontFamily: HANDWRITTEN_TITLE_FONT,
              color,
              fontSize: 38,
              fontWeight: 700,
              lineHeight: 1.15,
              marginBottom: 18,
              opacity: clamp01(drawProgress * 2.2),
            }}
          >
            {element.title}
          </div>
        )}
        {element.items.map((item, idx) => {
          const itemProgress = clamp01((drawProgress - idx * 0.16) * 2.4);
          return (
            <div
              key={`${element.id}-item-${idx}`}
              style={{
                minHeight: rowHeight,
                paddingLeft: 44,
                display: "flex",
                alignItems: "flex-start",
                fontFamily: HANDWRITTEN_BODY_FONT,
                color: WB_CHALK_COLOR,
                fontSize: 28,
                lineHeight: 1.24,
                opacity: itemProgress,
                transform: `translateY(${(1 - itemProgress) * 10}px)`,
              }}
            >
              {item}
            </div>
          );
        })}
      </div>
    </div>
  );
};

const CrossGraphic: React.FC<{
  element: Extract<WhiteboardElement, { kind: "cross" }>;
  rect: ResolvedRect;
  color: string;
  drawProgress: number;
}> = ({ element, rect, color, drawProgress }) => {
  const labelH = element.label ? 44 : 8;
  const drawH = Math.max(96, rect.height - labelH);
  const size = Math.min(rect.width - 24, drawH - 20, 170);
  const cx = rect.width / 2;
  const cy = drawH / 2;
  const r = size / 2;

  const paths = useMemo(() => {
    return buildPaths(
      `${element.id}-${rect.width}-${rect.height}`,
      (gen, opts) => [
        gen.circle(cx, cy, size * 1.14, { ...opts, strokeWidth: 2.5 }),
        gen.line(cx - r * 0.56, cy - r * 0.56, cx + r * 0.56, cy + r * 0.56, {
          ...opts,
          strokeWidth: 6.5,
        }),
        gen.line(cx + r * 0.56, cy - r * 0.56, cx - r * 0.56, cy + r * 0.56, {
          ...opts,
          strokeWidth: 6.5,
        }),
      ],
      { stroke: color },
    );
  }, [element.id, rect.width, rect.height, cx, cy, size, r, color]);

  return (
    <div
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
      }}
    >
      <svg width={rect.width} height={drawH} style={{ overflow: "visible" }}>
        {renderAnimatedPaths(paths, drawProgress, element.id)}
      </svg>
      {element.label && (
        <div
          style={{
            fontFamily: HANDWRITTEN_BODY_FONT,
            color: WB_CHALK_COLOR,
            fontSize: 27,
            textAlign: "center",
            opacity: clamp01((drawProgress - 0.35) * 2),
          }}
        >
          {element.label}
        </div>
      )}
    </div>
  );
};

const CheckmarkGraphic: React.FC<{
  element: Extract<WhiteboardElement, { kind: "checkmark" }>;
  rect: ResolvedRect;
  color: string;
  drawProgress: number;
}> = ({ element, rect, color, drawProgress }) => {
  const labelH = element.label ? 44 : 8;
  const drawH = Math.max(96, rect.height - labelH);
  const size = Math.min(rect.width - 24, drawH - 20, 170);
  const cx = rect.width / 2;
  const cy = drawH / 2;
  const r = size / 2;

  const paths = useMemo(() => {
    return buildPaths(
      `${element.id}-${rect.width}-${rect.height}`,
      (gen, opts) => [
        gen.circle(cx, cy, size * 1.14, { ...opts, strokeWidth: 2.5 }),
        gen.linearPath(
          [
            [cx - r * 0.52, cy + r * 0.04],
            [cx - r * 0.12, cy + r * 0.44],
            [cx + r * 0.62, cy - r * 0.44],
          ],
          { ...opts, strokeWidth: 6.5 },
        ),
      ],
      { stroke: color },
    );
  }, [element.id, rect.width, rect.height, cx, cy, size, r, color]);

  return (
    <div
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
      }}
    >
      <svg width={rect.width} height={drawH} style={{ overflow: "visible" }}>
        {renderAnimatedPaths(paths, drawProgress, element.id)}
      </svg>
      {element.label && (
        <div
          style={{
            fontFamily: HANDWRITTEN_BODY_FONT,
            color: WB_CHALK_COLOR,
            fontSize: 27,
            textAlign: "center",
            opacity: clamp01((drawProgress - 0.35) * 2),
          }}
        >
          {element.label}
        </div>
      )}
    </div>
  );
};

const BigTextGraphic: React.FC<{
  element: Extract<WhiteboardElement, { kind: "big_text" }>;
  rect: ResolvedRect;
  color: string;
  drawProgress: number;
}> = ({ element, rect, color, drawProgress }) => {
  const titleFontSize = rect.width < 680 ? 50 : 64;
  const underlineWidth = Math.min(rect.width - 40, Math.max(180, element.text.length * 24));
  const underlineY = 10;

  const paths = useMemo(() => {
    if (!element.underline) return [];
    const startX = 6;
    const endX = Math.max(80, underlineWidth - 6);
    return buildPaths(
      `${element.id}-underline-${rect.width}-${rect.height}`,
      (gen, opts) => [
        gen.curve(
          [
            [startX, underlineY],
            [underlineWidth / 2, underlineY - 5],
            [endX, underlineY],
          ],
          opts,
        ),
      ],
      { stroke: color, strokeWidth: 4 },
    );
  }, [element.id, element.underline, rect.width, rect.height, underlineWidth, color]);

  return (
    <div
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        padding: "4px 16px",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        textAlign: "center",
      }}
    >
      <div
        style={{
          fontFamily: HANDWRITTEN_TITLE_FONT,
          color,
          fontSize: titleFontSize,
          fontWeight: 700,
          lineHeight: 1.05,
          opacity: clamp01(drawProgress * 2.2),
        }}
      >
        {element.text}
      </div>
      {element.underline && (
        <svg
          width={underlineWidth}
          height={20}
          style={{ marginTop: 4, overflow: "visible" }}
        >
          {renderAnimatedPaths(paths, drawProgress, element.id, 4)}
        </svg>
      )}
      {element.subtext && (
        <div
          style={{
            marginTop: 8,
            fontFamily: HANDWRITTEN_BODY_FONT,
            color: WB_CHALK_COLOR,
            fontSize: 29,
            lineHeight: 1.2,
            opacity: clamp01((drawProgress - 0.3) * 2),
          }}
        >
          {element.subtext}
        </div>
      )}
    </div>
  );
};
