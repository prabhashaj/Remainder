import { createTikTokStyleCaptions, type Caption } from "@remotion/captions";
import React, { useMemo } from "react";
import { spring, useCurrentFrame, useVideoConfig } from "remotion";

import type { WordCaption } from "../types";

/**
 * Bold, crisp black-outlined word-by-word captions rendered in the lower-third
 * safe zone of the 1920x1080 landscape canvas using `@remotion/captions`.
 */
export const KineticCaptions: React.FC<{ captions: WordCaption[] }> = ({ captions }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const currentTimeMs = (frame / fps) * 1000;

  const pages = useMemo(() => {
    if (!captions || captions.length === 0) return [];
    const normalized: Caption[] = captions.map((c) => ({
      text: c.text.startsWith(" ") ? c.text : ` ${c.text}`,
      startMs: c.startMs,
      endMs: c.endMs,
      timestampMs: c.startMs,
      confidence: 1,
    }));
    return createTikTokStyleCaptions({
      captions: normalized,
      combineTokensWithinMilliseconds: 950,
    }).pages;
  }, [captions]);

  const activePage = pages.find(
    (p, idx) =>
      currentTimeMs >= p.startMs &&
      (idx === pages.length - 1 || currentTimeMs < (pages[idx + 1]?.startMs ?? Infinity)),
  );

  if (!activePage || currentTimeMs > activePage.startMs + activePage.durationMs + 900) {
    return null;
  }

  return (
    <div
      style={{
        position: "absolute",
        left: 120,
        right: 120,
        bottom: 62,
        display: "flex",
        justifyContent: "center",
        pointerEvents: "none",
        zIndex: 40,
      }}
    >
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "center",
          gap: "8px 14px",
          maxWidth: 1320,
          textAlign: "center",
          padding: "10px 24px",
          borderRadius: 18,
          backgroundColor: "rgba(9, 9, 11, 0.55)",
          backdropFilter: "blur(8px)",
        }}
      >
        {activePage.tokens.map((token, idx) => {
          const isActive =
            currentTimeMs >= token.fromMs && currentTimeMs <= token.toMs + 40;
          const tokenFrame = Math.max(0, Math.round(((currentTimeMs - token.fromMs) / 1000) * fps));
          const pop = isActive
            ? spring({ frame: tokenFrame, fps, config: { damping: 14, stiffness: 280 } })
            : 0;

          return (
            <span
              key={`${token.text}-${token.fromMs}-${idx}`}
              style={{
                fontFamily: "Inter, system-ui, -apple-system, sans-serif",
                fontSize: 44,
                fontWeight: 900,
                letterSpacing: "-0.02em",
                lineHeight: 1.18,
                color: isActive ? "#fbbf24" : "#ffffff",
                transform: isActive ? `scale(${1 + pop * 0.08})` : "scale(1)",
                display: "inline-block",
                WebkitTextStroke: "7px #09090b",
                paintOrder: "stroke fill",
                textShadow: "0 4px 14px rgba(0,0,0,0.85)",
              }}
            >
              {token.text.trim()}
            </span>
          );
        })}
      </div>
    </div>
  );
};
