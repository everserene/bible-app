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
  if (M < 2 || windowTokens.length === 0) return null;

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
  if (N < 2) return null;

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

  // Map bestJ back to the active word once >= 42% of its Jamo is matched
  // (fast enough to feel immediate without prematurely bolding unread words ahead!)
  const endWordIdx = refWordIdx[bestJ - 1];
  const endWordFullPos = wordEndJamoPos.get(endWordIdx) || bestJ;
  const endWordLen = wordJamoLen.get(endWordIdx) || 1;
  const endWordStartPos = endWordFullPos - endWordLen;
  const matchedInEndWord = bestJ - endWordStartPos;
  const endWordCoverage = matchedInEndWord / endWordLen;

  let resolvedWordIdx = endWordIdx;
  if (endWordCoverage < 0.42) {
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
 * Zero-bias full-chapter phonetic Jamo alignment with top-2 verse disambiguation.
 * Finds the best matching verse anywhere in the chapter AND the runner-up distinct verse,
 * returning `{ best, margin }` so generic repeated phrases (e.g. "하나님이", "이르시되")
 * NEVER falsely lock onto verse 1, while any distinctive 2~3 word phrase from ANY verse
 * in the middle of the chapter locks on immediately!
 */
function findUniqueVerseMatchInChapter(hyp, allTokens) {
  const M = hyp.length;
  if (M < 6 || allTokens.length === 0) return null;

  const ref = [];
  const refWordIdx = [];
  const refVerse = [];
  const wordEndJamoPos = new Map();
  const wordJamoLen = new Map();
  let prevHadCoda = false;

  for (let t = 0; t < allTokens.length; t += 1) {
    const tok = allTokens[t];
    const startPos = ref.length;
    for (let k = 0; k < tok.jamo.length; k += 1) {
      const ch = tok.jamo[k];
      if (k === 0 && ch === 'ㅇ' && prevHadCoda) continue;
      ref.push(ch);
      refWordIdx.push(tok.wordIdx);
      refVerse.push(tok.verse);
    }
    const added = ref.length - startPos;
    wordJamoLen.set(tok.wordIdx, Math.max(1, added));
    wordEndJamoPos.set(tok.wordIdx, ref.length);
    const lastCh = ref.length > 0 ? ref[ref.length - 1] : '';
    prevHadCoda = Boolean(lastCh && !VOWEL_GROUPS.some((g) => g.has(lastCh)));
  }

  const N = ref.length;
  if (N < 8) return null;

  const DEL_COST = 0.85;
  const INS_COST = 0.85;

  let prevRow = new Float32Array(N + 1);
  let currRow = new Float32Array(N + 1);
  let prevStart = new Int32Array(N + 1);
  let currStart = new Int32Array(N + 1);

  // Zero start bias across the entire chapter so middle/late verses compete 100% fairly with verse 1!
  for (let j = 0; j <= N; j += 1) {
    prevRow[j] = 0;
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

  // Find the single best alignment span `best1` across the chapter
  let best1 = null;
  for (let j = 1; j <= N; j += 1) {
    const startJ = prevStart[j];
    const matchedLen = Math.max(1, j - startJ);
    const conf = Math.max(0, 1 - prevRow[j] / Math.max(M, matchedLen));
    if (
      !best1 ||
      conf > best1.confidence ||
      (conf === best1.confidence && matchedLen > best1.matchedJamoLen)
    ) {
      best1 = {
        verse: refVerse[j - 1],
        confidence: conf,
        bestJ: j,
        startJ,
        matchedJamoLen: matchedLen,
      };
    }
  }

  if (!best1) return null;

  // Find the strongest DISJOINT runner-up match in another verse so that a 1-Jamo bleed
  // across the end boundary of `best1`'s own verse NEVER competes against `best1` itself!
  let best2 = null;
  for (let j = 1; j <= N; j += 1) {
    const startJ = prevStart[j];
    if (startJ < best1.bestJ && j > best1.startJ) continue; // overlaps best1's physical match
    const v = refVerse[j - 1];
    if (v === best1.verse) continue;
    const matchedLen = Math.max(1, j - startJ);
    const conf = Math.max(0, 1 - prevRow[j] / Math.max(M, matchedLen));
    if (!best2 || conf > best2.confidence) {
      best2 = {
        verse: v,
        confidence: conf,
        bestJ: j,
        startJ,
        matchedJamoLen: matchedLen,
      };
    }
  }

  const endWordIdx = refWordIdx[best1.bestJ - 1];
  const endWordFullPos = wordEndJamoPos.get(endWordIdx) || best1.bestJ;
  const endWordLen = wordJamoLen.get(endWordIdx) || 1;
  const endWordStartPos = endWordFullPos - endWordLen;
  const endWordCoverage = (best1.bestJ - endWordStartPos) / endWordLen;
  const resolvedWordIdx = endWordCoverage < 0.42 ? endWordIdx - 1 : endWordIdx;
  const startWordIdx = best1.startJ < N ? refWordIdx[best1.startJ] : resolvedWordIdx;

  const margin = best1.confidence - (best2 ? best2.confidence : 0);

  return {
    verse: best1.verse,
    wordIdx: resolvedWordIdx,
    startWordIdx,
    confidence: best1.confidence,
    matchedJamoLen: best1.matchedJamoLen,
    margin,
  };
}

/**
 * Stateful sequential chapter reading synchronization tracker.
 * - Zero-bias full-chapter initial lock-on with top-2 verse disambiguation:
 *   starts accurately from ANY verse in the chapter (beginning, middle, or end) and
 *   never falsely locks onto verse 1 on generic words like "하나님이" or "이르시되".
 * - Fast monotonic forward progression with first-syllable word confirmation.
 * - Safe mid-session relocation if the reader intentionally jumps to a different verse
 *   and speaks a distinctive phrase (>= 15 Jamo, high confidence & clear uniqueness margin).
 */
export class ChapterReadingTracker {
  constructor(verses, startVerse = 1) {
    this.verses = Array.isArray(verses) ? verses : [];
    this.tokens = tokenizeChapterVerses(this.verses);
    // Cumulative chapter-wide character offsets (with 2-char breath pause between verses)
    this.verseCharStarts = [];
    let acc = 0;
    for (let i = 0; i < this.verses.length; i += 1) {
      this.verseCharStarts.push(acc);
      acc += String(this.verses[i] || '').length + 2;
    }
    this.totalChapterChars = Math.max(0, acc - 2);

    const totalV = Math.max(1, this.verses.length);
    this.anchorVerse = Math.max(1, Math.min(totalV, startVerse || 1));
    this.anchorWordIdx = this.findFirstWordOfVerse(this.anchorVerse);
    // -1 before anchor means NO words have been confirmed yet (never bold unread text!)
    this.confirmedWordIdx = this.anchorWordIdx - 1;
    this.lockedOn = false;
    this.pendingCandidateIdx = -1;
    this.finalJamoTail = [];
    this.lastConfidence = 0;
    this.englishTracker = null;
    this.activeLang = 'ko';
  }

  /**
   * Attach or clear parallel English verses (1-indexed array matching chapter verses)
   * so the user can read aloud in English while parallel view is enabled.
   */
  setEnglishVerses(englishVerses) {
    if (Array.isArray(englishVerses) && englishVerses.some((v) => Boolean(v && String(v).trim()))) {
      this.englishTracker = new ChapterReadingTracker(englishVerses, this.anchorVerse);
      if (this.lockedOn) {
        this.englishTracker.setAnchorVerse(this.anchorVerse);
      }
    } else {
      this.englishTracker = null;
      this.activeLang = 'ko';
    }
  }

  isLockedOn() {
    return Boolean(this.lockedOn || this.englishTracker?.lockedOn);
  }

  getGlobalCharOffset(verseNum, charEnd = 0) {
    if (this.activeLang === 'en' && this.englishTracker) {
      return this.englishTracker.getGlobalCharOffset(verseNum, charEnd);
    }
    if (this.verses.length === 0) return 0;
    const vIdx = Math.max(0, Math.min(this.verses.length - 1, (verseNum || 1) - 1));
    const vLen = String(this.verses[vIdx] || '').length;
    const clampedChar = Math.max(0, Math.min(vLen, Math.floor(charEnd || 0)));
    return (this.verseCharStarts[vIdx] || 0) + clampedChar;
  }

  snapshotAtGlobalChar(globalChar) {
    if (this.activeLang === 'en' && this.englishTracker) {
      return {
        ...this.englishTracker.snapshotAtGlobalChar(globalChar),
        readingLang: 'en',
      };
    }
    if (this.verses.length === 0) {
      return {
        anchorVerse: this.anchorVerse,
        confirmedVerse: 0,
        confirmedCharEnd: 0,
        confirmedWordIdx: this.confirmedWordIdx,
        confidence: this.lastConfidence,
        progressInVerse: 0,
        readingLang: 'ko',
      };
    }
    const clamped = Math.max(0, Math.min(this.totalChapterChars, Math.floor(globalChar || 0)));
    let vIdx = 0;
    for (let i = 0; i < this.verseCharStarts.length; i += 1) {
      if (clamped >= this.verseCharStarts[i]) {
        vIdx = i;
      } else {
        break;
      }
    }
    const vText = String(this.verses[vIdx] || '');
    const vStart = this.verseCharStarts[vIdx] || 0;
    const localChar = Math.max(0, Math.min(vText.length, clamped - vStart));
    return {
      anchorVerse: this.anchorVerse,
      confirmedVerse: vIdx + 1,
      confirmedCharEnd: localChar,
      confirmedWordIdx: this.confirmedWordIdx,
      confidence: this.lastConfidence,
      progressInVerse: vText.length > 0 ? Math.min(1, localChar / vText.length) : 0,
      readingLang: 'ko',
    };
  }

  findFirstWordOfVerse(verseNum) {
    const idx = this.tokens.findIndex((t) => t.verse >= verseNum);
    return idx >= 0 ? idx : this.tokens.length;
  }

  /**
   * Explicitly reposition the reading anchor (e.g., when user taps a verse to jump/resync).
   * Locks sequential tracking directly from `verseNum` with 0 unconfirmed words highlighted.
   */
  setAnchorVerse(verseNum) {
    const totalV = Math.max(1, this.verses.length);
    this.anchorVerse = Math.max(1, Math.min(totalV, verseNum || 1));
    this.anchorWordIdx = this.findFirstWordOfVerse(this.anchorVerse);
    this.confirmedWordIdx = this.anchorWordIdx - 1;
    this.lockedOn = true;
    this.pendingCandidateIdx = -1;
    this.finalJamoTail = [];
    this.lastConfidence = 0;
    if (this.englishTracker) {
      this.englishTracker.setAnchorVerse(this.anchorVerse);
    }
    return this.getSnapshot();
  }

  /**
   * Call when the underlying SpeechRecognition engine restarts after a pause/timeout.
   * Preserves `confirmedWordIdx` and `anchorVerse` without losing reading progress!
   */
  onRecognitionRestart() {
    this.pendingCandidateIdx = -1;
    this.finalJamoTail = this.finalJamoTail.slice(-6);
    if (this.englishTracker) {
      this.englishTracker.onRecognitionRestart();
    }
  }

  /**
   * Feed newly finalized and/or current interim transcript text from SpeechRecognition.
   * Automatically routes Latin/English transcripts to `englishTracker` when parallel English is loaded.
   * Returns `{ changed: boolean, relocated: boolean, readingLang: 'ko' | 'en', ...snapshot }`.
   */
  processSpeechUpdate({ newFinalText = '', interimText = '' }) {
    if (this.englishTracker) {
      const sample = `${newFinalText || ''} ${interimText || ''}`;
      const latinCount = (sample.match(/[a-zA-Z]/g) || []).length;
      const hangulCount = (sample.match(/[가-힣]/g) || []).length;
      if (latinCount >= 3 && latinCount > hangulCount) {
        const prevLang = this.activeLang;
        const engRes = this.englishTracker.processSpeechUpdate({ newFinalText, interimText });
        if (engRes.changed && engRes.confirmedVerse > 0) {
          this.activeLang = 'en';
          this.anchorVerse = engRes.anchorVerse;
          return {
            ...engRes,
            relocated: Boolean(engRes.relocated || prevLang !== 'en'),
            readingLang: 'en',
          };
        }
        return { changed: false, relocated: false, ...this.getSnapshot() };
      }
    }

    if (this.tokens.length === 0) {
      return { changed: false, relocated: false, ...this.getSnapshot() };
    }

    const switchedBackToKo = this.activeLang === 'en';
    const isFinalUpdate = Boolean(newFinalText && newFinalText.trim());
    if (isFinalUpdate) {
      const finalJamo = toPhoneticJamo(newFinalText);
      if (finalJamo.length > 0) {
        this.finalJamoTail = [...this.finalJamoTail, ...finalJamo].slice(-32);
      }
    }

    const interimJamo = interimText ? toPhoneticJamo(interimText) : [];
    const combined = [...this.finalJamoTail, ...interimJamo];
    const minNeeded = this.lockedOn ? 2 : 5;
    if (combined.length < minNeeded && interimJamo.length < minNeeded) {
      return { changed: false, relocated: false, ...this.getSnapshot() };
    }

    if (switchedBackToKo) {
      this.activeLang = 'ko';
    }

    const tails = [];
    if (interimJamo.length >= 2) {
      tails.push(interimJamo.slice(-26));
    }
    if (combined.length >= 2) {
      tails.push(combined.slice(-18));
    }
    if (combined.length >= 20) {
      tails.push(combined.slice(-32));
    }

    // Phase 1: Zero-bias full-chapter initial lock-on (before first confirmed word)
    // - Allows starting from ANY verse in the chapter (1절, 5절, 15절, 30절)
    // - Tests multiple fresh tail lengths (12, 18, 28 Jamo) so continuous speech crossing from
    //   the previous chapter into this chapter immediately isolates the new chapter's words
    //   without prior-chapter trailing words dragging down confidence!
    if (!this.lockedOn) {
      const lockCandidates = [];
      const pushCand = (arr, maxLen) => {
        if (arr.length < 6) return;
        const slice = arr.length > maxLen ? arr.slice(-maxLen) : arr;
        const key = slice.join('');
        if (!lockCandidates.some((c) => c.key === key)) {
          lockCandidates.push({ hyp: slice, key });
        }
      };
      pushCand(interimJamo, 12);
      pushCand(interimJamo, 18);
      pushCand(interimJamo, 28);
      pushCand(combined, 12);
      pushCand(combined, 18);
      pushCand(combined, 28);

      if (lockCandidates.length === 0) {
        return { changed: false, relocated: false, ...this.getSnapshot() };
      }

      let bestHit = null;
      for (let i = 0; i < lockCandidates.length; i += 1) {
        const hit = findUniqueVerseMatchInChapter(lockCandidates[i].hyp, this.tokens);
        if (!hit || hit.wordIdx < 0) continue;
        const isDistinctiveShort =
          hit.matchedJamoLen >= 6 && hit.confidence >= 0.84 && hit.margin >= 0.22;
        const isSolidPhrase =
          hit.matchedJamoLen >= 8 && hit.confidence >= 0.74 && hit.margin >= 0.09;
        if (!isDistinctiveShort && !isSolidPhrase) continue;

        const score = hit.confidence * 100 + Math.min(20, hit.matchedJamoLen) * 0.6 + hit.margin * 20;
        if (!bestHit || score > bestHit.score) {
          bestHit = { hit, score };
        }
      }

      if (!bestHit) {
        return { changed: false, relocated: false, ...this.getSnapshot() };
      }

      const uniqueHit = bestHit.hit;
      const startTok = this.tokens[uniqueHit.startWordIdx] || this.tokens[uniqueHit.wordIdx];
      this.anchorVerse = startTok.verse;
      this.anchorWordIdx = this.findFirstWordOfVerse(this.anchorVerse);
      this.confirmedWordIdx = Math.max(this.anchorWordIdx, uniqueHit.wordIdx);
      this.lockedOn = true;
      this.lastConfidence = uniqueHit.confidence;
      this.pendingCandidateIdx = -1;
      return { changed: true, relocated: true, ...this.getSnapshot() };
    }

    // Phase 2: Fast sequential forward tracking from last confirmed word (< 0.5ms per update)
    const expectedNextIdx = Math.max(this.anchorWordIdx, this.confirmedWordIdx + 1);
    const winStart = Math.max(this.anchorWordIdx, expectedNextIdx - 2);
    const winEnd = Math.min(this.tokens.length, expectedNextIdx + 16);
    const windowTokens = expectedNextIdx < this.tokens.length ? this.tokens.slice(winStart, winEnd) : [];

    let bestAlign = null;
    if (windowTokens.length > 0) {
      for (let i = 0; i < tails.length; i += 1) {
        const hyp = tails[i];
        if (hyp.length < 2) continue;
        const aligned = alignJamoTailToWindow(hyp, windowTokens, expectedNextIdx);
        if (!aligned) continue;
        if (aligned.wordIdx <= this.confirmedWordIdx) continue;

        const skipWords = aligned.wordIdx - this.confirmedWordIdx;
        let minConf = 0.62;
        let minJamo = 4;
        if (skipWords === 1 && aligned.matchedJamoLen >= 3 && aligned.matchedJamoLen < 4) {
          // Allow single-syllable next adjacent word with coda (e.g. "땅", "빛", "물") to confirm cleanly
          minConf = 0.78;
          minJamo = 3;
        } else if (skipWords >= 4 && skipWords <= 7) {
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
    }

    if (bestAlign) {
      const skipWords = bestAlign.wordIdx - this.confirmedWordIdx;
      let shouldCommit = false;

      if (isFinalUpdate) {
        shouldCommit = true;
      } else if (bestAlign.confidence >= 0.6 && skipWords <= 4) {
        // Zero-wait immediate commit on first interim tick for sequential words
        shouldCommit = true;
      } else if (bestAlign.confidence >= 0.76 && skipWords <= 12) {
        shouldCommit = true;
      } else if (
        this.pendingCandidateIdx >= 0 &&
        bestAlign.wordIdx >= this.pendingCandidateIdx &&
        bestAlign.wordIdx <= this.pendingCandidateIdx + 4
      ) {
        shouldCommit = true;
      } else {
        this.pendingCandidateIdx = bestAlign.wordIdx;
      }

      if (shouldCommit && bestAlign.wordIdx > this.confirmedWordIdx) {
        this.confirmedWordIdx = bestAlign.wordIdx;
        this.lastConfidence = bestAlign.confidence;
        this.pendingCandidateIdx = -1;
        return { changed: true, relocated: false, ...this.getSnapshot() };
      }
      return { changed: false, relocated: false, ...this.getSnapshot() };
    }

    // Phase 3: Safe intentional jump relocation!
    // If local sequential window did NOT match, and the user spoke a long, unmistakable phrase
    // (>= 15 Jamo, confidence >= 0.85, clear uniqueness margin >= 0.14 over runner-up verse)
    // from another verse (e.g. testing from the middle of a chapter), relocate cleanly there!
    const relocHyp =
      interimJamo.length >= 15
        ? interimJamo.slice(-28)
        : isFinalUpdate && combined.length >= 15
          ? combined.slice(-28)
          : null;

    if (relocHyp) {
      const uniqueHit = findUniqueVerseMatchInChapter(relocHyp, this.tokens);
      const curSnap = this.getSnapshot();
      if (
        uniqueHit &&
        uniqueHit.wordIdx >= 0 &&
        uniqueHit.verse !== curSnap.confirmedVerse &&
        uniqueHit.confidence >= 0.85 &&
        uniqueHit.matchedJamoLen >= 15 &&
        uniqueHit.margin >= 0.14
      ) {
        const startTok = this.tokens[uniqueHit.startWordIdx] || this.tokens[uniqueHit.wordIdx];
        this.anchorVerse = startTok.verse;
        this.anchorWordIdx = this.findFirstWordOfVerse(this.anchorVerse);
        this.confirmedWordIdx = Math.max(this.anchorWordIdx, uniqueHit.wordIdx);
        this.lastConfidence = uniqueHit.confidence;
        this.pendingCandidateIdx = -1;
        return { changed: true, relocated: true, ...this.getSnapshot() };
      }
    }

    return { changed: false, relocated: false, ...this.getSnapshot() };
  }

  /**
   * Lookahead matcher for seamlessly entering the NEXT chapter when the reader continues
   * reading past the end of the current chapter (or scrolls next chapter into view).
   * 1) Runs standard full-chapter multi-tail lock-on (catches any verse 1..N in next chapter).
   * 2) If `allowOpeningBias` is true (reader reached the end of the previous chapter) and
   *    full-chapter uniqueness margin was low (e.g. a psalm with repeated refrain), matches
   *    strictly against the opening 2 verses of the next chapter with a high confidence bar.
   */
  matchSequentialStart({ newFinalText = '', interimText = '' }, allowOpeningBias = true, _skipDirect = false) {
    const direct = _skipDirect
      ? { changed: false, relocated: false, ...this.getSnapshot() }
      : this.processSpeechUpdate({ newFinalText, interimText });
    if (direct.changed && direct.confirmedVerse > 0) {
      return direct;
    }

    if (!allowOpeningBias || this.lockedOn) {
      return direct;
    }

    // Route English speech to englishTracker opening verses if parallel English is loaded
    if (this.englishTracker) {
      const sample = `${newFinalText || ''} ${interimText || ''}`;
      const latinCount = (sample.match(/[a-zA-Z]/g) || []).length;
      const hangulCount = (sample.match(/[가-힣]/g) || []).length;
      if (latinCount >= 3 && latinCount > hangulCount) {
        const engHit = this.englishTracker.matchSequentialStart(
          { newFinalText: '', interimText },
          true,
          true
        );
        if (engHit.changed && engHit.confirmedVerse > 0) {
          this.activeLang = 'en';
          this.anchorVerse = engHit.anchorVerse;
          this.lockedOn = true;
          return { ...engHit, relocated: true, readingLang: 'en' };
        }
        return direct;
      }
    }

    if (this.tokens.length === 0) return direct;

    const openingTokens = this.tokens.filter((t) => t.verse <= 2).slice(0, 26);
    if (openingTokens.length === 0) return direct;

    const interimJamo = interimText ? toPhoneticJamo(interimText) : [];
    const combined = [...this.finalJamoTail, ...interimJamo];
    const tails = [];
    if (interimJamo.length >= 8) tails.push(interimJamo.slice(-14));
    if (interimJamo.length >= 14) tails.push(interimJamo.slice(-24));
    if (combined.length >= 8) tails.push(combined.slice(-14));
    if (combined.length >= 14) tails.push(combined.slice(-24));

    let best = null;
    for (let i = 0; i < tails.length; i += 1) {
      const aligned = alignJamoTailToWindow(tails[i], openingTokens, 0, 0.22);
      if (
        aligned &&
        aligned.wordIdx >= 0 &&
        aligned.matchedJamoLen >= 8 &&
        aligned.confidence >= 0.8
      ) {
        if (!best || aligned.confidence > best.confidence) {
          best = aligned;
        }
      }
    }

    if (!best) return direct;

    const startTok = this.tokens[best.startWordIdx] || this.tokens[best.wordIdx];
    this.anchorVerse = startTok.verse;
    this.anchorWordIdx = this.findFirstWordOfVerse(this.anchorVerse);
    this.confirmedWordIdx = Math.max(this.anchorWordIdx, best.wordIdx);
    this.lockedOn = true;
    this.lastConfidence = best.confidence;
    this.pendingCandidateIdx = -1;
    return { changed: true, relocated: true, ...this.getSnapshot() };
  }

  getSnapshot() {
    if (this.activeLang === 'en' && this.englishTracker) {
      return {
        ...this.englishTracker.getSnapshot(),
        readingLang: 'en',
      };
    }
    if (this.confirmedWordIdx < this.anchorWordIdx || this.confirmedWordIdx < 0) {
      return {
        anchorVerse: this.anchorVerse,
        confirmedVerse: 0,
        confirmedCharEnd: 0,
        confirmedWordIdx: this.confirmedWordIdx,
        confidence: this.lastConfidence,
        progressInVerse: 0,
        readingLang: 'ko',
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
      readingLang: 'ko',
    };
  }

  /**
   * Compensate for streaming SpeechRecognition decode latency (~350-500ms) while actively reading.
   * Advances visual highlight smoothly up to `maxLeadWords` (strictly capped to prevent runaway
   * highlighting when the user pauses) and returns the same snapshot shape.
   */
  getProjectedSnapshot(leadChars = 0, maxLeadWords = 1) {
    if (
      !this.lockedOn ||
      this.confirmedWordIdx < this.anchorWordIdx ||
      this.confirmedWordIdx < 0 ||
      leadChars <= 0 ||
      maxLeadWords <= 0
    ) {
      return this.getSnapshot();
    }

    let idx = this.confirmedWordIdx;
    let remaining = leadChars;
    let steps = 0;

    while (steps < maxLeadWords && idx + 1 < this.tokens.length) {
      const nextTok = this.tokens[idx + 1];
      const wordCost = Math.max(2, (nextTok.text || '').length * 0.55);
      if (remaining >= wordCost) {
        idx += 1;
        remaining -= wordCost;
        steps += 1;
      } else {
        break;
      }
    }

    const tok = this.tokens[Math.min(idx, this.tokens.length - 1)];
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
