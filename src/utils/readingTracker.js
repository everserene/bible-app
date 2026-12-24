/* Sequential Korean Scripture Voice Reading Synchronization Engine.
   - Decomposes Hangul into phonetic Jamo with Korean liaison (연음), vowel folding,
     and coda neutralization so STT pronunciation & particle variations align accurately.
   - Runs a bounded space-invariant semi-global sequence alignment (DP) over a tight
     forward window of the chapter's word stream so spacing differences, minor STT errors,
     omissions, and repetitions are handled cleanly without ever jumping to unrelated verses.
   - Maintains a strictly monotonic confirmed reading position (`confirmedWordIdx`) with
     confidence + skip-distance guardrails and interim anti-flicker hysteresis. */

const HANGUL_BASE = 0xac00;
const HANGUL_END = 0xd7a3;

// Standard Unicode Hangul Jamo tables
const CHO_TABLE = [
  'ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ',
  'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ',
];
const JUNG_TABLE = [
  'ㅏ', 'ㅐ', 'ㅑ', 'ㅒ', 'ㅓ', 'ㅔ', 'ㅕ', 'ㅖ', 'ㅗ', 'ㅘ', 'ㅙ',
  'ㅚ', 'ㅛ', 'ㅜ', 'ㅝ', 'ㅞ', 'ㅟ', 'ㅠ', 'ㅡ', 'ㅢ', 'ㅣ',
];
const JONG_TABLE = [
  '', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ',
  'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ',
  'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ',
];

// Korean vowel phonetic folding (merges commonly confused vowels in Korean STT)
const VOWEL_FOLD = {
  ㅐ: 'ㅔ',
  ㅒ: 'ㅖ',
  ㅙ: 'ㅞ',
  ㅚ: 'ㅞ',
  ㅢ: 'ㅣ',
};

// Complex coda simplification to primary spoken sound (음절 끝소리 규칙)
const CODA_SIMPLIFY = {
  ㄲ: 'ㄱ',
  ㄳ: 'ㄱ',
  ㄵ: 'ㄴ',
  ㄶ: 'ㄴ',
  ㄺ: 'ㄱ',
  ㄻ: 'ㅁ',
  ㄼ: 'ㄹ',
  ㄽ: 'ㄹ',
  ㄾ: 'ㄹ',
  ㄿ: 'ㅂ',
  ㅀ: 'ㄹ',
  ㅄ: 'ㅂ',
  ㅆ: 'ㅅ',
};

// Phonetic similarity groups for soft substitution cost in sequence alignment
const CONSONANT_GROUPS = [
  new Set(['ㄱ', 'ㄲ', 'ㅋ']),
  new Set(['ㄷ', 'ㄸ', 'ㅌ', 'ㅅ', 'ㅆ', 'ㅈ', 'ㅉ', 'ㅊ']),
  new Set(['ㅂ', 'ㅃ', 'ㅍ']),
  new Set(['ㄴ', 'ㄹ', 'ㅁ', 'ㅇ']),
];

const VOWEL_GROUPS = [
  new Set(['ㅏ', 'ㅓ', 'ㅔ', 'ㅑ', 'ㅕ', 'ㅖ']),
  new Set(['ㅗ', 'ㅜ', 'ㅡ', 'ㅛ', 'ㅠ', 'ㅘ', 'ㅝ', 'ㅞ', 'ㅟ']),
  new Set(['ㅣ', 'ㅔ', 'ㅖ', 'ㅟ']),
];

function jamoSubCost(a, b) {
  if (a === b) return 0;
  for (let i = 0; i < CONSONANT_GROUPS.length; i += 1) {
    if (CONSONANT_GROUPS[i].has(a) && CONSONANT_GROUPS[i].has(b)) return 0.35;
  }
  for (let i = 0; i < VOWEL_GROUPS.length; i += 1) {
    if (VOWEL_GROUPS[i].has(a) && VOWEL_GROUPS[i].has(b)) return 0.35;
  }
  return 1.0;
}

/**
 * Convert Korean / alphanumeric text into a space-free phonetic Jamo sequence.
 * Handles punctuation stripping, vowel folding, coda simplification, and Korean liaison (연음)
 * so e.g. "흑암이" == "흐감이", "빛이" == "비치", "창조 하시니라" == "창조하시니라".
 */
export function toPhoneticJamo(text) {
  const src = String(text || '').toLowerCase();
  const out = [];
  let prevHadCoda = false;

  for (let i = 0; i < src.length; i += 1) {
    const code = src.charCodeAt(i);
    if (code >= HANGUL_BASE && code <= HANGUL_END) {
      const s = code - HANGUL_BASE;
      const choIdx = Math.floor(s / 588);
      const jungIdx = Math.floor((s % 588) / 28);
      const jongIdx = s % 28;

      const cho = CHO_TABLE[choIdx];
      const jungRaw = JUNG_TABLE[jungIdx];
      const jung = VOWEL_FOLD[jungRaw] || jungRaw;
      const jongRaw = JONG_TABLE[jongIdx];
      const jong = CODA_SIMPLIFY[jongRaw] || jongRaw;

      // Liaison (연음): drop silent onset 'ㅇ' when immediately following a consonant coda
      if (!(cho === 'ㅇ' && prevHadCoda)) {
        // Also collapse initial silent 'ㅇ' at syllable starts only after vowels? Keep it for vowel-vowel boundaries
        out.push(cho);
      }
      out.push(jung);
      if (jong) {
        out.push(jong);
        prevHadCoda = true;
      } else {
        prevHadCoda = false;
      }
    } else if ((code >= 48 && code <= 57) || (code >= 97 && code <= 122)) {
      out.push(src[i]);
      prevHadCoda = false;
    }
    // Whitespace & punctuation are intentionally ignored (do not break liaison across Korean word boundaries)
  }

  return out;
}

/**
 * Snap a character index backward to the last COMPLETED Korean word boundary
 * so unconfirmed/partially-read words are never prematurely bolded.
 */
export function snapCompletedWordEnd(text, rawPos) {
  const str = String(text || '');
  const len = str.length;
  if (len === 0) return 0;
  const clamped = Math.max(0, Math.min(len, Math.floor(rawPos || 0)));
  if (clamped >= len) return len;
  if (clamped === 0) return 0;
  // If we're already right at a whitespace/punctuation boundary, trim trailing whitespace cleanly
  if (/[\s.,;:!?'"”’)\]]/.test(str[clamped])) {
    let end = clamped;
    while (end > 0 && /\s/.test(str[end - 1])) end -= 1;
    return end;
  }
  // Otherwise step back to the end of the previous completed word (never bold a half-read word)
  let idx = clamped;
  while (idx > 0 && !/\s/.test(str[idx - 1])) {
    idx -= 1;
  }
  while (idx > 0 && /\s/.test(str[idx - 1])) {
    idx -= 1;
  }
  return idx;
}

/**
 * Tokenize a chapter's verses into a flat sequential array of original words with exact
 * `(verse, charStart, charEnd, jamo)` metadata, leaving the original Bible text completely untouched.
 */
export function tokenizeChapterVerses(verses) {
  const tokens = [];
  if (!Array.isArray(verses)) return tokens;

  const wordRegex = /\S+/g;
  for (let vIdx = 0; vIdx < verses.length; vIdx += 1) {
    const raw = String(verses[vIdx] || '');
    wordRegex.lastIndex = 0;
    let m = wordRegex.exec(raw);
    while (m !== null) {
      const wordText = m[0];
      const jamo = toPhoneticJamo(wordText);
      if (jamo.length > 0) {
        tokens.push({
          wordIdx: tokens.length,
          verse: vIdx + 1,
          charStart: m.index,
          charEnd: m.index + wordText.length,
          text: wordText,
          jamo,
        });
      }
      m = wordRegex.exec(raw);
    }
  }
  return tokens;
}

/**
 * Bounded semi-global phonetic Jamo sequence alignment.
 * Aligns the spoken Jamo tail `hyp` against a forward window of reference Bible tokens,
 * favoring sequential continuation right after `expectedStartWordIdx` and returning
 * the best matched reference word index + normalized alignment confidence (0..1).
 */
function alignJamoTailToWindow(hyp, windowTokens, expectedStartWordIdx, skipPenaltyPerWord = 0.28) {
  const M = hyp.length;
  if (M < 4 || windowTokens.length === 0) return null;

  // Flatten window tokens into one continuous phonetic Jamo stream (space-invariant!)
  const ref = [];
  const refWordIdx = [];
  const wordEndJamoPos = new Map();
  const wordJamoLen = new Map();
  let prevHadCoda = false;

  for (let t = 0; t < windowTokens.length; t += 1) {
    const tok = windowTokens[t];
    const startPos = ref.length;
    for (let k = 0; k < tok.jamo.length; k += 1) {
      const ch = tok.jamo[k];
      // Liaison across word boundary as well (e.g. "빛이 있으라" -> drop silent 'ㅇ' after coda)
      if (k === 0 && ch === 'ㅇ' && prevHadCoda) continue;
      ref.push(ch);
      refWordIdx.push(tok.wordIdx);
    }
    const added = ref.length - startPos;
    wordJamoLen.set(tok.wordIdx, Math.max(1, added));
    wordEndJamoPos.set(tok.wordIdx, ref.length);
    const lastCh = ref.length > 0 ? ref[ref.length - 1] : '';
    prevHadCoda = Boolean(lastCh && !VOWEL_GROUPS.some((g) => g.has(lastCh)));
  }

  const N = ref.length;
  if (N < 4) return null;

  // Semi-global DP:
  // dp[i][j] = min edit cost aligning hyp[0..i-1] to a substring of ref ending at ref[j-1].
  // Row 0 is initialized with a gentle skip penalty if alignment starts far ahead of expectedStartWordIdx
  // so sequential reading ALWAYS beats distant repeated Bible phrases (e.g. "하나님이", "이르시되").
  const DEL_COST = 0.85; // spoken syllable missing from Bible (e.g. repeated/extra STT syllable)
  const INS_COST = 0.85; // Bible syllable skipped/dropped by STT

  let prevRow = new Float32Array(N + 1);
  let currRow = new Float32Array(N + 1);
  let prevStart = new Int32Array(N + 1);
  let currStart = new Int32Array(N + 1);

  for (let j = 0; j <= N; j += 1) {
    const startWord = j < N ? refWordIdx[j] : windowTokens[windowTokens.length - 1].wordIdx;
    const forwardSkip = Math.max(0, startWord - expectedStartWordIdx);
    prevRow[j] = forwardSkip * skipPenaltyPerWord;
    prevStart[j] = j;
  }

  for (let i = 1; i <= M; i += 1) {
    const hCh = hyp[i - 1];
    currRow[0] = prevRow[0] + DEL_COST;
    currStart[0] = prevStart[0];

    for (let j = 1; j <= N; j += 1) {
      const sub = prevRow[j - 1] + jamoSubCost(hCh, ref[j - 1]);
      const del = prevRow[j] + DEL_COST;
      const ins = currRow[j - 1] + INS_COST;

      if (sub <= del && sub <= ins) {
        currRow[j] = sub;
        currStart[j] = prevStart[j - 1];
      } else if (del <= ins) {
        currRow[j] = del;
        currStart[j] = prevStart[j];
      } else {
        currRow[j] = ins;
        currStart[j] = currStart[j - 1];
      }
    }

    const tmpRow = prevRow;
    prevRow = currRow;
    currRow = tmpRow;
    const tmpStart = prevStart;
    prevStart = currStart;
    currStart = tmpStart;
  }

  // Find lowest-cost alignment end position j in [1..N]
  let bestJ = -1;
  let bestCost = Infinity;
  let bestStartJ = 0;

  for (let j = 1; j <= N; j += 1) {
    if (prevRow[j] < bestCost) {
      bestCost = prevRow[j];
      bestJ = j;
      bestStartJ = prevStart[j];
    }
  }

  if (bestJ <= 0) return null;

  // Remove the initial start-skip bias when computing pure phonetic match accuracy
  const startWord = bestStartJ < N ? refWordIdx[bestStartJ] : windowTokens[0].wordIdx;
  const startBias = Math.max(0, startWord - expectedStartWordIdx) * skipPenaltyPerWord;
  const pureEditCost = Math.max(0, bestCost - startBias);
  const matchedRefLen = Math.max(1, bestJ - bestStartJ);
  const normDenom = Math.max(M, matchedRefLen);
  const confidence = Math.max(0, 1 - pureEditCost / normDenom);

  // Map bestJ back to the highest COMPLETED word (require >= 58% of final word's Jamo matched
  // so long Korean verbs confirm promptly as soon as spoken without bolding unread words ahead)
  const endWordIdx = refWordIdx[bestJ - 1];
  const endWordFullPos = wordEndJamoPos.get(endWordIdx) || bestJ;
  const endWordLen = wordJamoLen.get(endWordIdx) || 1;
  const endWordStartPos = endWordFullPos - endWordLen;
  const matchedInEndWord = bestJ - endWordStartPos;
  const endWordCoverage = matchedInEndWord / endWordLen;

  let resolvedWordIdx = endWordIdx;
  if (endWordCoverage < 0.58) {
    resolvedWordIdx = endWordIdx - 1;
  }

  return {
    wordIdx: resolvedWordIdx,
    confidence,
    matchedJamoLen: matchedRefLen,
    startWordIdx: startWord,
  };
}

/**
 * Stateful sequential chapter reading synchronization tracker.
 * - Supports fast initial lock-on across all currently visible verses on screen.
 * - Commits monotonic forward progress in real time (~150ms latency) without pendingHits starvation.
 * - Preserves exact last confirmed position across pauses, repetitions, STT errors, and restarts.
 */
export class ChapterReadingTracker {
  constructor(verses, startVerse = 1, visibleRange = null) {
    this.verses = Array.isArray(verses) ? verses : [];
    this.tokens = tokenizeChapterVerses(this.verses);
    const totalV = Math.max(1, this.verses.length);
    this.anchorVerse = Math.max(1, Math.min(totalV, startVerse || 1));
    this.anchorWordIdx = this.findFirstWordOfVerse(this.anchorVerse);
    this.visibleMinVerse = Math.max(1, Math.min(totalV, visibleRange?.minVerse || this.anchorVerse));
    this.visibleMaxVerse = Math.max(
      this.visibleMinVerse,
      Math.min(totalV, visibleRange?.maxVerse || Math.min(totalV, this.anchorVerse + 6))
    );
    // -1 before anchor means NO words have been confirmed yet (never bold unread text!)
    this.confirmedWordIdx = this.anchorWordIdx - 1;
    this.lockedOn = false;
    this.pendingCandidateIdx = -1;
    this.finalJamoTail = [];
    this.lastConfidence = 0;
  }

  findFirstWordOfVerse(verseNum) {
    const idx = this.tokens.findIndex((t) => t.verse >= verseNum);
    return idx >= 0 ? idx : this.tokens.length;
  }

  findLastWordOfVerse(verseNum) {
    let last = -1;
    for (let i = 0; i < this.tokens.length; i += 1) {
      if (this.tokens[i].verse <= verseNum) last = i;
      else break;
    }
    return last >= 0 ? last : this.tokens.length - 1;
  }

  /**
   * Explicitly reposition the reading anchor (e.g., when user taps a verse to jump/resync).
   * Locks sequential tracking directly from `verseNum` with 0 unconfirmed words highlighted.
   */
  setAnchorVerse(verseNum) {
    const totalV = Math.max(1, this.verses.length);
    this.anchorVerse = Math.max(1, Math.min(totalV, verseNum || 1));
    this.anchorWordIdx = this.findFirstWordOfVerse(this.anchorVerse);
    this.visibleMinVerse = this.anchorVerse;
    this.visibleMaxVerse = Math.min(totalV, this.anchorVerse + 4);
    this.confirmedWordIdx = this.anchorWordIdx - 1;
    this.lockedOn = true;
    this.pendingCandidateIdx = -1;
    this.finalJamoTail = [];
    this.lastConfidence = 0;
    return this.getSnapshot();
  }

  /**
   * Call when the underlying SpeechRecognition engine restarts after a pause/timeout.
   * Preserves `confirmedWordIdx` and `anchorVerse` without losing reading progress!
   */
  onRecognitionRestart() {
    this.pendingCandidateIdx = -1;
    this.finalJamoTail = this.finalJamoTail.slice(-6);
  }

  /**
   * Feed newly finalized and/or current interim transcript text from SpeechRecognition.
   * Returns `{ changed: boolean, ...snapshot }`.
   */
  processSpeechUpdate({ newFinalText = '', interimText = '' }) {
    if (this.tokens.length === 0) {
      return { changed: false, ...this.getSnapshot() };
    }

    const isFinalUpdate = Boolean(newFinalText && newFinalText.trim());
    if (isFinalUpdate) {
      const finalJamo = toPhoneticJamo(newFinalText);
      if (finalJamo.length > 0) {
        this.finalJamoTail = [...this.finalJamoTail, ...finalJamo].slice(-28);
      }
    }

    const interimJamo = interimText ? toPhoneticJamo(interimText) : [];
    const combined = [...this.finalJamoTail, ...interimJamo];
    if (combined.length < 4 && interimJamo.length < 4) {
      return { changed: false, ...this.getSnapshot() };
    }

    // Prioritize the freshest spoken edge (interim itself + short tail) for sub-300ms response,
    // plus a medium context tail for error-tolerant recovery.
    const tails = [];
    if (interimJamo.length >= 4) {
      tails.push(interimJamo.slice(-22));
    }
    if (combined.length >= 4) {
      tails.push(combined.slice(-16));
    }
    if (combined.length >= 20) {
      tails.push(combined.slice(-30));
    }

    // Phase 1: Initial lock-on (before first word confirmed) -> search ALL visible verses on screen
    // so if user begins reading verse 3 on screen, it locks on immediately!
    if (!this.lockedOn) {
      const lockStart = this.findFirstWordOfVerse(this.visibleMinVerse);
      const lockEnd = Math.min(
        this.tokens.length,
        this.findLastWordOfVerse(this.visibleMaxVerse) + 1
      );
      const lockTokens = this.tokens.slice(lockStart, lockEnd);
      if (lockTokens.length === 0) {
        return { changed: false, ...this.getSnapshot() };
      }

      let bestLock = null;
      for (let i = 0; i < tails.length; i += 1) {
        const hyp = tails[i];
        if (hyp.length < 5) continue;
        // Minimal start bias (0.02) so any visible verse on screen (v1, v3, v5) locks on instantly!
        const aligned = alignJamoTailToWindow(hyp, lockTokens, lockStart, 0.02);
        if (!aligned || aligned.wordIdx < lockStart) continue;
        // Require a clean phrase match (>= 0.74 & >= 7 Jamo) to lock onto the user's starting verse
        if (aligned.confidence >= 0.74 && aligned.matchedJamoLen >= 7) {
          if (
            !bestLock ||
            aligned.confidence > bestLock.confidence + 0.03 ||
            (Math.abs(aligned.confidence - bestLock.confidence) <= 0.03 &&
              aligned.matchedJamoLen > bestLock.matchedJamoLen)
          ) {
            bestLock = aligned;
          }
        }
      }

      if (!bestLock) {
        return { changed: false, ...this.getSnapshot() };
      }

      const startTok = this.tokens[bestLock.startWordIdx] || this.tokens[bestLock.wordIdx];
      this.anchorVerse = startTok.verse;
      this.anchorWordIdx = this.findFirstWordOfVerse(this.anchorVerse);
      this.confirmedWordIdx = bestLock.wordIdx;
      this.lockedOn = true;
      this.lastConfidence = bestLock.confidence;
      this.pendingCandidateIdx = -1;
      return { changed: true, ...this.getSnapshot() };
    }

    // Phase 2: Strictly sequential forward tracking from last confirmed word
    const expectedNextIdx = Math.max(this.anchorWordIdx, this.confirmedWordIdx + 1);
    if (expectedNextIdx >= this.tokens.length) {
      return { changed: false, ...this.getSnapshot() };
    }

    // Tight sequential window: 2 words lookbehind (absorbs repetitions) + up to 16 words ahead
    const winStart = Math.max(this.anchorWordIdx, expectedNextIdx - 2);
    const winEnd = Math.min(this.tokens.length, expectedNextIdx + 16);
    const windowTokens = this.tokens.slice(winStart, winEnd);

    let bestAlign = null;
    for (let i = 0; i < tails.length; i += 1) {
      const hyp = tails[i];
      if (hyp.length < 4) continue;
      const aligned = alignJamoTailToWindow(hyp, windowTokens, expectedNextIdx);
      if (!aligned) continue;
      if (aligned.wordIdx <= this.confirmedWordIdx) continue;

      const skipWords = aligned.wordIdx - this.confirmedWordIdx;
      // Sequential skip-distance confidence guardrails (fast on normal steps, strict on skips)
      let minConf = 0.62;
      let minJamo = 4;
      if (skipWords >= 4 && skipWords <= 7) {
        minConf = 0.72;
        minJamo = 9;
      } else if (skipWords >= 8 && skipWords <= 15) {
        minConf = 0.8;
        minJamo = 13;
      } else if (skipWords > 15) {
        continue;
      }

      if (aligned.confidence >= minConf && aligned.matchedJamoLen >= minJamo) {
        if (
          !bestAlign ||
          aligned.confidence > bestAlign.confidence + 0.04 ||
          (Math.abs(aligned.confidence - bestAlign.confidence) <= 0.04 &&
            aligned.wordIdx > bestAlign.wordIdx)
        ) {
          bestAlign = aligned;
        }
      }
    }

    if (!bestAlign) {
      return { changed: false, ...this.getSnapshot() };
    }

    const skipWords = bestAlign.wordIdx - this.confirmedWordIdx;
    let shouldCommit = false;

    if (isFinalUpdate) {
      // Finalized speech passing guardrails commits immediately
      shouldCommit = true;
    } else if (bestAlign.confidence >= 0.68 && skipWords <= 5) {
      // Responsive immediate interim commit for normal sequential reading
      shouldCommit = true;
    } else if (bestAlign.confidence >= 0.78 && skipWords <= 12) {
      // Fast recovery after a brief STT restart or fast clause
      shouldCommit = true;
    } else if (
      this.pendingCandidateIdx >= 0 &&
      bestAlign.wordIdx >= this.pendingCandidateIdx &&
      bestAlign.wordIdx <= this.pendingCandidateIdx + 4
    ) {
      // Monotonic forward agreement across 2 consecutive interim ticks (prevents starvation!)
      shouldCommit = true;
    } else {
      this.pendingCandidateIdx = bestAlign.wordIdx;
    }

    if (!shouldCommit) {
      return { changed: false, ...this.getSnapshot() };
    }

    // Strictly monotonic forward update — never un-bold previously confirmed text!
    if (bestAlign.wordIdx > this.confirmedWordIdx) {
      this.confirmedWordIdx = bestAlign.wordIdx;
      this.lastConfidence = bestAlign.confidence;
      this.pendingCandidateIdx = -1;
      return { changed: true, ...this.getSnapshot() };
    }

    return { changed: false, ...this.getSnapshot() };
  }

  getSnapshot() {
    if (this.confirmedWordIdx < this.anchorWordIdx || this.confirmedWordIdx < 0) {
      return {
        anchorVerse: this.anchorVerse,
        confirmedVerse: 0,
        confirmedCharEnd: 0,
        confirmedWordIdx: this.confirmedWordIdx,
        confidence: this.lastConfidence,
        progressInVerse: 0,
      };
    }
    const tok = this.tokens[Math.min(this.confirmedWordIdx, this.tokens.length - 1)];
    const vText = this.verses[tok.verse - 1] || '';
    return {
      anchorVerse: this.anchorVerse,
      confirmedVerse: tok.verse,
      confirmedCharEnd: tok.charEnd,
      confirmedWordIdx: tok.wordIdx,
      confidence: this.lastConfidence,
      progressInVerse: vText.length > 0 ? Math.min(1, tok.charEnd / vText.length) : 0,
    };
  }
}
