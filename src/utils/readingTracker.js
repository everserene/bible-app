/* Real-time Korean Scripture reading position tracker.
   Matches streaming speech-recognition text against the current chapter's verses
   using Korean 2-gram / 3-gram overlap with a forward-biased sliding window so
   the reader scrolls directly to the verse currently being read aloud. */

function normalizeKo(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '');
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
 * Given a streaming speech transcript and the array of verses in the current chapter,
 * find the 1-based verse number the speaker is most likely currently reading.
 *
 * Uses the trailing ~24 Korean characters (most recent spoken words) and evaluates
 * a sliding window around `currentVerse` (slightly backward, generous forward lookahead)
 * so fast readers are tracked immediately without jumping to unrelated distant verses.
 *
 * Returns `{ verse: number, confidence: number, progressInVerse: number } | null`.
 */
export function matchSpokenVersePosition(transcript, verses, currentVerse = 1) {
  if (!Array.isArray(verses) || verses.length === 0) return null;
  const fullNorm = normalizeKo(transcript);
  if (fullNorm.length < 4) return null;

  // Focus on the most recently spoken 22 characters (the speaker's current position)
  const tail = fullNorm.slice(-22);
  const shortTail = fullNorm.slice(-10);
  const tailBigrams = buildNgrams(tail, 2);
  const tailTrigrams = buildNgrams(tail, 3);
  if (tailBigrams.size === 0) return null;

  const total = verses.length;
  const curIdx = Math.max(0, Math.min(total - 1, (currentVerse || 1) - 1));

  // Search from 1 verse behind up to 8 verses ahead (handles brisk reading or skipped lines)
  const minIdx = Math.max(0, curIdx - 1);
  const maxIdx = Math.min(total - 1, curIdx + 8);

  let bestIdx = -1;
  let bestScore = 0;
  let bestProgress = 0;

  for (let idx = minIdx; idx <= maxIdx; idx += 1) {
    const vNorm = normalizeKo(verses[idx]);
    if (!vNorm) continue;

    // 1. Direct recent phrase containment (strongest signal!)
    let score = 0;
    let matchPos = -1;

    if (shortTail.length >= 5) {
      const p = vNorm.lastIndexOf(shortTail);
      if (p !== -1) {
        score += 0.72;
        matchPos = p + shortTail.length;
      }
    }

    // Also check shorter 5-char exact suffix match for instant response
    if (matchPos === -1 && fullNorm.length >= 5) {
      const last5 = fullNorm.slice(-5);
      const p5 = vNorm.lastIndexOf(last5);
      if (p5 !== -1) {
        score += 0.45;
        matchPos = p5 + 5;
      }
    }

    // 2. Korean bigram & trigram overlap (tolerant of STT typos like "하나님이" -> "하나님은")
    let biHits = 0;
    for (const bg of tailBigrams) {
      if (vNorm.includes(bg)) biHits += 1;
    }
    const biRatio = biHits / tailBigrams.size;

    let triHits = 0;
    for (const tg of tailTrigrams) {
      if (vNorm.includes(tg)) triHits += 1;
    }
    const triRatio = tailTrigrams.size > 0 ? triHits / tailTrigrams.size : 0;

    score += biRatio * 0.45 + triRatio * 0.55;

    // Small proximity bonus favoring current verse or the very next 1~2 verses
    const delta = idx - curIdx;
    if (delta === 0) score += 0.06;
    else if (delta === 1 || delta === 2) score += 0.08;
    else if (delta > 4) score -= (delta - 4) * 0.03;

    if (score > bestScore) {
      bestScore = score;
      bestIdx = idx;
      if (matchPos >= 0) {
        bestProgress = Math.min(1, matchPos / Math.max(1, vNorm.length));
      } else {
        bestProgress = 0.35;
      }
    }
  }

  // Require clear match confidence so stray noise doesn't jump verses
  if (bestIdx === -1 || bestScore < 0.34) return null;

  return {
    verse: bestIdx + 1,
    confidence: Math.min(1, bestScore),
    progressInVerse: bestProgress,
  };
}
