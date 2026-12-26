import {
  WB_SAFE_STAGE,
  type WhiteboardElement,
  type WhiteboardElementKind,
} from "./whiteboard-schema";

export interface ResolvedRect {
  id: string;
  kind: WhiteboardElementKind;
  left: number;
  top: number;
  width: number;
  height: number;
  right: number;
  bottom: number;
  cx: number;
  cy: number;
}

export interface ResolvedArrowEndpoints {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface ResolvedSceneLayout {
  rectsById: Record<string, ResolvedRect>;
  arrowsById: Record<string, ResolvedArrowEndpoints>;
}

const ELEMENT_GAP_PX = 24;

const MIN_SIZES: Record<WhiteboardElementKind, { width: number; height: number }> = {
  stick_figure: { width: 150, height: 210 },
  robot: { width: 165, height: 215 },
  box: { width: 240, height: 130 },
  arrow: { width: 80, height: 48 },
  code_card: { width: 380, height: 200 },
  flow_diagram: { width: 420, height: 170 },
  bullet_list: { width: 340, height: 190 },
  cross: { width: 130, height: 130 },
  checkmark: { width: 130, height: 130 },
  big_text: { width: 360, height: 115 },
};

function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function finalizeRect(
  id: string,
  kind: WhiteboardElementKind,
  left: number,
  top: number,
  width: number,
  height: number,
): ResolvedRect {
  const safeW = Math.min(width, WB_SAFE_STAGE.width);
  const safeH = Math.min(height, WB_SAFE_STAGE.height);
  const clampedLeft = Math.round(
    clamp(left, WB_SAFE_STAGE.left, WB_SAFE_STAGE.right - safeW),
  );
  const clampedTop = Math.round(
    clamp(top, WB_SAFE_STAGE.top, WB_SAFE_STAGE.bottom - safeH),
  );
  const w = Math.round(safeW);
  const h = Math.round(safeH);

  return {
    id,
    kind,
    left: clampedLeft,
    top: clampedTop,
    width: w,
    height: h,
    right: clampedLeft + w,
    bottom: clampedTop + h,
    cx: clampedLeft + w / 2,
    cy: clampedTop + h / 2,
  };
}

function rectsOverlapWithGap(
  a: ResolvedRect,
  b: ResolvedRect,
  gap: number,
): boolean {
  return !(
    a.right + gap <= b.left ||
    b.right + gap <= a.left ||
    a.bottom + gap <= b.top ||
    b.bottom + gap <= a.top
  );
}

/**
 * Computes non-overlapping, stage-contained pixel bounds inside WB_SAFE_STAGE
 * for every non-arrow element, then snaps arrow endpoints to connected boxes
 * or safely clamped stage coordinates.
 */
export function resolveSceneLayout(
  elements: readonly WhiteboardElement[],
): ResolvedSceneLayout {
  const boxes: ResolvedRect[] = [];
  const arrows: Array<Extract<WhiteboardElement, { kind: "arrow" }>> = [];

  for (const el of elements) {
    if (el.kind === "arrow") {
      arrows.push(el);
      continue;
    }

    const mins = MIN_SIZES[el.kind];
    const rawW = (el.w / 100) * WB_SAFE_STAGE.width;
    const rawH = (el.h / 100) * WB_SAFE_STAGE.height;
    const width = clamp(rawW, mins.width, WB_SAFE_STAGE.width);
    const height = clamp(rawH, mins.height, WB_SAFE_STAGE.height);
    const left = WB_SAFE_STAGE.left + (el.x / 100) * WB_SAFE_STAGE.width;
    const top = WB_SAFE_STAGE.top + (el.y / 100) * WB_SAFE_STAGE.height;

    boxes.push(finalizeRect(el.id, el.kind, left, top, width, height));
  }

  // Iterative AABB separation so sibling drawings never overlap or overflow.
  const maxPasses = 56;
  for (let pass = 0; pass < maxPasses; pass++) {
    let anyCollision = false;

    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i];
        const b = boxes[j];
        if (!a || !b) continue;
        if (!rectsOverlapWithGap(a, b, ELEMENT_GAP_PX)) continue;

        anyCollision = true;
        const overlapX =
          Math.min(a.right, b.right) - Math.max(a.left, b.left) + ELEMENT_GAP_PX;
        const overlapY =
          Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) + ELEMENT_GAP_PX;

        const dirX = a.cx <= b.cx ? 1 : -1;
        const dirY = a.cy <= b.cy ? 1 : -1;

        let nextA = a;
        let nextB = b;

        if (overlapX <= overlapY) {
          const shift = overlapX / 2 + 2;
          nextA = finalizeRect(a.id, a.kind, a.left - dirX * shift, a.top, a.width, a.height);
          nextB = finalizeRect(b.id, b.kind, b.left + dirX * shift, b.top, b.width, b.height);

          // If walls blocked horizontal separation, separate vertically instead.
          if (rectsOverlapWithGap(nextA, nextB, ELEMENT_GAP_PX)) {
            const vShift = overlapY / 2 + 2;
            nextA = finalizeRect(a.id, a.kind, a.left, a.top - dirY * vShift, a.width, a.height);
            nextB = finalizeRect(b.id, b.kind, b.left, b.top + dirY * vShift, b.width, b.height);
          }
        } else {
          const shift = overlapY / 2 + 2;
          nextA = finalizeRect(a.id, a.kind, a.left, a.top - dirY * shift, a.width, a.height);
          nextB = finalizeRect(b.id, b.kind, b.left, b.top + dirY * shift, b.width, b.height);

          if (rectsOverlapWithGap(nextA, nextB, ELEMENT_GAP_PX)) {
            const hShift = overlapX / 2 + 2;
            nextA = finalizeRect(a.id, a.kind, a.left - dirX * hShift, a.top, a.width, a.height);
            nextB = finalizeRect(b.id, b.kind, b.left + dirX * hShift, b.top, b.width, b.height);
          }
        }

        // Last-resort gentle scale down if cramped scene exceeds stage room.
        if (rectsOverlapWithGap(nextA, nextB, ELEMENT_GAP_PX)) {
          const scaleW = Math.max(120, nextA.width * 0.92);
          const scaleH = Math.max(100, nextA.height * 0.92);
          const scaleBW = Math.max(120, nextB.width * 0.92);
          const scaleBH = Math.max(100, nextB.height * 0.92);
          nextA = finalizeRect(a.id, a.kind, nextA.left, nextA.top, scaleW, scaleH);
          nextB = finalizeRect(b.id, b.kind, nextB.left, nextB.top, scaleBW, scaleBH);
        }

        boxes[i] = nextA;
        boxes[j] = nextB;
      }
    }

    if (!anyCollision) break;
  }

  const rectsById: Record<string, ResolvedRect> = {};
  for (const rect of boxes) {
    rectsById[rect.id] = rect;
  }

  const arrowsById: Record<string, ResolvedArrowEndpoints> = {};
  for (const arrow of arrows) {
    const fromRect = arrow.fromElementId
      ? rectsById[arrow.fromElementId]
      : undefined;
    const toRect = arrow.toElementId ? rectsById[arrow.toElementId] : undefined;

    if (fromRect && toRect) {
      const dx = toRect.cx - fromRect.cx;
      const dy = toRect.cy - fromRect.cy;
      const pad = 12;

      let x1 = fromRect.cx;
      let y1 = fromRect.cy;
      let x2 = toRect.cx;
      let y2 = toRect.cy;

      if (Math.abs(dx) >= Math.abs(dy)) {
        const sign = dx >= 0 ? 1 : -1;
        x1 = sign > 0 ? fromRect.right + pad : fromRect.left - pad;
        x2 = sign > 0 ? toRect.left - pad : toRect.right + pad;
      } else {
        const sign = dy >= 0 ? 1 : -1;
        y1 = sign > 0 ? fromRect.bottom + pad : fromRect.top - pad;
        y2 = sign > 0 ? toRect.top - pad : toRect.bottom + pad;
      }

      arrowsById[arrow.id] = {
        x1: clamp(x1, WB_SAFE_STAGE.left, WB_SAFE_STAGE.right),
        y1: clamp(y1, WB_SAFE_STAGE.top, WB_SAFE_STAGE.bottom),
        x2: clamp(x2, WB_SAFE_STAGE.left, WB_SAFE_STAGE.right),
        y2: clamp(y2, WB_SAFE_STAGE.top, WB_SAFE_STAGE.bottom),
      };
    } else {
      arrowsById[arrow.id] = {
        x1: clamp(
          WB_SAFE_STAGE.left + (arrow.fromX / 100) * WB_SAFE_STAGE.width,
          WB_SAFE_STAGE.left,
          WB_SAFE_STAGE.right,
        ),
        y1: clamp(
          WB_SAFE_STAGE.top + (arrow.fromY / 100) * WB_SAFE_STAGE.height,
          WB_SAFE_STAGE.top,
          WB_SAFE_STAGE.bottom,
        ),
        x2: clamp(
          WB_SAFE_STAGE.left + (arrow.toX / 100) * WB_SAFE_STAGE.width,
          WB_SAFE_STAGE.left,
          WB_SAFE_STAGE.right,
        ),
        y2: clamp(
          WB_SAFE_STAGE.top + (arrow.toY / 100) * WB_SAFE_STAGE.height,
          WB_SAFE_STAGE.top,
          WB_SAFE_STAGE.bottom,
        ),
      };
    }
  }

  return { rectsById, arrowsById };
}

export interface LayoutViolation {
  type: "overflow" | "overlap";
  message: string;
}

export function validateSceneLayout(
  layout: ResolvedSceneLayout,
): LayoutViolation[] {
  const violations: LayoutViolation[] = [];
  const rects = Object.values(layout.rectsById);

  for (const r of rects) {
    if (
      r.left < WB_SAFE_STAGE.left ||
      r.top < WB_SAFE_STAGE.top ||
      r.right > WB_SAFE_STAGE.right ||
      r.bottom > WB_SAFE_STAGE.bottom
    ) {
      violations.push({
        type: "overflow",
        message: `${r.id} exceeded safe stage (${r.left},${r.top},${r.right},${r.bottom})`,
      });
    }
  }

  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i];
      const b = rects[j];
      if (!a || !b) continue;
      if (rectsOverlapWithGap(a, b, 2)) {
        violations.push({
          type: "overlap",
          message: `${a.id} overlaps ${b.id}`,
        });
      }
    }
  }

  return violations;
}
