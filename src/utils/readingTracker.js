/* Real-time Korean Scripture reading position tracker.
   Matches streaming speech-recognition text against the current chapter's verses
   using Korean 2-gram / 3-gram overlap with a forward-biased sliding window AND
   maps the matched position back to exact Korean word boundaries inside the verse. */

function normalizeWithMap(text) {
  const src = String(text || '');
  let norm = '';
  const indexMap = []; // indexMap[k] = 1-based end index in `src` for norm[k]
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (/[\p{L}\p{N}]/u.test(ch)) {
      norm += ch.toLowerCase();
      indexMap.push(i + 1);
    }
  }
  return { norm, indexMap };
}

function buildNgrams(norm, n = 2) {
  const set = new Set();
  if (!norm || norm.length < n) return set;
  for (let i = 0; i <= norm.length - n; i += 1) {
    set.add(norm.slice(i, i + n));
  }
  return set;
}

/**
 * Snap a character index forward/backward to a clean whitespace word boundary
 * so bold highlighting never slices a Korean word awkwardly in half.
 */
export function snapEndToWordBoundary(text, rawEnd) {
  const str = String(text || '');
  if (!str) return 0;
  let idx = Math.max(0, Math.min(str.length, Math.round(rawEnd || 0)));
  while (idx < str.length && !/\s/.test(str[idx])) {
    idx += 1;
  }
  return idx;
}

/**
 * Given a verse string and the current reading cursor character index (`charPos`),
 * return `{ phraseStart, phraseEnd }` spanning the current 2~3 word reading spotlight
 * cleanly aligned to Korean word boundaries.
 */
export function computeReadingPhraseSpan(text, charPos) {
  const str = String(text || '');
  const len = str.length;
  if (len === 0) return { phraseStart: 0, phraseEnd: 0 };

  const clamped = Math.max(0, Math.min(len, Math.round(charPos || 0)));

  // Find end of the current word (and look ahead ~6 chars so the eye sees the active phrase)
  let end = Math.min(len, Math.max(clamped + 4, 6));
  while (end < len && !/\s/.test(str[end])) {
    end += 1;
  }

  // Walk back ~10~14 characters to the start of the active phrase
  let start = Math.max(0, end - 13);
  if (start > 0) {
    while (start < end && !/\s/.test(str[start - 1])) {
      start += 1;
    }
    if (start >= end) {
      // Single long token: walk back to previous space instead
      start = Math.max(0, end - 13);
      while (start > 0 && !/\s/.test(str[start - 1])) {
        start -= 1;
      }
    }
  }

  // Trim leading spaces inside spotlight
  while (start < end && /\s/.test(str[start])) {
    start += 1;
  }

  return { phraseStart: start, phraseEnd: end };
}

function scoreVerseCandidate(vNorm, indexMap, fullNorm, tail, shortTail, tailBigrams, tailTrigrams) {
  if (!vNorm) return { score: 0, charEnd: 0, progress: 0 };

  let score = 0;
  let matchPos = -1;

  // 1. Direct recent phrase containment (strongest signal for exact word position)
  if (shortTail.length >= 5) {
    const p = vNorm.lastIndexOf(shortTail);
    if (p !== -1) {
      score += 0.78;
      matchPos = p + shortTail.length;
    }
  }

  // Shorter 4~5 char exact suffix match for crisp word-by-word response
  if (matchPos === -1 && fullNorm.length >= 4) {
    const last4 = fullNorm.slice(-4);
    const p4 = vNorm.lastIndexOf(last4);
    if (p4 !== -1) {
      score += 0.48;
      matchPos = p4 + 4;
    }
  }

  // 2. Korean bigram & trigram overlap (tolerant of STT typos like "하나님이" -> "하나님은")
  let biHits = 0;
  let lastBiPos = -1;
  for (const bg of tailBigrams) {
    const pos = vNorm.lastIndexOf(bg);
    if (pos !== -1) {
      biHits += 1;
      if (pos + 2 > lastBiPos) lastBiPos = pos + 2;
    }
  }
  const biRatio = tailBigrams.size > 0 ? biHits / tailBigrams.size : 0;

  let triHits = 0;
  let lastTriPos = -1;
  for (const tg of tailTrigrams) {
    const pos = vNorm.lastIndexOf(tg);
    if (pos !== -1) {
      triHits += 1;
      if (pos + 3 > lastTriPos) lastTriPos = pos + 3;
    }
  }
  const triRatio = tailTrigrams.size > 0 ? triHits / tailTrigrams.size : 0;

  score += biRatio * 0.45 + triRatio * 0.55;

  const resolvedNormPos =
    matchPos >= 0 ? matchPos : lastTriPos >= 0 ? lastTriPos : lastBiPos >= 0 ? lastBiPos : 0;
  const charEnd =
    resolvedNormPos > 0 && indexMap.length > 0
      ? indexMap[Math.min(resolvedNormPos, indexMap.length) - 1]
      : 0;
  const progress = resolvedNormPos > 0 ? Math.min(1, resolvedNormPos / Math.max(1, vNorm.length)) : 0.3;

  return { score, charEnd, progress };
}

/**
 * Given a streaming speech transcript and the array of verses in the current chapter,
 * find the 1-based verse number and character index the speaker is currently reading.
 *
 * Returns `{ verse: number, charEnd: number, confidence: number, progressInVerse: number } | null`.
 */
export function matchSpokenVersePosition(transcript, verses, currentVerse = 1) {
  if (!Array.isArray(verses) || verses.length === 0) return null;
  const { norm: fullNorm } = normalizeWithMap(transcript);
  if (fullNorm.length < 3) return null;

  // Focus on the most recently spoken 20 Korean characters (speaker's live edge)
  const tail = fullNorm.slice(-20);
  const shortTail = fullNorm.slice(-8);
  const tailBigrams = buildNgrams(tail, 2);
  const tailTrigrams = buildNgrams(tail, 3);
  if (tailBigrams.size === 0) return null;

  const total = verses.length;
  const curIdx = Math.max(0, Math.min(total - 1, (currentVerse || 1) - 1));

  // Primary search: 2 verses behind up to 12 verses ahead
  const minIdx = Math.max(0, curIdx - 2);
  const maxIdx = Math.min(total - 1, curIdx + 12);

  let bestIdx = -1;
  let bestScore = 0;
  let bestCharEnd = 0;
  let bestProgress = 0;

  for (let idx = minIdx; idx <= maxIdx; idx += 1) {
    const { norm: vNorm, indexMap } = normalizeWithMap(verses[idx]);
    if (!vNorm) continue;
    const cand = scoreVerseCandidate(
      vNorm,
      indexMap,
      fullNorm,
      tail,
      shortTail,
      tailBigrams,
      tailTrigrams
    );
    let score = cand.score;

    // Gentle proximity bias favoring current verse and the next 1~2 verses
    const delta = idx - curIdx;
    if (delta === 0) score += 0.08;
    else if (delta === 1 || delta === 2) score += 0.09;
    else if (delta < 0) score -= 0.05;
    else if (delta > 5) score -= (delta - 5) * 0.025;

    if (score > bestScore) {
      bestScore = score;
      bestIdx = idx;
      bestCharEnd = cand.charEnd;
      bestProgress = cand.progress;
    }
  }

  // Fallback full-chapter scan if user jumped far ahead/behind and spoke >= 7 chars
  if ((bestIdx === -1 || bestScore < 0.36) && fullNorm.length >= 7) {
    for (let idx = 0; idx < total; idx += 1) {
      if (idx >= minIdx && idx <= maxIdx) continue;
      const { norm: vNorm, indexMap } = normalizeWithMap(verses[idx]);
      if (!vNorm) continue;
      const cand = scoreVerseCandidate(
        vNorm,
        indexMap,
        fullNorm,
        tail,
        shortTail,
        tailBigrams,
        tailTrigrams
      );
      if (cand.score > bestScore && cand.score >= 0.56) {
        bestScore = cand.score;
        bestIdx = idx;
        bestCharEnd = cand.charEnd;
        bestProgress = cand.progress;
      }
    }
  }

  if (bestIdx === -1 || bestScore < 0.34) return null;

  return {
    verse: bestIdx + 1,
    charEnd: snapEndToWordBoundary(verses[bestIdx], bestCharEnd),
    confidence: Math.min(1, bestScore),
    progressInVerse: bestProgress,
  };
}
