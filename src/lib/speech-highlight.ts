import type { WordBoundary } from "@/lib/speech-service";

export interface WordToken {
  word: string;
  start: number;
  end: number;
}

export interface DomTextToken {
  word: string;
  node: Text;
  startOffset: number;
  endOffset: number;
}

export interface MatchedSpan {
  startTokenIdx: number;
  endTokenIdx: number;
  /** Maps each chunk word index -> matched DOM token index (or null if skipped, e.g. formula/URL expansion) */
  chunkToDomIdx: Array<number | null>;
}

const SKIP_SELECTOR = "pre, .katex, [data-streamdown='code-block'], svg, button, [data-speech-ignore='true']";

/** Tokenize text into lowercase alphanumeric word tokens preserving character offsets. */
export function tokenizeWords(text: string): WordToken[] {
  const tokens: WordToken[] = [];
  const regex = /[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    tokens.push({
      word: match[0].toLowerCase().replace(/[’']/g, ""),
      start: match.index,
      end: match.index + match[0].length,
    });
  }
  return tokens;
}

/** Collect all spoken-candidate DOM word tokens under a container element. */
export function extractDomTextTokens(container: HTMLElement): DomTextToken[] {
  const tokens: DomTextToken[] = [];
  if (typeof document === "undefined") return tokens;

  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  let current: Node | null;
  const wordRegex = /[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu;

  while ((current = walker.nextNode()) !== null) {
    const textNode = current as Text;
    const parent = textNode.parentElement;
    if (!parent || parent.closest(SKIP_SELECTOR)) continue;

    const value = textNode.nodeValue ?? "";
    if (!value.trim()) continue;

    wordRegex.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = wordRegex.exec(value)) !== null) {
      tokens.push({
        word: match[0].toLowerCase().replace(/[’']/g, ""),
        node: textNode,
        startOffset: match.index,
        endOffset: match.index + match[0].length,
      });
    }
  }

  return tokens;
}

/**
 * Find the contiguous DOM token span matching a spoken chunk string,
 * tolerating minor normalization differences (URLs, math expansions, synthetic periods).
 */
export function findChunkTokenSpan(
  domWords: string[],
  chunkWords: string[],
  searchFromIndex = 0,
): MatchedSpan | null {
  if (domWords.length === 0 || chunkWords.length === 0) return null;

  const safeStart = Math.max(0, Math.min(searchFromIndex, domWords.length - 1));
  const anchorLen = Math.min(3, chunkWords.length);

  // Try starting from safeStart first; fall back to 0 only if nothing matches forward (e.g. replaying)
  const searchRanges: Array<[number, number]> =
    safeStart > 0
      ? [
          [safeStart, domWords.length],
          [0, safeStart],
        ]
      : [[0, domWords.length]];

  let anchorDomStart = -1;
  let anchorChunkStart = 0;

  // Locate a strong consecutive anchor inside the DOM words
  outer: for (const [rangeStart, rangeEnd] of searchRanges) {
    const maxChunkAnchorOffset = Math.min(4, Math.max(0, chunkWords.length - anchorLen));
    for (let cOff = 0; cOff <= maxChunkAnchorOffset; cOff++) {
      const targetAnchor = chunkWords.slice(cOff, cOff + anchorLen);
      for (let d = rangeStart; d <= rangeEnd - anchorLen; d++) {
        let matched = true;
        for (let k = 0; k < anchorLen; k++) {
          if (domWords[d + k] !== targetAnchor[k]) {
            matched = false;
            break;
          }
        }
        if (matched) {
          anchorDomStart = d;
          anchorChunkStart = cOff;
          break outer;
        }
      }
    }
  }

  // Fallback for very short 1-word chunks
  if (anchorDomStart === -1) {
    const firstWord = chunkWords[0];
    if (!firstWord) return null;
    for (const [rangeStart, rangeEnd] of searchRanges) {
      for (let d = rangeStart; d < rangeEnd; d++) {
        if (domWords[d] === firstWord) {
          anchorDomStart = d;
          anchorChunkStart = 0;
          break;
        }
      }
      if (anchorDomStart !== -1) break;
    }
  }

  if (anchorDomStart === -1) return null;

  // Walk forward from the anchor aligning remaining chunk words against DOM words
  const chunkToDomIdx: Array<number | null> = new Array(chunkWords.length).fill(null);

  // Align any prefix chunk words before anchorChunkStart backwards if they match closely
  let backDom = anchorDomStart - 1;
  for (let c = anchorChunkStart - 1; c >= 0 && backDom >= 0; c--) {
    if (domWords[backDom] === chunkWords[c]) {
      chunkToDomIdx[c] = backDom;
      backDom--;
    }
  }

  let domCursor = anchorDomStart;
  for (let c = anchorChunkStart; c < chunkWords.length && domCursor < domWords.length; c++) {
    const cWord = chunkWords[c];
    if (!cWord) continue;

    // Look ahead up to 8 DOM tokens in case an inline code/formula/URL differs
    const lookaheadLimit = Math.min(domWords.length, domCursor + 8);
    let foundAt = -1;
    for (let d = domCursor; d < lookaheadLimit; d++) {
      if (domWords[d] === cWord) {
        foundAt = d;
        break;
      }
    }

    if (foundAt !== -1) {
      chunkToDomIdx[c] = foundAt;
      domCursor = foundAt + 1;
    }
  }

  const matchedIndices = chunkToDomIdx.filter((v): v is number => v !== null);
  if (matchedIndices.length === 0) return null;

  return {
    startTokenIdx: matchedIndices[0]!,
    endTokenIdx: matchedIndices[matchedIndices.length - 1]!,
    chunkToDomIdx,
  };
}

/** Map a SpeechSynthesis word boundary (charIndex) inside chunkText to its matched DOM token index. */
export function resolveWordDomIndex(
  chunkWordTokens: WordToken[],
  matchedSpan: MatchedSpan,
  boundary: WordBoundary | null,
): number | null {
  if (!boundary || chunkWordTokens.length === 0) return null;

  const targetPos = boundary.charIndex;
  let bestChunkIdx = -1;

  for (let i = 0; i < chunkWordTokens.length; i++) {
    const tok = chunkWordTokens[i];
    if (!tok) continue;
    if (targetPos >= tok.start && targetPos < tok.end) {
      bestChunkIdx = i;
      break;
    }
    if (tok.start >= targetPos) {
      bestChunkIdx = i;
      break;
    }
  }

  if (bestChunkIdx < 0) {
    bestChunkIdx = chunkWordTokens.length - 1;
  }

  // Prefer the exact mapped DOM index, or nearest mapped token in the chunk
  const exactDomIdx = matchedSpan.chunkToDomIdx[bestChunkIdx];
  if (exactDomIdx !== null && exactDomIdx !== undefined) return exactDomIdx;

  for (let offset = 1; offset <= 3; offset++) {
    const next = matchedSpan.chunkToDomIdx[bestChunkIdx + offset];
    if (next !== null && next !== undefined) return next;
    const prev = matchedSpan.chunkToDomIdx[bestChunkIdx - offset];
    if (prev !== null && prev !== undefined) return prev;
  }

  return null;
}

/** Build a DOM Range spanning from startToken to endToken (inclusive). */
export function createTokenRange(
  tokens: DomTextToken[],
  startIdx: number,
  endIdx: number,
): Range | null {
  if (typeof document === "undefined") return null;
  const startTok = tokens[startIdx];
  const endTok = tokens[endIdx];
  if (!startTok || !endTok) return null;
  if (!startTok.node.isConnected || !endTok.node.isConnected) return null;

  try {
    const range = document.createRange();
    range.setStart(
      startTok.node,
      Math.min(startTok.startOffset, startTok.node.length),
    );
    range.setEnd(
      endTok.node,
      Math.min(endTok.endOffset, endTok.node.length),
    );
    return range;
  } catch {
    return null;
  }
}
