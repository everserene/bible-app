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

// Precomputed O(1) 26x26 English phonetic substitution cost table (50x faster on mobile DP loops)
const EN_VOWELS = new Set(['a', 'e', 'i', 'o', 'u', 'y']);
const EN_CONSONANT_GROUPS = [
  new Set(['c', 's', 'z', 'x', 'j']),
  new Set(['c', 'k', 'q', 'g']),
  new Set(['b', 'p', 'f', 'v', 'w']),
  new Set(['d', 't']),
  new Set(['l', 'r']),
  new Set(['m', 'n']),
];
const EN_SUB_COST = new Float32Array(26 * 26);
for (let i = 0; i < 26; i += 1) {
  const a = String.fromCharCode(97 + i);
  for (let j = 0; j < 26; j += 1) {
    const b = String.fromCharCode(97 + j);
    if (i === j) {
      EN_SUB_COST[i * 26 + j] = 0;
    } else if (EN_VOWELS.has(a) && EN_VOWELS.has(b)) {
      EN_SUB_COST[i * 26 + j] = 0.3;
    } else {
      let cost = 1.0;
      for (let g = 0; g < EN_CONSONANT_GROUPS.length; g += 1) {
        if (EN_CONSONANT_GROUPS[g].has(a) && EN_CONSONANT_GROUPS[g].has(b)) {
          cost = 0.34;
          break;
        }
      }
      EN_SUB_COST[i * 26 + j] = cost;
    }
  }
}

function jamoSubCost(a, b) {
  if (a === b) return 0;
  const ca = a.charCodeAt(0);
  const cb = b.charCodeAt(0);
  if (ca >= 97 && ca <= 122 && cb >= 97 && cb <= 122) {
    return EN_SUB_COST[(ca - 97) * 26 + (cb - 97)];
  }
  for (let i = 0; i < CONSONANT_GROUPS.length; i += 1) {
    if (CONSONANT_GROUPS[i].has(a) && CONSONANT_GROUPS[i].has(b)) return 0.35;
  }
  for (let i = 0; i < VOWEL_GROUPS.length; i += 1) {
    if (VOWEL_GROUPS[i].has(a) && VOWEL_GROUPS[i].has(b)) return 0.35;
  }
  return 1.0;
}

// Hangul-to-English phonetic romanization tables for bridging Korean STT (`ko-KR`)
// when a user reads English aloud into a Korean SpeechRecognition session
// (e.g. "인 더 비기닝 갓 크리에이티드" -> "in de bigining gat krieitid").
const CHO_TO_EN = [
  'g', 'k', 'n', 'd', 't', 'r', 'm', 'b', 'p',
  's', 's', '', 'j', 'ch', 'ch', 'k', 't', 'p', 'h',
];
const JUNG_TO_EN = [
  'a', 'e', 'ya', 'ye', 'e', 'e', 'ye', 'ye', 'o', 'wa', 'we',
  'we', 'yo', 'u', 'wo', 'we', 'wi', 'yu', '', 'i', 'i',
];
const JONG_TO_EN = [
  '', 'k', 'k', 'k', 'n', 'n', 'n', 't', 'l', 'k', 'm', 'l',
  'l', 'l', 'p', 'l', 'm', 'p', 'p', 't', 't', 'ng', 't', 't',
  'k', 't', 'p', 't',
];

/**
 * Convert Korean Hangul transliteration of spoken English into approximate Latin text
 * (dropping Korean epenthetic 'ㅡ' vowel so "크리에이티드" -> "krieitid", "헤븐스" -> "hebens").
 */
export function hangulToEnglishPhonetic(text) {
  const src = String(text || '');
  let out = '';
  for (let i = 0; i < src.length; i += 1) {
    const code = src.charCodeAt(i);
    if (code >= HANGUL_BASE && code <= HANGUL_END) {
      const s = code - HANGUL_BASE;
      const choIdx = Math.floor(s / 588);
      const jungIdx = Math.floor((s % 588) / 28);
      const jongIdx = s % 28;
      out += CHO_TO_EN[choIdx] + JUNG_TO_EN[jungIdx] + JONG_TO_EN[jongIdx];
    } else if ((code >= 65 && code <= 90) || (code >= 97 && code <= 122) || (code >= 48 && code <= 57)) {
      out += src[i].toLowerCase();
    } else if (src[i] === ' ') {
      out += ' ';
    }
  }
  return out.replace(/\s+/g, ' ').trim();
}

const EN_ORDINALS = {
  '1st': 'first',
  '2nd': 'second',
  '3rd': 'third',
  '4th': 'fourth',
  '5th': 'fifth',
  '6th': 'sixth',
  '7th': 'seventh',
  '8th': 'eighth',
  '9th': 'ninth',
  '10th': 'tenth',
  '11th': 'eleventh',
  '12th': 'twelfth',
  '13th': 'thirteenth',
  '14th': 'fourteenth',
  '15th': 'fifteenth',
  '16th': 'sixteenth',
  '17th': 'seventeenth',
  '18th': 'eighteenth',
  '19th': 'nineteenth',
  '20th': 'twentieth',
  '30th': 'thirtieth',
  '40th': 'fortieth',
  '50th': 'fiftieth',
};

const EN_ONES = [
  'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine',
  'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen',
  'seventeen', 'eighteen', 'nineteen',
];
const EN_TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

function numberTokenToEnglishWords(numStr) {
  const n = Number(numStr);
  if (!Number.isFinite(n) || n < 0 || n > 9999) return numStr;
  if (n < 20) return EN_ONES[n];
  if (n < 100) {
    const t = Math.floor(n / 10);
    const r = n % 10;
    return r ? `${EN_TENS[t]} ${EN_ONES[r]}` : EN_TENS[t];
  }
  if (n < 1000) {
    const h = Math.floor(n / 100);
    const r = n % 100;
    return r ? `${EN_ONES[h]} hundred ${numberTokenToEnglishWords(String(r))}` : `${EN_ONES[h]} hundred`;
  }
  const th = Math.floor(n / 1000);
  const r = n % 1000;
  return r ? `${EN_ONES[th]} thousand ${numberTokenToEnglishWords(String(r))}` : `${EN_ONES[th]} thousand`;
}

const EN_CONTRACTIONS = [
  [/\b(?:don't|dont)\b/g, 'do not'],
  [/\b(?:didn't|didnt)\b/g, 'did not'],
  [/\b(?:doesn't|doesnt)\b/g, 'does not'],
  [/\b(?:won't|wont)\b/g, 'will not'],
  [/\b(?:can't|cant)\b/g, 'cannot'],
  [/\b(?:isn't|isnt)\b/g, 'is not'],
  [/\b(?:aren't|arent)\b/g, 'are not'],
  [/\b(?:wasn't|wasnt)\b/g, 'was not'],
  [/\b(?:weren't|werent)\b/g, 'were not'],
  [/\b(?:hasn't|hasnt)\b/g, 'has not'],
  [/\b(?:haven't|havent)\b/g, 'have not'],
  [/\b(?:hadn't|hadnt)\b/g, 'had not'],
  [/\b(?:couldn't|couldnt)\b/g, 'could not'],
  [/\b(?:wouldn't|wouldnt)\b/g, 'would not'],
  [/\b(?:shouldn't|shouldnt)\b/g, 'should not'],
  [/\b(?:let's)\b/g, 'let us'],
  [/\b(?:it's)\b/g, 'it is'],
  [/\b(?:he's)\b/g, 'he is'],
  [/\b(?:she's)\b/g, 'she is'],
  [/\b(?:that's)\b/g, 'that is'],
  [/\b(?:there's)\b/g, 'there is'],
  [/\b(?:what's)\b/g, 'what is'],
  [/\b(?:who's)\b/g, 'who is'],
  [/\b(?:i'm)\b/g, 'i am'],
  [/\b(?:i've)\b/g, 'i have'],
  [/\b(?:i'll)\b/g, 'i will'],
  [/\b(?:you're)\b/g, 'you are'],
  [/\b(?:you've)\b/g, 'you have'],
  [/\b(?:you'll)\b/g, 'you will'],
  [/\b(?:we're)\b/g, 'we are'],
  [/\b(?:we've)\b/g, 'we have'],
  [/\b(?:we'll)\b/g, 'we will'],
  [/\b(?:they're)\b/g, 'they are'],
  [/\b(?:they've)\b/g, 'they have'],
  [/\b(?:they'll)\b/g, 'they will'],
];

/**
 * Normalize English text phonetically so Google/Android en-US STT quirks
 * (e.g. "1st" vs "first", "40" vs "forty", "don't" vs "do not", "ph" vs "f",
 * double letters, archaic spellings) align cleanly with Bible text.
 */
function normalizeEnglishPhonetic(raw) {
  let s = String(raw || '')
    .toLowerCase()
    .replace(/[\u2018\u2019\u2032`]/g, "'");

  // Expand ordinals & digits when Latin text is present
  s = s.replace(/\b(\d+(?:st|nd|rd|th))\b/g, (m) => EN_ORDINALS[m] || m);
  s = s.replace(/\b(\d{1,4})\b/g, (m) => numberTokenToEnglishWords(m));

  // Expand contractions
  for (let i = 0; i < EN_CONTRACTIONS.length; i += 1) {
    s = s.replace(EN_CONTRACTIONS[i][0], EN_CONTRACTIONS[i][1]);
  }

  // Strip possessive apostrophe-s variation smoothly & simplify common English digraphs
  s = s
    .replace(/'/g, '')
    .replace(/tion\b/g, 'shun')
    .replace(/sion\b/g, 'shun')
    .replace(/th/g, 'd')
    .replace(/ph/g, 'f')
    .replace(/ck/g, 'k')
    .replace(/qu/g, 'kw')
    .replace(/\bkn/g, 'n')
    .replace(/\bwr/g, 'r')
    .replace(/\bwh/g, 'w')
    .replace(/ght/g, 't')
    .replace(/([a-z])\1+/g, '$1');

  return s;
}

/**
 * Detect whether a list of verses is predominantly English/Latin text.
 */
export function isEnglishVerseList(verses) {
  if (!Array.isArray(verses) || verses.length === 0) return false;
  const sample = verses.slice(0, 6).join(' ');
  const latin = (sample.match(/[a-zA-Z]/g) || []).length;
  const hangul = (sample.match(/[가-힣]/g) || []).length;
  return latin >= 12 && latin > hangul * 2;
}

/**
 * Convert Korean / English alphanumeric text into a space-free phonetic symbol sequence.
 * - Korean Hangul: phonetic Jamo with vowel folding, coda simplification, and liaison (연음).
 * - English Latin: number/ordinal/contraction normalization + phonetic digraph/double-letter folding.
 */
export function toPhoneticJamo(text) {
  const raw = String(text || '');
  const hasLatin = /[a-zA-Z]/.test(raw);
  const src = hasLatin ? normalizeEnglishPhonetic(raw) : raw.toLowerCase();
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
    // Whitespace & punctuation are intentionally ignored (do not break liaison across boundaries)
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
    this.isEnglish = isEnglishVerseList(this.verses);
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
    this.englishVersesFingerprint = '';
    this.activeLang = 'ko';
    this.preferredLang = this.isEnglish ? 'en' : 'ko';
  }

  /**
   * Tell the tracker whether the user explicitly chose English or Korean follow-reading
   * so short English words (e.g. "in", "to", "he") never flip activeLang back to Korean.
   */
  setPreferredLang(lang) {
    this.preferredLang = lang === 'en' ? 'en' : 'ko';
    if (this.preferredLang === 'en' && this.englishTracker) {
      this.activeLang = 'en';
    } else if (this.preferredLang === 'ko' && !this.isEnglish) {
      this.activeLang = 'ko';
    }
  }

  /**
   * Returns true if the currently tracked text stream is English (either parallel English
   * overlay OR a primary English Bible translation).
   */
  isActiveEnglishText() {
    return Boolean(this.isEnglish || (this.activeLang === 'en' && this.englishTracker));
  }

  /**
   * Attach or clear parallel English verses (1-indexed array matching chapter verses)
   * so the user can read aloud in English while parallel view is enabled.
   * Skips rebuilding if the exact same English verse texts are already attached.
   */
  setEnglishVerses(englishVerses) {
    if (Array.isArray(englishVerses) && englishVerses.some((v) => Boolean(v && String(v).trim()))) {
      const fp = `${englishVerses.length}:${englishVerses[0] || ''}|${englishVerses[englishVerses.length - 1] || ''}`;
      if (this.englishTracker && this.englishVersesFingerprint === fp) {
        return;
      }
      this.englishVersesFingerprint = fp;
      this.englishTracker = new ChapterReadingTracker(englishVerses, this.anchorVerse);
      if (this.lockedOn) {
        this.englishTracker.setAnchorVerse(this.anchorVerse);
      }
      if (this.preferredLang === 'en') {
        this.activeLang = 'en';
      }
    } else {
      this.englishTracker = null;
      this.englishVersesFingerprint = '';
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
        isEnglishText: true,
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
        isEnglishText: this.isEnglish,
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
      isEnglishText: this.isEnglish,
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
      if (this.preferredLang === 'en') {
        this.activeLang = 'en';
      }
    }
    return this.getSnapshot();
  }

  /**
   * Call when the underlying SpeechRecognition engine restarts after a pause/timeout.
   * Preserves `confirmedWordIdx` and `anchorVerse` without losing reading progress!
   */
  onRecognitionRestart() {
    this.pendingCandidateIdx = -1;
    this.finalJamoTail = this.finalJamoTail.slice(this.isEnglish ? -18 : -6);
    if (this.englishTracker) {
      this.englishTracker.onRecognitionRestart();
    }
  }

  /**
   * Bridge Korean STT (`ko-KR`) Hangul transliterations of spoken English
   * (e.g. "인 더 비기닝 갓 크리에이티드") onto `englishTracker` whenever the Korean
   * Bible text itself failed to match!
   */
  tryHangulToEnglishBridge(newFinalText, interimText) {
    if (!this.englishTracker) return null;
    const bridgedFinal = newFinalText ? hangulToEnglishPhonetic(newFinalText) : '';
    const bridgedInterim = interimText ? hangulToEnglishPhonetic(interimText) : '';
    if ((bridgedFinal.length + bridgedInterim.length) < 10) return null;
    const prevLang = this.activeLang;
    const minBridgeConf = prevLang === 'en' && this.englishTracker.lockedOn ? 0.56 : 0.65;
    const engRes = this.englishTracker.processSpeechUpdate({
      newFinalText: bridgedFinal,
      interimText: bridgedInterim,
    });
    if (engRes.changed && engRes.confirmedVerse > 0 && engRes.confidence >= minBridgeConf) {
      this.activeLang = 'en';
      this.anchorVerse = engRes.anchorVerse;
      return {
        ...engRes,
        relocated: Boolean(engRes.relocated || prevLang !== 'en'),
        readingLang: 'en',
        isEnglishText: true,
        bridgedFromHangul: true,
      };
    }
    return null;
  }

  /**
   * Feed newly finalized and/or current interim transcript text from SpeechRecognition.
   * Automatically routes Latin/English transcripts to `englishTracker` when parallel English is loaded,
   * and bridges Hangul transliterations of spoken English if Korean STT was active.
   * Returns `{ changed: boolean, relocated: boolean, readingLang: 'ko' | 'en', isEnglishText: boolean, ...snapshot }`.
   */
  processSpeechUpdate({ newFinalText = '', interimText = '', alternatives = [] }) {
    if (this.englishTracker) {
      const sample = `${newFinalText || ''} ${interimText || ''}`;
      const latinCount = (sample.match(/[a-zA-Z]/g) || []).length;
      const hangulCount = (sample.match(/[가-힣]/g) || []).length;
      const shouldRouteEnglish =
        (latinCount >= 1 && hangulCount === 0) ||
        (latinCount >= 3 && latinCount > hangulCount) ||
        (this.preferredLang === 'en' && hangulCount < 2);

      if (shouldRouteEnglish) {
        const prevLang = this.activeLang;
        const engRes = this.englishTracker.processSpeechUpdate({
          newFinalText,
          interimText,
          alternatives,
        });
        if (engRes.changed && engRes.confirmedVerse > 0) {
          this.activeLang = 'en';
          this.anchorVerse = engRes.anchorVerse;
          return {
            ...engRes,
            relocated: Boolean(engRes.relocated || prevLang !== 'en'),
            readingLang: 'en',
            isEnglishText: true,
          };
        }
        // Keep activeLang intact while awaiting more English syllables
        return { changed: false, relocated: false, ...this.getSnapshot() };
      }

      // If already tracking English or user explicitly chose EN mode, try Hangul->English bridge first!
      if ((this.preferredLang === 'en' || this.activeLang === 'en') && hangulCount >= 5) {
        const bridged = this.tryHangulToEnglishBridge(newFinalText, interimText);
        if (bridged) return bridged;
      }
    }

    if (this.tokens.length === 0) {
      return { changed: false, relocated: false, ...this.getSnapshot() };
    }

    const isEn = this.isEnglish;
    let effFinal = newFinalText;
    let effInterim = interimText;
    const sample = `${effFinal || ''} ${effInterim || ''}`;
    const latinCount = (sample.match(/[a-zA-Z]/g) || []).length;
    const hangulCount = (sample.match(/[가-힣]/g) || []).length;

    // If this tracker is itself English (primary English Bible or englishTracker) and received
    // Korean Hangul transliteration from a ko-KR recognizer, convert Hangul -> English phonetics!
    if (isEn && hangulCount >= 4 && latinCount < hangulCount) {
      effFinal = effFinal ? hangulToEnglishPhonetic(effFinal) : '';
      effInterim = effInterim ? hangulToEnglishPhonetic(effInterim) : '';
    }

    const tailCap = isEn ? 96 : 32;
    const isFinalUpdate = Boolean(effFinal && effFinal.trim());
    if (isFinalUpdate) {
      const finalJamo = toPhoneticJamo(effFinal);
      if (finalJamo.length > 0) {
        this.finalJamoTail = [...this.finalJamoTail, ...finalJamo].slice(-tailCap);
      }
    }

    const interimJamo = effInterim ? toPhoneticJamo(effInterim) : [];
    const combined = [...this.finalJamoTail, ...interimJamo];
    const minNeeded = this.lockedOn ? 2 : isEn ? 8 : 5;
    if (combined.length < minNeeded && interimJamo.length < minNeeded) {
      return { changed: false, relocated: false, ...this.getSnapshot() };
    }

    // Build multi-length hypothesis tails (longer spans for English since 1 English word = 4~8 phonetic chars)
    const tails = [];
    const pushTail = (arr, maxLen) => {
      if (arr.length < 2) return;
      const slice = arr.length > maxLen ? arr.slice(-maxLen) : arr;
      const key = slice.join('');
      if (!tails.some((t) => t.key === key)) {
        tails.push({ hyp: slice, key });
      }
    };

    if (isEn) {
      pushTail(interimJamo, 26);
      pushTail(interimJamo, 52);
      pushTail(combined, 28);
      pushTail(combined, 64);
      if (Array.isArray(alternatives) && alternatives.length > 0) {
        const altJamo = toPhoneticJamo(alternatives[0]);
        if (altJamo.length >= 4) pushTail(altJamo, 48);
      }
    } else {
      pushTail(interimJamo, 26);
      pushTail(combined, 18);
      if (combined.length >= 20) pushTail(combined, 32);
    }

    // Phase 1: Zero-bias full-chapter initial lock-on (before first confirmed word)
    if (!this.lockedOn) {
      const lockCandidates = [];
      const minLockLen = isEn ? 10 : 6;
      const pushCand = (arr, maxLen) => {
        if (arr.length < minLockLen) return;
        const slice = arr.length > maxLen ? arr.slice(-maxLen) : arr;
        const key = slice.join('');
        if (!lockCandidates.some((c) => c.key === key)) {
          lockCandidates.push({ hyp: slice, key });
        }
      };

      if (isEn) {
        // Keep <= 4 distinct slices for <5ms mobile performance even on 60-verse chapters!
        pushCand(interimJamo, 22);
        pushCand(interimJamo, 44);
        pushCand(combined, 28);
        pushCand(combined, 60);
      } else {
        pushCand(interimJamo, 12);
        pushCand(interimJamo, 18);
        pushCand(interimJamo, 28);
        pushCand(combined, 12);
        pushCand(combined, 18);
        pushCand(combined, 28);
      }

      if (lockCandidates.length === 0) {
        if (!isEn && this.englishTracker && hangulCount >= 5) {
          const bridged = this.tryHangulToEnglishBridge(newFinalText, interimText);
          if (bridged) return bridged;
        }
        return { changed: false, relocated: false, ...this.getSnapshot() };
      }

      let bestHit = null;
      for (let i = 0; i < lockCandidates.length; i += 1) {
        const hit = findUniqueVerseMatchInChapter(lockCandidates[i].hyp, this.tokens);
        if (!hit || hit.wordIdx < 0) continue;
        const isDistinctiveShort = isEn
          ? hit.matchedJamoLen >= 10 && hit.confidence >= 0.78 && hit.margin >= 0.14
          : hit.matchedJamoLen >= 6 && hit.confidence >= 0.84 && hit.margin >= 0.22;
        const isSolidPhrase = isEn
          ? hit.matchedJamoLen >= 14 && hit.confidence >= 0.66 && hit.margin >= 0.06
          : hit.matchedJamoLen >= 8 && hit.confidence >= 0.74 && hit.margin >= 0.09;
        if (!isDistinctiveShort && !isSolidPhrase) continue;

        const score =
          hit.confidence * 100 +
          Math.min(isEn ? 40 : 20, hit.matchedJamoLen) * (isEn ? 0.45 : 0.6) +
          hit.margin * 20;
        if (!bestHit || score > bestHit.score) {
          bestHit = { hit, score };
        }
      }

      if (!bestHit) {
        if (!isEn && this.englishTracker && hangulCount >= 5) {
          const bridged = this.tryHangulToEnglishBridge(newFinalText, interimText);
          if (bridged) return bridged;
        }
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
      if (!isEn) this.activeLang = 'ko';
      return { changed: true, relocated: true, ...this.getSnapshot() };
    }

    // Phase 2: Fast sequential forward tracking from last confirmed word
    const expectedNextIdx = Math.max(this.anchorWordIdx, this.confirmedWordIdx + 1);
    const winBack = isEn ? 3 : 2;
    const winAhead = isEn ? 38 : 16;
    const skipPenalty = isEn ? 0.14 : 0.28;
    const winStart = Math.max(this.anchorWordIdx, expectedNextIdx - winBack);
    const winEnd = Math.min(this.tokens.length, expectedNextIdx + winAhead);
    const windowTokens = expectedNextIdx < this.tokens.length ? this.tokens.slice(winStart, winEnd) : [];

    let bestAlign = null;
    if (windowTokens.length > 0) {
      for (let i = 0; i < tails.length; i += 1) {
        const hyp = tails[i].hyp;
        if (hyp.length < 2) continue;
        const aligned = alignJamoTailToWindow(hyp, windowTokens, expectedNextIdx, skipPenalty);
        if (!aligned) continue;
        if (aligned.wordIdx <= this.confirmedWordIdx) continue;

        const skipWords = aligned.wordIdx - this.confirmedWordIdx;
        let minConf = isEn ? 0.54 : 0.62;
        let minJamo = 4;

        if (isEn) {
          if (skipWords === 1 && aligned.matchedJamoLen >= 3 && aligned.matchedJamoLen < 4) {
            minConf = 0.72;
            minJamo = 3;
          } else if (skipWords >= 5 && skipWords <= 10) {
            minConf = 0.6;
            minJamo = 8;
          } else if (skipWords >= 11 && skipWords <= 22) {
            minConf = 0.66;
            minJamo = 12;
          } else if (skipWords >= 23 && skipWords <= 36) {
            minConf = 0.72;
            minJamo = 16;
          } else if (skipWords > 36) {
            continue;
          }
        } else if (skipWords === 1 && aligned.matchedJamoLen >= 3 && aligned.matchedJamoLen < 4) {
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
      } else if (isEn) {
        if (bestAlign.confidence >= 0.56 && skipWords <= 8) {
          shouldCommit = true;
        } else if (bestAlign.confidence >= 0.66 && skipWords <= 24) {
          shouldCommit = true;
        } else if (
          this.pendingCandidateIdx >= 0 &&
          bestAlign.wordIdx >= this.pendingCandidateIdx &&
          bestAlign.wordIdx <= this.pendingCandidateIdx + 8
        ) {
          shouldCommit = true;
        } else {
          this.pendingCandidateIdx = bestAlign.wordIdx;
        }
      } else if (bestAlign.confidence >= 0.6 && skipWords <= 4) {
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
        if (!isEn) this.activeLang = 'ko';
        return { changed: true, relocated: false, ...this.getSnapshot() };
      }
      return { changed: false, relocated: false, ...this.getSnapshot() };
    }

    // Phase 3: Safe intentional jump / recovery relocation!
    const relocCandidates = [];
    if (isEn) {
      if (interimJamo.length >= 18) {
        relocCandidates.push(interimJamo.slice(-40));
      }
      if (combined.length >= 20) {
        relocCandidates.push(combined.slice(-52));
      }
    } else {
      const relocHyp =
        interimJamo.length >= 15
          ? interimJamo.slice(-28)
          : isFinalUpdate && combined.length >= 15
            ? combined.slice(-28)
            : null;
      if (relocHyp) relocCandidates.push(relocHyp);
    }

    const curSnap = this.getSnapshot();
    const relocMinConf = isEn ? 0.72 : 0.85;
    const relocMinLen = isEn ? 18 : 15;
    const relocMinMargin = isEn ? 0.08 : 0.14;

    for (let r = 0; r < relocCandidates.length; r += 1) {
      const uniqueHit = findUniqueVerseMatchInChapter(relocCandidates[r], this.tokens);
      if (
        uniqueHit &&
        uniqueHit.wordIdx >= 0 &&
        uniqueHit.verse !== curSnap.confirmedVerse &&
        uniqueHit.confidence >= relocMinConf &&
        uniqueHit.matchedJamoLen >= relocMinLen &&
        uniqueHit.margin >= relocMinMargin
      ) {
        const startTok = this.tokens[uniqueHit.startWordIdx] || this.tokens[uniqueHit.wordIdx];
        this.anchorVerse = startTok.verse;
        this.anchorWordIdx = this.findFirstWordOfVerse(this.anchorVerse);
        this.confirmedWordIdx = Math.max(this.anchorWordIdx, uniqueHit.wordIdx);
        this.lastConfidence = uniqueHit.confidence;
        this.pendingCandidateIdx = -1;
        if (!isEn) this.activeLang = 'ko';
        return { changed: true, relocated: true, ...this.getSnapshot() };
      }
    }

    // Final safety fallback: if Korean didn't match at all and parallel English is loaded,
    // check if Korean STT produced a Hangul transliteration of spoken English!
    if (!isEn && this.englishTracker && hangulCount >= 6) {
      const bridged = this.tryHangulToEnglishBridge(newFinalText, interimText);
      if (bridged) return bridged;
    }

    return { changed: false, relocated: false, ...this.getSnapshot() };
  }

  /**
   * Lookahead matcher for seamlessly entering the NEXT chapter when the reader continues
   * reading past the end of the current chapter (or scrolls next chapter into view).
   */
  matchSequentialStart(
    { newFinalText = '', interimText = '', alternatives = [] },
    allowOpeningBias = true,
    _skipDirect = false
  ) {
    const direct = _skipDirect
      ? { changed: false, relocated: false, ...this.getSnapshot() }
      : this.processSpeechUpdate({ newFinalText, interimText, alternatives });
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
      if (
        (latinCount >= 1 && hangulCount === 0) ||
        (latinCount >= 3 && latinCount > hangulCount) ||
        (this.preferredLang === 'en' && hangulCount < 2)
      ) {
        const engHit = this.englishTracker.matchSequentialStart(
          { newFinalText, interimText, alternatives },
          true,
          true
        );
        if (engHit.changed && engHit.confirmedVerse > 0) {
          this.activeLang = 'en';
          this.anchorVerse = engHit.anchorVerse;
          this.lockedOn = true;
          return { ...engHit, relocated: true, readingLang: 'en', isEnglishText: true };
        }
        return direct;
      }
    }

    if (this.tokens.length === 0) return direct;

    const isEn = this.isEnglish;
    const openingTokens = this.tokens.filter((t) => t.verse <= 2).slice(0, isEn ? 56 : 26);
    if (openingTokens.length === 0) return direct;

    const finalJamo = newFinalText ? toPhoneticJamo(newFinalText) : [];
    const interimJamo = interimText ? toPhoneticJamo(interimText) : [];
    const combined = [...this.finalJamoTail, ...finalJamo, ...interimJamo];
    const tails = [];
    if (isEn) {
      if (interimJamo.length >= 12) tails.push(interimJamo.slice(-24));
      if (interimJamo.length >= 22) tails.push(interimJamo.slice(-44));
      if (combined.length >= 12) tails.push(combined.slice(-24));
      if (combined.length >= 22) tails.push(combined.slice(-44));
    } else {
      if (interimJamo.length >= 8) tails.push(interimJamo.slice(-14));
      if (interimJamo.length >= 14) tails.push(interimJamo.slice(-24));
      if (combined.length >= 8) tails.push(combined.slice(-14));
      if (combined.length >= 14) tails.push(combined.slice(-24));
    }

    const minMatchLen = isEn ? 12 : 8;
    const minMatchConf = isEn ? 0.72 : 0.8;
    const openSkipPen = isEn ? 0.14 : 0.22;

    let best = null;
    for (let i = 0; i < tails.length; i += 1) {
      const aligned = alignJamoTailToWindow(tails[i], openingTokens, 0, openSkipPen);
      if (
        aligned &&
        aligned.wordIdx >= 0 &&
        aligned.matchedJamoLen >= minMatchLen &&
        aligned.confidence >= minMatchConf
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
        isEnglishText: true,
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
        isEnglishText: this.isEnglish,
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
      isEnglishText: this.isEnglish,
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
