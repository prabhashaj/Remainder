import { useEffect, useRef, useState, type ReactNode } from "react";

import {
  createTokenRange,
  extractDomTextTokens,
  findChunkTokenSpan,
  resolveWordDomIndex,
  tokenizeWords,
  type DomTextToken,
  type MatchedSpan,
} from "@/lib/speech-highlight";
import { useSpeech } from "@/lib/speech-service";
import { cn } from "@/lib/utils";

const CHUNK_HIGHLIGHT_NAME = "remi-speech-chunk";
const WORD_HIGHLIGHT_NAME = "remi-speech-word";

type OverlayRect = {
  top: number;
  left: number;
  width: number;
  height: number;
};

function clearNativeSpeechHighlights() {
  if (typeof CSS === "undefined" || !("highlights" in CSS)) return;
  CSS.highlights.delete(CHUNK_HIGHLIGHT_NAME);
  CSS.highlights.delete(WORD_HIGHLIGHT_NAME);
}

function measureRectsRelativeToContainer(
  range: Range,
  container: HTMLElement,
): OverlayRect[] {
  const containerRect = container.getBoundingClientRect();
  const rects = Array.from(range.getClientRects());
  return rects
    .filter((r) => r.width > 0 && r.height > 0)
    .map((r) => ({
      top: r.top - containerRect.top,
      left: r.left - containerRect.left,
      width: r.width,
      height: r.height,
    }));
}

function scrollRangeIntoViewIfNeeded(range: Range) {
  if (typeof window === "undefined") return;
  const rect = range.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) return;

  const isOffScreen = rect.top < 84 || rect.bottom > window.innerHeight - 96;
  if (!isOffScreen) return;

  const targetEl =
    range.startContainer instanceof Element
      ? range.startContainer
      : range.startContainer.parentElement;
  targetEl?.scrollIntoView({ behavior: "smooth", block: "center" });
}

/**
 * Wraps rendered Markdown/text content and highlights the exact passage and word
 * currently spoken by Read Aloud for `speechId`.
 */
export function SpeechHighlightRegion({
  speechId,
  enabled = true,
  children,
  className,
}: {
  speechId: string;
  enabled?: boolean | undefined;
  children: ReactNode;
  className?: string | undefined;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const domTokensRef = useRef<DomTextToken[]>([]);
  const domWordsRef = useRef<string[]>([]);
  const matchedChunkCacheRef = useRef<{
    chunkIndex: number;
    chunkText: string;
    span: MatchedSpan | null;
    searchCursor: number;
  }>({
    chunkIndex: -1,
    chunkText: "",
    span: null,
    searchCursor: 0,
  });
  const lastScrolledChunkRef = useRef<number>(-1);

  const [fallbackChunkRects, setFallbackChunkRects] = useState<OverlayRect[]>([]);
  const [fallbackWordRects, setFallbackWordRects] = useState<OverlayRect[]>([]);

  const {
    status,
    activeId,
    currentChunkIndex,
    currentChunkText,
    currentWordBoundary,
  } = useSpeech();

  const isSessionActive = enabled && activeId === speechId && status !== "idle";

  // Rebuild DOM token index whenever this region becomes active or finishes updating
  useEffect(() => {
    if (!isSessionActive) {
      domTokensRef.current = [];
      domWordsRef.current = [];
      matchedChunkCacheRef.current = {
        chunkIndex: -1,
        chunkText: "",
        span: null,
        searchCursor: 0,
      };
      lastScrolledChunkRef.current = -1;
      clearNativeSpeechHighlights();
      setFallbackChunkRects([]);
      setFallbackWordRects([]);
      return;
    }

    const container = containerRef.current;
    if (!container) return;

    const tokens = extractDomTextTokens(container);
    domTokensRef.current = tokens;
    domWordsRef.current = tokens.map((t) => t.word);
  }, [isSessionActive, children]);

  // Clear highlights on unmount if this region owned the active highlight
  useEffect(() => {
    return () => {
      if (isSessionActive) {
        clearNativeSpeechHighlights();
      }
    };
  }, [isSessionActive]);

  // Update active chunk and word highlight whenever chunk or word boundary advances
  useEffect(() => {
    const container = containerRef.current;
    if (!isSessionActive || !container || !currentChunkText) {
      clearNativeSpeechHighlights();
      setFallbackChunkRects([]);
      setFallbackWordRects([]);
      return;
    }

    if (domTokensRef.current.length === 0) {
      const tokens = extractDomTextTokens(container);
      domTokensRef.current = tokens;
      domWordsRef.current = tokens.map((t) => t.word);
    }

    const domTokens = domTokensRef.current;
    const domWords = domWordsRef.current;
    if (domTokens.length === 0) return;

    const chunkWordTokens = tokenizeWords(currentChunkText);
    const chunkWords = chunkWordTokens.map((t) => t.word);
    if (chunkWords.length === 0) return;

    const cache = matchedChunkCacheRef.current;
    let span = cache.span;

    if (
      cache.chunkIndex !== currentChunkIndex ||
      cache.chunkText !== currentChunkText
    ) {
      const searchFrom =
        currentChunkIndex > cache.chunkIndex ? cache.searchCursor : 0;
      span = findChunkTokenSpan(domWords, chunkWords, searchFrom);
      matchedChunkCacheRef.current = {
        chunkIndex: currentChunkIndex,
        chunkText: currentChunkText,
        span,
        searchCursor: span ? span.endTokenIdx + 1 : searchFrom,
      };
    }

    if (!span) {
      clearNativeSpeechHighlights();
      setFallbackChunkRects([]);
      setFallbackWordRects([]);
      return;
    }

    const chunkRange = createTokenRange(
      domTokens,
      span.startTokenIdx,
      span.endTokenIdx,
    );
    if (!chunkRange) return;

    // Gentle auto-scroll when entering a new spoken chunk
    if (
      status === "playing" &&
      lastScrolledChunkRef.current !== currentChunkIndex
    ) {
      lastScrolledChunkRef.current = currentChunkIndex;
      scrollRangeIntoViewIfNeeded(chunkRange);
    }

    const wordDomIdx = resolveWordDomIndex(
      chunkWordTokens,
      span,
      currentWordBoundary,
    );
    const wordRange =
      wordDomIdx !== null
        ? createTokenRange(domTokens, wordDomIdx, wordDomIdx)
        : null;

    const supportsNativeHighlights =
      typeof CSS !== "undefined" &&
      "highlights" in CSS &&
      typeof Highlight !== "undefined";

    if (supportsNativeHighlights) {
      CSS.highlights.set(CHUNK_HIGHLIGHT_NAME, new Highlight(chunkRange));
      if (wordRange) {
        CSS.highlights.set(WORD_HIGHLIGHT_NAME, new Highlight(wordRange));
      } else {
        CSS.highlights.delete(WORD_HIGHLIGHT_NAME);
      }
      return;
    }

    // Fallback overlay rectangles when CSS Custom Highlight API is absent
    setFallbackChunkRects(measureRectsRelativeToContainer(chunkRange, container));
    setFallbackWordRects(
      wordRange ? measureRectsRelativeToContainer(wordRange, container) : [],
    );
  }, [
    isSessionActive,
    status,
    currentChunkIndex,
    currentChunkText,
    currentWordBoundary,
  ]);

  return (
    <div ref={containerRef} className={cn("relative", className)}>
      {fallbackChunkRects.length > 0 && (
        <div
          aria-hidden="true"
          data-speech-ignore="true"
          className="pointer-events-none absolute inset-0 z-0"
        >
          {fallbackChunkRects.map((rect, idx) => (
            <span
              key={`c-${idx}`}
              className="absolute rounded-sm bg-amber-500/18"
              style={{
                top: rect.top,
                left: rect.left,
                width: rect.width,
                height: rect.height,
              }}
            />
          ))}
          {fallbackWordRects.map((rect, idx) => (
            <span
              key={`w-${idx}`}
              className="absolute rounded-sm bg-amber-400/38 border-b-2 border-amber-500"
              style={{
                top: rect.top,
                left: rect.left,
                width: rect.width,
                height: rect.height,
              }}
            />
          ))}
        </div>
      )}
      <div className="relative z-[1]">{children}</div>
    </div>
  );
}
