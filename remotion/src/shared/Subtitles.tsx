import React, { useMemo } from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";

export type WordTiming = { word: string; start: number; end: number };

export type SubtitleChunk = {
  words: WordTiming[];
  start: number;
  end: number;
  touchNext: boolean;
};

const PUNCT_END_RE = /[.,!?:;…]$/;
const HARD_GAP_SEC = 0.28;
const CLAUSE_GAP_SEC = 0.13;
const MAX_WORDS = 4;
const MAX_CHARS = 22;

const chunkCharLength = (words: readonly WordTiming[]): number => {
  let len = 0;
  for (let i = 0; i < words.length; i++) {
    len += words[i].word.length;
    if (i > 0) len += 1;
  }
  return len;
};

/**
 * Group word-level timestamps into crisp 2-4 word viral-style subtitle chunks
 * (<= ~22 chars), breaking cleanly at punctuation and natural speech pauses
 * while avoiding 1-word orphans and inter-chunk flicker.
 */
export const buildSubtitleChunks = (words: readonly WordTiming[]): SubtitleChunk[] => {
  const clean = words.filter((w) => w.word && w.word.trim().length > 0);
  if (clean.length === 0) return [];

  // 1. Split into natural phrases at punctuation, long pauses (>0.28s), or clause pauses (>=0.13s after >=2 words).
  const phrases: WordTiming[][] = [];
  let cur: WordTiming[] = [];
  for (let i = 0; i < clean.length; i++) {
    const w = clean[i];
    if (cur.length > 0) {
      const prev = cur[cur.length - 1];
      const gap = w.start - prev.end;
      const prevPunct = PUNCT_END_RE.test(prev.word);
      if (prevPunct || gap > HARD_GAP_SEC || (gap >= CLAUSE_GAP_SEC && cur.length >= 2)) {
        phrases.push(cur);
        cur = [];
      }
    }
    cur.push(w);
  }
  if (cur.length > 0) phrases.push(cur);

  // Merge any isolated 1-word phrase with an adjacent phrase when separated by <= HARD_GAP_SEC.
  const mergedPhrases: WordTiming[][] = [];
  for (let i = 0; i < phrases.length; i++) {
    const p = phrases[i];
    if (p.length === 1) {
      const nextP = i + 1 < phrases.length ? phrases[i + 1] : null;
      const prevP = mergedPhrases.length > 0 ? mergedPhrases[mergedPhrases.length - 1] : null;
      const canJoinNext = nextP !== null && nextP[0].start - p[0].end <= HARD_GAP_SEC;
      const canJoinPrev = prevP !== null && p[0].start - prevP[prevP.length - 1].end <= HARD_GAP_SEC;
      if (canJoinNext && nextP) {
        phrases[i + 1] = [p[0], ...nextP];
        continue;
      }
      if (canJoinPrev && prevP) {
        mergedPhrases[mergedPhrases.length - 1] = [...prevP, p[0]];
        continue;
      }
    }
    mergedPhrases.push(p);
  }

  // 2. Pack each phrase into 2-4 word chunks (<= 22 chars), avoiding 1-word trailing orphans.
  const rawChunks: WordTiming[][] = [];
  for (const phrase of mergedPhrases) {
    const pChunks: WordTiming[][] = [];
    let buf: WordTiming[] = [];
    let bufChars = 0;

    for (let i = 0; i < phrase.length; i++) {
      const w = phrase[i];
      const wLen = w.word.length;
      const nextChars = bufChars + (buf.length > 0 ? 1 : 0) + wLen;
      const remaining = phrase.length - i;

      if (buf.length > 0 && (buf.length >= MAX_WORDS || (buf.length >= 2 && nextChars > MAX_CHARS))) {
        pChunks.push(buf);
        buf = [w];
        bufChars = wLen;
      } else if (buf.length === 3 && remaining === 2) {
        // Split a 5-word tail as 3+2 rather than 4+1.
        pChunks.push(buf);
        buf = [w];
        bufChars = wLen;
      } else {
        buf.push(w);
        bufChars = nextChars;
      }
    }

    if (buf.length > 0) {
      if (buf.length === 1 && pChunks.length > 0) {
        const prev = pChunks[pChunks.length - 1];
        if (prev.length < MAX_WORDS && chunkCharLength(prev) + 1 + buf[0].word.length <= MAX_CHARS + 2) {
          prev.push(buf[0]);
        } else if (prev.length >= 3) {
          const borrowed = prev.pop()!;
          pChunks.push([borrowed, buf[0]]);
        } else {
          pChunks.push(buf);
        }
      } else {
        pChunks.push(buf);
      }
    }

    rawChunks.push(...pChunks);
  }

  // 3. Assign flicker-free display windows.
  const result: SubtitleChunk[] = [];
  for (let i = 0; i < rawChunks.length; i++) {
    const chunkWords = rawChunks[i];
    const start = Math.max(0, chunkWords[0].start - 0.04);
    const rawEnd = chunkWords[chunkWords.length - 1].end + 0.18;

    if (i + 1 < rawChunks.length) {
      const nextStart = Math.max(0, rawChunks[i + 1][0].start - 0.04);
      if (rawEnd >= nextStart - 0.02) {
        // Back-to-back speech: hand off seamlessly on exact nextStart with half-open [start, end).
        result.push({
          words: chunkWords,
          start,
          end: Math.max(start, nextStart),
          touchNext: true,
        });
      } else {
        result.push({
          words: chunkWords,
          start,
          end: Math.max(start, Math.min(rawEnd, nextStart - 0.02)),
          touchNext: false,
        });
      }
    } else {
      result.push({
        words: chunkWords,
        start,
        end: Math.max(start, rawEnd),
        touchNext: false,
      });
    }
  }

  return result;
};

const findActiveWordIndex = (chunk: SubtitleChunk, t: number): number => {
  const { words } = chunk;
  if (words.length === 0) return -1;

  // Opening lead-in (up to 40ms before first word) highlights word 0 cleanly.
  if (t < words[0].start - 0.03) {
    return t >= words[0].start - 0.045 ? 0 : -1;
  }

  for (let i = words.length - 1; i >= 0; i--) {
    const w = words[i];
    if (t >= w.start - 0.03) {
      if (t <= w.end + 0.05) return i;
      // Hold highlight smoothly across brief mid-chunk pauses (e.g., comma pause) or chunk exit hold.
      if (i < words.length - 1 && t < words[i + 1].start - 0.03 && t - w.end <= HARD_GAP_SEC) {
        return i;
      }
      if (i === words.length - 1 && t <= chunk.end) {
        return i;
      }
      return -1;
    }
  }

  return -1;
};

export const Subtitles: React.FC<{ words: WordTiming[]; enabled?: boolean }> = ({
  words,
  enabled = true,
}) => {
  const frame = useCurrentFrame();
  const { fps, height } = useVideoConfig();
  const chunks = useMemo(() => buildSubtitleChunks(words), [words]);

  if (!enabled || chunks.length === 0) return null;

  const t = frame / fps;
  let activeChunk: SubtitleChunk | null = null;
  for (let i = 0; i < chunks.length; i++) {
    const c = chunks[i];
    if (t >= c.start && (c.touchNext ? t < c.end : t <= c.end)) {
      activeChunk = c;
      break;
    }
  }
  if (!activeChunk) return null;

  const activeWordIdx = findActiveWordIndex(activeChunk, t);
  const s = height / 1920;

  const fontSize = Math.round(66 * s);
  const strokePx = Math.max(1, Math.round(14 * s));
  const shadowY = Math.round(6 * s);
  const shadowBlur = Math.round(14 * s);
  const columnGap = Math.round(16 * s);
  const rowGap = Math.round(8 * s);
  const containerPadY = Math.round(12 * s);
  const containerPadX = Math.round(14 * s);
  const wordPadY = Math.round(4 * s);
  const wordPadX = Math.round(2 * s);

  return (
    <div
      style={{
        position: "absolute",
        left: "5%",
        right: "5%",
        bottom: "13%",
        display: "flex",
        justifyContent: "center",
        alignItems: "center",
        pointerEvents: "none",
        zIndex: 50,
        overflow: "visible",
      }}
    >
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "center",
          alignItems: "baseline",
          textAlign: "center",
          maxWidth: "100%",
          columnGap,
          rowGap,
          padding: `${containerPadY}px ${containerPadX}px`,
          overflow: "visible",
        }}
      >
        {activeChunk.words.map((w, idx) => {
          const isActive = idx === activeWordIdx;
          return (
            <span
              key={`${w.start}-${idx}`}
              style={{
                display: "inline-block",
                fontFamily: '"Noto Sans", "DejaVu Sans", "Liberation Sans", sans-serif',
                fontWeight: 900,
                fontSize,
                lineHeight: 1.26,
                letterSpacing: `${(0.4 * s).toFixed(2)}px`,
                color: isActive ? "#FFE14D" : "#FFFFFF",
                WebkitTextStroke: `${strokePx}px #241726`,
                paintOrder: "stroke fill",
                textShadow: `0 ${shadowY}px ${shadowBlur}px rgba(18, 12, 26, 0.72)`,
                transform: isActive ? "scale(1.08)" : "scale(1)",
                transformOrigin: "center center",
                padding: `${wordPadY}px ${wordPadX}px`,
                whiteSpace: "nowrap",
                overflow: "visible",
                WebkitFontSmoothing: "antialiased",
              }}
            >
              {w.word}
            </span>
          );
        })}
      </div>
    </div>
  );
};
