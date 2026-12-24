/* Praise song & hymn recognizer:
   1) Instant fuzzy + phonetic Jamo + Korean spoken-number match against user's uploaded local sheets (IndexedDB)
   2) Instant fuzzy + phonetic Jamo + Korean spoken-number match against built-in public-domain classic hymns
   3) Optional Gemini AI song identification (identifies CCM / hymn title, artist, key, tempo, related verse) */

import { PUBLIC_HYMNS } from '../data/publicHymns.js';
import { BOOKS_META, findBookIdByName } from '../data/booksMeta.js';
import { toPhoneticJamo } from './readingTracker.js';

const SINO_DIGIT = {
  공: 0,
  영: 0,
  일: 1,
  이: 2,
  삼: 3,
  사: 4,
  오: 5,
  육: 6,
  륙: 6,
  칠: 7,
  팔: 8,
  구: 9,
};

/**
 * Convert Korean spoken hymn numbers (e.g. "삼백오장", "오백팔십오 장", "팔장", "백십오장")
 * into Arabic digits ("305장", "585장", "8장", "115장") while preserving all other text.
 */
export function convertKoreanHymnNumbers(str) {
  const src = String(str || '');
  return src.replace(
    /([일이삼사오육륙칠팔구]?백)?\s*([일이삼사오육륙칠팔구]?십)?\s*([일이삼사오육륙칠팔구])?\s*장/g,
    (full, hPart, tPart, oPart) => {
      if (!hPart && !tPart && !oPart) return full;
      let val = 0;
      if (hPart) {
        const d = hPart.length > 1 ? SINO_DIGIT[hPart[0]] || 1 : 1;
        val += d * 100;
      }
      if (tPart) {
        const d = tPart.length > 1 ? SINO_DIGIT[tPart[0]] || 1 : 1;
        val += d * 10;
      }
      if (oPart) {
        val += SINO_DIGIT[oPart] || 0;
      }
      return val > 0 ? `${val}장` : full;
    }
  );
}

function normalizeText(str) {
  return convertKoreanHymnNumbers(str)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '');
}

function jamoBigramSimilarity(aStr, bStr) {
  if (!aStr || !bStr || aStr.length < 3 || bStr.length < 3) return 0;
  const setA = new Set();
  for (let i = 0; i < aStr.length - 1; i += 1) setA.add(aStr.slice(i, i + 2));
  const setB = new Set();
  for (let i = 0; i < bStr.length - 1; i += 1) setB.add(bStr.slice(i, i + 2));
  let hits = 0;
  for (const bg of setA) {
    if (setB.has(bg)) hits += 1;
  }
  const minSize = Math.min(setA.size, setB.size);
  if (minSize === 0) return 0;
  // Containment-weighted overlap so a longer sung lyric still strongly matches a shorter title/keyword
  const containment = hits / minSize;
  const dice = (2 * hits) / (setA.size + setB.size);
  return containment * 0.65 + dice * 0.35;
}

/**
 * Score how well a spoken/sung transcript matches a song's title, hymn number, or keywords.
 * Combines exact/substring match, spoken hymn number extraction, and Korean phonetic Jamo fuzzy overlap.
 */
function scoreMatch(rawQuery, queryNorm, queryJamo, candidates) {
  if (!queryNorm || queryNorm.length < 2) return 0;

  // Extract explicit hymn numbers like "305장" or standalone "찬송가 305"
  const numMatches = convertKoreanHymnNumbers(rawQuery).match(/(\d{1,3})\s*장|찬송가?\s*(\d{1,3})/g) || [];
  const spokenNums = new Set(
    numMatches.map((m) => (m.match(/\d{1,3}/) || [''])[0]).filter(Boolean)
  );

  let best = 0;
  for (const raw of candidates) {
    const cand = normalizeText(raw);
    if (!cand) continue;

    // 1. Exact hymn number match (e.g. "305장" / "찬송가 삼백오장")
    const candNum = (String(raw || '').match(/\b(\d{1,3})장?\b/) || [])[1];
    if (candNum && spokenNums.has(candNum)) {
      return 98;
    }

    // 2. Exact & substring normalized match
    if (queryNorm === cand) return 100;
    if (queryNorm.includes(cand) && cand.length >= 2) {
      best = Math.max(best, 74 + Math.min(24, cand.length * 3));
      continue;
    }
    if (cand.includes(queryNorm) && queryNorm.length >= 2) {
      best = Math.max(best, 66 + Math.min(24, queryNorm.length * 3));
      continue;
    }

    // 3. Phonetic Jamo match (handles Korean STT singing typos, liaison, vowel confusion, spacing)
    if (queryJamo.length >= 4) {
      const candJamo = toPhoneticJamo(convertKoreanHymnNumbers(raw)).join('');
      if (candJamo.length >= 4) {
        if (queryJamo.includes(candJamo) || candJamo.includes(queryJamo)) {
          best = Math.max(best, 84);
          continue;
        }
        const sim = jamoBigramSimilarity(queryJamo, candJamo);
        if (sim >= 0.62) {
          best = Math.max(best, Math.round(52 + sim * 40));
        }
      }
    }
  }
  return best;
}

/**
 * Synchronously match spoken/sung lyrics, title, or hymn number against user's own sheets first,
 * then built-in public-domain hymns.
 */
export function matchPraiseLocally(transcript, customSheets = []) {
  const converted = convertKoreanHymnNumbers(transcript);
  const queryNorm = normalizeText(converted);
  if (!queryNorm) return null;
  const queryJamo = toPhoneticJamo(converted).join('');

  // 1. Check user's uploaded custom sheet music library first
  let bestCustom = null;
  let bestCustomScore = 0;
  for (const sheet of customSheets) {
    const kws = [
      sheet.title,
      sheet.hymnRef,
      ...(String(sheet.keywords || '')
        .split(/[,/\n]+/)
        .map((s) => s.trim())
        .filter(Boolean)),
    ];
    const s = scoreMatch(converted, queryNorm, queryJamo, kws);
    if (s > bestCustomScore) {
      bestCustomScore = s;
      bestCustom = sheet;
    }
  }
  if (bestCustom && bestCustomScore >= 64) {
    return { type: 'custom', item: bestCustom, score: bestCustomScore };
  }

  // 2. Check built-in public-domain classic hymns
  let bestPublic = null;
  let bestPublicScore = 0;
  for (const hymn of PUBLIC_HYMNS) {
    const kws = [hymn.titleKo, hymn.titleEn, hymn.hymnRef, ...(hymn.keywords || [])];
    const s = scoreMatch(converted, queryNorm, queryJamo, kws);
    if (s > bestPublicScore) {
      bestPublicScore = s;
      bestPublic = hymn;
    }
  }
  if (bestPublic && bestPublicScore >= 64) {
    return { type: 'public', item: bestPublic, score: bestPublicScore };
  }

  return null;
}

const GEMINI_AUDIO_FALLBACK_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.6-flash',
  'gemini-3.8-flash',
];

const GEMINI_TEXT_FALLBACK_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.6-flash',
  'gemini-3.8-flash',
];

const AUDD_TOKEN_STORAGE_KEY = 'bible_praise_audd_token_v1';

export function loadAudDToken() {
  try {
    return String(window.localStorage.getItem(AUDD_TOKEN_STORAGE_KEY) || '').trim();
  } catch {
    return '';
  }
}

export function saveAudDToken(token) {
  try {
    const clean = String(token || '').trim();
    if (clean) window.localStorage.setItem(AUDD_TOKEN_STORAGE_KEY, clean);
    else window.localStorage.removeItem(AUDD_TOKEN_STORAGE_KEY);
  } catch {
    // Ignore storage quota errors
  }
}

function buildModelCandidates(preferred, mode = 'text') {
  const list = [];
  const add = (m) => {
    const clean = String(m || '').trim();
    // Skip retired/deprecated models
    if (
      !clean ||
      clean === 'gemini-3.5-flash' ||
      clean === 'gemini-3.5-pro' ||
      clean === 'gemini-2.5-flash' ||
      clean === 'gemini-2.0-flash'
    ) {
      return;
    }
    if (!list.includes(clean)) list.push(clean);
  };
  if (mode === 'audio') {
    // Always try ultra-fast native-audio gemini-3.5-flash-lite (MINIMAL thinking) FIRST to avoid 3.8-flash free-tier 503/thinking timeouts!
    add('gemini-3.5-flash-lite');
    add(preferred);
    for (const m of GEMINI_AUDIO_FALLBACK_MODELS) add(m);
  } else {
    add(preferred);
    for (const m of GEMINI_TEXT_FALLBACK_MODELS) add(m);
  }
  return list;
}

function withFastThinkingConfig(payloadObj, modelName) {
  const m = String(modelName || '').toLowerCase();
  const baseGen = payloadObj?.generationConfig || {};
  // Gemini 3.5 Flash-Lite / 3.6 Flash support MINIMAL; 3.8/3.7 Flash support LOW (minimum)
  let thinkingLevel = null;
  if (m.includes('3.5-flash-lite') || m.includes('3.6-flash') || m.includes('3.1-flash-lite')) {
    thinkingLevel = 'MINIMAL';
  } else if (m.includes('3.8-flash') || m.includes('3.7-flash')) {
    thinkingLevel = 'LOW';
  }
  if (!thinkingLevel) return payloadObj;
  return {
    ...payloadObj,
    generationConfig: {
      ...baseGen,
      thinkingConfig: { thinkingLevel },
    },
  };
}

async function fetchWithTimeout(url, options, timeoutMs = 15000, externalSignal = null) {
  const ctrl = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    ctrl.abort();
  }, timeoutMs);

  const onExternalAbort = () => ctrl.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      clearTimeout(timer);
      throw new Error('분석을 취소했습니다.');
    }
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {
    return await fetch(url, { ...options, signal: ctrl.signal });
  } catch (err) {
    if (timedOut) {
      const timeoutErr = new Error(
        `응답 시간 초과 (${Math.round(timeoutMs / 1000)}초). 네트워크 상태를 확인하고 다시 시도해 주세요.`
      );
      timeoutErr.isTimeout = true;
      throw timeoutErr;
    }
    if (externalSignal?.aborted || err?.name === 'AbortError') {
      throw new Error('분석을 취소했습니다.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

async function callGeminiWithFallback(
  cleanKey,
  preferredModel,
  payloadObj,
  { mode = 'text', timeoutMs = 14000, signal = null, onModelAttempt = null } = {}
) {
  const models = buildModelCandidates(preferredModel, mode);
  let lastRes = null;
  let lastErrMsg = '';
  let lastThrownErr = null;

  for (const m of models) {
    if (signal?.aborted) {
      throw new Error('분석을 취소했습니다.');
    }
    onModelAttempt?.(m);
    const body = JSON.stringify(withFastThinkingConfig(payloadObj, m));
    let res;
    try {
      res = await fetchWithTimeout(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent?key=${encodeURIComponent(cleanKey)}`,
        { method: 'POST', headers: { 'Content-Type': 'application/json' }, body },
        timeoutMs,
        signal
      );
    } catch (err) {
      if (signal?.aborted) throw err;
      // On timeout or transient network error, seamlessly fall back to the next Gemini model!
      lastThrownErr = err;
      lastErrMsg = err?.message || '';
      continue;
    }

    if (res.ok) return { res, usedModel: m };
    lastRes = res;
    lastThrownErr = null;
    const errJson = await res.json().catch(() => null);
    lastErrMsg = errJson?.error?.message || '';
    const isKeyErr = res.status === 400 && /API key/i.test(lastErrMsg);
    if (res.status === 401 || res.status === 403 || isKeyErr) {
      break;
    }
    // Retry next model on 404, 400 (unsupported param), 429 (per-model quota), 500/502/503/504 (overloaded)
  }

  if (lastThrownErr && !lastRes) {
    throw lastThrownErr;
  }

  const status = lastRes?.status || 0;
  if (status === 400 && /API key/i.test(lastErrMsg)) {
    throw new Error('Gemini API 키가 올바르지 않습니다. AI 설정에서 키를 다시 확인해 주세요.');
  }
  if (status === 403) {
    throw new Error('Gemini API 키 권한이 거부되었습니다. 키 설정 상태를 확인해 주세요.');
  }
  if (status === 429) {
    throw new Error('Gemini API 무료 요청 한도에 잠시 도달했습니다. 잠시 후 다시 시도해 주세요.');
  }
  if (status === 503) {
    throw new Error('Gemini 서버가 일시적으로 혼잡합니다(HTTP 503). 몇 초 뒤 다시 시도해 주세요.');
  }
  throw new Error(
    `Gemini 찬양곡 인식 실패 (HTTP ${status})${lastErrMsg ? `: ${lastErrMsg}` : ''}`
  );
}

function extractAnswerTextFromGemini(data) {
  const cand = data?.candidates?.[0];
  const parts = Array.isArray(cand?.content?.parts) ? cand.content.parts : [];
  // Skip thinking parts (`part.thought === true`) so reasoning text never corrupts JSON parsing
  const nonThought = parts
    .filter((p) => !p.thought && typeof p.text === 'string')
    .map((p) => p.text)
    .join('')
    .trim();
  const text =
    nonThought ||
    parts
      .map((p) => (typeof p.text === 'string' ? p.text : ''))
      .join('')
      .trim();
  return {
    text,
    finishReason: cand?.finishReason || '',
  };
}

function tryParseJsonLoose(rawText) {
  const cleaned = String(rawText || '')
    .replace(/```json\s*/gi, '')
    .replace(/```/g, '')
    .trim();
  if (!cleaned) return null;

  try {
    return JSON.parse(cleaned);
  } catch {
    // Try extracting the outermost JSON object
  }

  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start !== -1 && end > start) {
    try {
      return JSON.parse(cleaned.slice(start, end + 1));
    } catch {
      // Fall through to regex field salvage
    }
  }

  // Salvage key fields even if output was partially truncated
  const grab = (field) => {
    const m = cleaned.match(new RegExp(`"${field}"\\s*:\\s*"([^"\\\\]*(?:\\\\.[^"\\\\]*)*)"`));
    return m ? m[1].replace(/\\n/g, ' ').replace(/\\"/g, '"').trim() : '';
  };
  const title = grab('title');
  const heardLyrics = grab('heardLyrics');
  const audioDescription = grab('audioDescription');
  if (title || heardLyrics || audioDescription) {
    return {
      title,
      artist: grab('artist'),
      hymnRef: grab('hymnRef'),
      key: grab('key'),
      heardLyrics,
      audioDescription,
      summary: grab('summary'),
    };
  }
  return null;
}

function parsePraiseGeminiResponse(data, usedModel = '') {
  const { text, finishReason } = extractAnswerTextFromGemini(data);
  const obj = tryParseJsonLoose(text);
  if (!obj) {
    return {
      title: '',
      artist: '',
      hymnRef: '',
      key: '',
      bpm: null,
      heardLyrics: '',
      audioDescription: '',
      isInstrumental: false,
      confidence: 'low',
      candidates: [],
      summary: '',
      relatedVerse: null,
      usedModel,
      finishReason,
      rawSnippet: text.slice(0, 140),
    };
  }

  const bookId = findBookIdByName(obj.relatedBook);
  let relatedVerse = null;
  if (bookId !== -1) {
    const meta = BOOKS_META[bookId];
    relatedVerse = {
      bookId,
      chapter: Math.max(1, Math.min(meta.chapters, parseInt(obj.relatedChapter, 10) || 1)),
      verse: Math.max(1, parseInt(obj.relatedVerse, 10) || 1),
    };
  }

  const candidates = Array.isArray(obj.candidates)
    ? obj.candidates
        .map((c) => {
          if (typeof c === 'string') return { title: c.trim(), artist: '', hymnRef: '' };
          return {
            title: String(c?.title || '').trim(),
            artist: String(c?.artist || '').trim(),
            hymnRef: String(c?.hymnRef || '').trim(),
          };
        })
        .filter((c) => c.title)
        .slice(0, 4)
    : [];

  return {
    title: String(obj.title || '').trim(),
    artist: String(obj.artist || '').trim(),
    hymnRef: String(obj.hymnRef || '').trim(),
    key: String(obj.key || '').trim(),
    bpm: obj.bpm ? Number(obj.bpm) || null : null,
    heardLyrics: String(obj.heardLyrics || '').trim(),
    audioDescription: String(obj.audioDescription || '').trim(),
    isInstrumental: Boolean(obj.isInstrumental),
    confidence: String(obj.confidence || '').toLowerCase() || (obj.title ? 'medium' : 'low'),
    candidates,
    summary: String(obj.summary || '').trim(),
    relatedVerse,
    usedModel,
    finishReason,
    source: 'gemini-audio',
  };
}

/**
 * Encode mono Float32 PCM samples into a standard 16-bit little-endian WAV ArrayBuffer.
 * Uses RMS-based normalization (ignoring initial 150ms button-tap spike) + gentle soft-limiting
 * so quiet speaker music stays loud and intelligible even if the user tapped the screen loudly.
 */
export function encodePcm16Wav(samples, sampleRate = 16000) {
  const len = samples.length;
  const skipSamples = len > sampleRate ? Math.floor(sampleRate * 0.15) : 0;
  let sumSq = 0;
  let count = 0;
  for (let i = skipSamples; i < len; i += 1) {
    const s = samples[i];
    sumSq += s * s;
    count += 1;
  }
  const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
  const gain = rms > 0.003 && rms < 0.14 ? Math.min(12, 0.16 / rms) : 1;

  const buffer = new ArrayBuffer(44 + len * 2);
  const view = new DataView(buffer);
  const writeStr = (offset, str) => {
    for (let i = 0; i < str.length; i += 1) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + len * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeStr(36, 'data');
  view.setUint32(40, len * 2, true);

  let offset = 44;
  for (let i = 0; i < len; i += 1) {
    let v = samples[i] * gain;
    if (Math.abs(v) > 0.9) {
      v = Math.sign(v) * (0.9 + 0.1 * Math.tanh((Math.abs(v) - 0.9) * 3));
    }
    v = Math.max(-1, Math.min(1, v));
    view.setInt16(offset, v < 0 ? v * 0x8000 : v * 0x7fff, true);
    offset += 2;
  }
  return buffer;
}

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function downsampleBufferToMono16k(decoded, targetRate = 16000) {
  const numCh = decoded.numberOfChannels || 1;
  const ch0 = decoded.getChannelData(0);
  const ch1 = numCh > 1 ? decoded.getChannelData(1) : null;
  const ratio = decoded.sampleRate / targetRate;
  const outLen = Math.max(1, Math.floor(ch0.length / ratio));
  const mono = new Float32Array(outLen);
  for (let i = 0; i < outLen; i += 1) {
    const start = Math.floor(i * ratio);
    const end = Math.min(ch0.length, Math.max(start + 1, Math.floor((i + 1) * ratio)));
    let acc = 0;
    for (let j = start; j < end; j += 1) {
      acc += ch1 ? (ch0[j] + ch1[j]) * 0.5 : ch0[j];
    }
    mono[i] = acc / (end - start);
  }
  return mono;
}

function applyBiquad(input, b0, b1, b2, a1, a2) {
  const out = new Float32Array(input.length);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < input.length; i += 1) {
    const x0 = input[i];
    const y0 = b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    out[i] = y0;
    x2 = x1;
    x1 = x0;
    y2 = y1;
    y1 = y0;
  }
  return out;
}

function makeHighPassBiquad(freq, sampleRate, q = 0.707) {
  const w0 = (2 * Math.PI * freq) / sampleRate;
  const cos = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * q);
  const a0 = 1 + alpha;
  return [
    (1 + cos) / 2 / a0,
    -(1 + cos) / a0,
    (1 + cos) / 2 / a0,
    (-2 * cos) / a0,
    (1 - alpha) / a0,
  ];
}

function makeLowPassBiquad(freq, sampleRate, q = 0.707) {
  const w0 = (2 * Math.PI * freq) / sampleRate;
  const cos = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * q);
  const a0 = 1 + alpha;
  return [
    (1 - cos) / 2 / a0,
    (1 - cos) / a0,
    (1 - cos) / 2 / a0,
    (-2 * cos) / a0,
    (1 - alpha) / a0,
  ];
}

function makePeakingEqBiquad(freq, sampleRate, gainDb = 6, q = 0.9) {
  const A = Math.pow(10, gainDb / 40);
  const w0 = (2 * Math.PI * freq) / sampleRate;
  const cos = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * q);
  const a0 = 1 + alpha / A;
  return [
    (1 + alpha * A) / a0,
    (-2 * cos) / a0,
    (1 - alpha * A) / a0,
    (-2 * cos) / a0,
    (1 - alpha / A) / a0,
  ];
}

/**
 * Vocal-Isolation & Noise-Cancellation DSP Filter (runs synchronously in <5ms):
 * 1) 240Hz High-Pass cuts bass guitar, kick drum, piano left-hand rumble & room hum
 * 2) 3600Hz Low-Pass cuts cymbal shimmer & speaker high-frequency hiss
 * 3) +6dB @ 1400Hz Presence Peak lifts human singing formants & Korean consonants
 * 4) Adaptive 25ms-frame noise-floor gate attenuates background accompaniment between vocal phrases
 */
export function extractVocalTrackPcm(samples, sampleRate = 16000) {
  if (!samples || samples.length === 0) return new Float32Array(0);
  const [hb0, hb1, hb2, ha1, ha2] = makeHighPassBiquad(240, sampleRate, 0.707);
  const [lb0, lb1, lb2, la1, la2] = makeLowPassBiquad(3600, sampleRate, 0.707);
  const [pb0, pb1, pb2, pa1, pa2] = makePeakingEqBiquad(1400, sampleRate, 6, 0.9);

  let buf = applyBiquad(samples, hb0, hb1, hb2, ha1, ha2);
  buf = applyBiquad(buf, lb0, lb1, lb2, la1, la2);
  buf = applyBiquad(buf, pb0, pb1, pb2, pa1, pa2);

  // Adaptive frame-level background noise-floor gate (25ms frames)
  const frameSize = Math.max(64, Math.floor(sampleRate * 0.025));
  const numFrames = Math.ceil(buf.length / frameSize);
  const frameRms = new Float32Array(numFrames);
  for (let f = 0; f < numFrames; f += 1) {
    const start = f * frameSize;
    const end = Math.min(buf.length, start + frameSize);
    let sq = 0;
    for (let i = start; i < end; i += 1) sq += buf[i] * buf[i];
    frameRms[f] = Math.sqrt(sq / Math.max(1, end - start));
  }

  const sorted = Array.from(frameRms).sort((a, b) => a - b);
  const floor = sorted[Math.floor(sorted.length * 0.25)] || 0;
  const threshold = Math.max(0.004, floor * 1.45);

  const out = new Float32Array(buf.length);
  let smoothGain = 1;
  for (let f = 0; f < numFrames; f += 1) {
    const start = f * frameSize;
    const end = Math.min(buf.length, start + frameSize);
    const targetGain =
      frameRms[f] >= threshold
        ? 1
        : Math.max(0.24, Math.min(1, frameRms[f] / Math.max(1e-6, threshold)));
    for (let i = start; i < end; i += 1) {
      smoothGain += (targetGain - smoothGain) * 0.012;
      out[i] = buf[i] * smoothGain;
    }
  }
  return out;
}

function resampleMonoPcm(samples, fromRate, toRate) {
  if (!samples || !samples.length || fromRate === toRate) return samples;
  const ratio = fromRate / toRate;
  const outLen = Math.max(1, Math.floor(samples.length / ratio));
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i += 1) {
    const start = Math.floor(i * ratio);
    const end = Math.min(samples.length, Math.max(start + 1, Math.floor((i + 1) * ratio)));
    let acc = 0;
    for (let j = start; j < end; j += 1) acc += samples[j];
    out[i] = acc / (end - start);
  }
  return out;
}

/**
 * Decode browser-recorded audio Blob into compact mono PCM WAV + vocal-isolated WAV
 * and raw 16kHz Float32Array PCM buffers (reused directly by On-Device Whisper & Intro Chroma!).
 * For longer clips (>10s), Gemini upload WAV uses 12kHz (full vocal range up to 6kHz) to stay fast.
 * Guarded by a strict 2.5s timeout so audio preparation can NEVER hang.
 */
export async function preparePraiseAudioBuffers(audioBlob) {
  const rawBuf = await audioBlob.arrayBuffer();
  const AudioCtx =
    typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);

  if (AudioCtx) {
    let decodeCtx = null;
    try {
      decodeCtx = new AudioCtx();
      const decoded = await Promise.race([
        decodeCtx.decodeAudioData(rawBuf.slice(0)),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error('decodeAudioData timeout')), 2500)
        ),
      ]);
      const mono = downsampleBufferToMono16k(decoded, 16000);
      const vocalPcm = extractVocalTrackPcm(mono, 16000);
      const isLongClip = mono.length > 16000 * 10;
      const uploadRate = isLongClip ? 12000 : 16000;
      const uploadMono = isLongClip ? resampleMonoPcm(mono, 16000, uploadRate) : mono;
      const uploadVocal = isLongClip ? resampleMonoPcm(vocalPcm, 16000, uploadRate) : vocalPcm;
      const wavBuf = encodePcm16Wav(uploadMono, uploadRate);
      const vocalWavBuf = encodePcm16Wav(uploadVocal, uploadRate);
      return {
        mimeType: 'audio/wav',
        base64: arrayBufferToBase64(wavBuf),
        wavBlob: new Blob([wavBuf], { type: 'audio/wav' }),
        sizeKb: Math.round(wavBuf.byteLength / 1024),
        monoPcm: mono,
        vocalPcm,
        vocalBase64: arrayBufferToBase64(vocalWavBuf),
        vocalWavBlob: new Blob([vocalWavBuf], { type: 'audio/wav' }),
        vocalSizeKb: Math.round(vocalWavBuf.byteLength / 1024),
      };
    } catch {
      // Fallback immediately to raw recorded container if decode times out or fails
    } finally {
      decodeCtx?.close?.().catch(() => {});
    }
  }

  const baseMime = String(audioBlob.type || 'audio/webm').split(';')[0].trim() || 'audio/webm';
  return {
    mimeType: baseMime,
    base64: arrayBufferToBase64(rawBuf),
    wavBlob: audioBlob,
    sizeKb: Math.round(rawBuf.byteLength / 1024),
    monoPcm: null,
    vocalPcm: null,
    vocalBase64: '',
    vocalWavBlob: null,
    vocalSizeKb: 0,
  };
}

/**
 * Identify any Korean CCM / Hymn from spoken lyrics or title using Gemini AI
 * (with optional Google Search Grounding for obscure modern Korean CCM lyrics).
 */
export async function identifyPraiseWithGemini({
  apiKey,
  model = 'gemini-3.5-flash-lite',
  transcript,
  useSearchGrounding = false,
  timeoutMs = 12000,
  signal = null,
}) {
  const cleanKey = String(apiKey || '').replace(/\s+/g, '');
  if (!cleanKey) return null;

  const prompt = [
    '사용자가 말하거나 녹음에서 추출된 기독교 찬양곡(새찬송가 또는 한국 CCM/워십/가스펠)의 정확한 제목과 음악 정보를 찾아주세요.',
    '반드시 아래 JSON 객체 하나만 출력하고 다른 설명은 쓰지 마세요:',
    '{"title":"정확한 곡 제목","artist":"찬양팀 또는 작곡가","hymnRef":"찬송가 번호 예: 찬송가 305장 (없으면 빈 문자열)","key":"원키 예: G","bpm":72,"confidence":"high|medium|low","candidates":[{"title":"후보곡1","artist":"찬양팀","hymnRef":""}],"summary":"곡의 핵심 주제 한 줄 요약","relatedBook":"시편","relatedChapter":23,"relatedVerse":1}',
    '가사가 짧거나 비슷한 찬양곡이 여럿 있으면 가장 유력한 1곡을 title에, 나머지 비슷한 후보 2~3곡을 candidates에 제시하세요.',
    `입력 가사/제목: "${transcript}"`,
  ].join('\n');

  const payload = {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: {
      maxOutputTokens: 2048,
      ...(useSearchGrounding ? {} : { responseMimeType: 'application/json' }),
    },
    ...(useSearchGrounding ? { tools: [{ google_search: {} }] } : {}),
  };

  const { res, usedModel } = await callGeminiWithFallback(cleanKey, model, payload, {
    mode: 'text',
    timeoutMs,
    signal,
  });
  const data = await res.json();
  const parsed = parsePraiseGeminiResponse(data, usedModel);
  if (useSearchGrounding) parsed.source = 'gemini-search';
  return parsed?.title || parsed?.candidates?.length ? parsed : null;
}

/**
 * Shazam-style acoustic audio fingerprinting via AudD API (https://api.audd.io/).
 * Recognizes PURE INSTRUMENTAL INTROS (전주) and commercial CCM/hymn recordings in 4–6 seconds.
 */
export async function identifyPraiseWithAudD({ apiToken, audioBlob, signal = null }) {
  const cleanToken = String(apiToken || '').trim();
  if (!cleanToken || !audioBlob) return null;

  const form = new FormData();
  form.append('api_token', cleanToken);
  form.append('return', 'apple_music,spotify');
  form.append('file', audioBlob, 'praise_clip.wav');

  const res = await fetchWithTimeout(
    'https://api.audd.io/',
    { method: 'POST', body: form },
    10000,
    signal
  );
  if (!res.ok) {
    throw new Error(`AudD 음원 지문 인식 실패 (HTTP ${res.status})`);
  }
  const json = await res.json();
  if (json.status === 'error') {
    throw new Error(`AudD 오류: ${json.error?.error_message || '토큰을 확인해 주세요.'}`);
  }
  if (!json.result || !json.result.title) return null;

  const r = json.result;
  return {
    title: String(r.title || '').trim(),
    artist: String(r.artist || '').trim(),
    album: String(r.album || '').trim(),
    hymnRef: '',
    key: '',
    bpm: null,
    heardLyrics: '',
    audioDescription: '음원 오디오 지문(전주·반주 파형)으로 정확히 일치하는 곡을 찾았습니다.',
    isInstrumental: false,
    confidence: 'high',
    candidates: [],
    songLink: r.song_link || '',
    summary: r.album ? `앨범: ${r.album}${r.release_date ? ` (${r.release_date})` : ''}` : '오디오 지문 인식으로 찾은 곡입니다.',
    relatedVerse: null,
    source: 'audd',
  };
}

function buildAudioPrompt(vocalOnly = false, onDeviceHint = '') {
  const hintLine = onDeviceHint
    ? `참고: 온디바이스 보이스 인식(Whisper)이 먼저 추출한 가사 초안은 "${onDeviceHint}" 입니다. 오디오와 대조해 오탈자를 보정하며 정확한 찬양곡을 찾아주세요.`
    : '';
  if (vocalOnly) {
    return [
      '첨부된 오디오는 반주·저음·잡음을 제거하고 사람 노래 목소리 대역(240Hz~3600Hz)만 추출한 기독교 찬양곡 녹음입니다.',
      '녹음 처음부터 끝까지 목소리에서 들리는 모든 한국어/영어 가사 구절을 빠짐없이 받아쓰기(heardLyrics) 하세요.',
      '찬양곡은 비슷한 가사("주님 사랑해요", "할렐루야", "은혜" 등)가 많으므로, 이어지는 구절 전체와 템포·분위기를 종합해 가장 정확한 곡 1개와 유사 후보 2~3개를 제시하세요.',
      hintLine,
      '반드시 아래 JSON 형식만 출력하세요:',
      '{"title":"가장 유력한 곡 제목(전혀 알 수 없을 때만 빈 문자열)","artist":"찬양팀 또는 작곡가","hymnRef":"새찬송가 번호 예: 찬송가 305장 (없으면 빈 문자열)","key":"조성 예: G","bpm":76,"heardLyrics":"처음부터 끝까지 들린 모든 가사 구절 받아쓰기","audioDescription":"보이스 추출 오디오에서 들린 내용 요약","isInstrumental":false,"confidence":"high|medium|low","candidates":[{"title":"후보곡 제목","artist":"찬양팀","hymnRef":""}],"summary":"곡의 핵심 주제 한 줄 요약","relatedBook":"시편","relatedChapter":23,"relatedVerse":1}',
    ]
      .filter(Boolean)
      .join('\n');
  }
  return [
    '첨부된 오디오는 다른 스마트폰 스피커나 현장에서 재생 중인 기독교 찬양곡(한국 CCM, 워십, 새찬송가, 복음성가) 녹음입니다.',
    '다음 순서로 처음부터 끝까지 주의 깊게 듣고 분석해 주세요:',
    '1. 노래 목소리에서 들리는 한국어/영어 가사를 녹음 앞·중간·끝까지 모든 구절을 최대한 길고 정확하게 받아쓰기(heardLyrics) 하세요.',
    '2. 아직 가사가 나오지 않은 전주/간주라면 isInstrumental을 true로 표시하고, 들리는 악기·분위기·템포를 audioDescription에 짧게 적으세요.',
    '3. 찬양곡은 비슷한 가사가 많으므로, 이어지는 여러 가사 구절의 조합·멜로디 흐름·템포를 종합해 가장 정확한 곡을 title에 넣고, 비슷한 가사의 후보 2~3곡도 candidates에 함께 채워 주세요.',
    hintLine,
    '반드시 아래 JSON 형식만 출력하세요:',
    '{"title":"가장 유력한 곡 제목(전혀 알 수 없을 때만 빈 문자열)","artist":"찬양팀 또는 작곡가","hymnRef":"새찬송가 번호 예: 찬송가 305장 (없으면 빈 문자열)","key":"조성 예: G","bpm":76,"heardLyrics":"실제로 들린 전체 가사 구절 받아쓰기","audioDescription":"들린 소리 설명 예: 여성 보컬과 피아노 반주 / 피아노 전주만 들림","isInstrumental":false,"confidence":"high|medium|low","candidates":[{"title":"후보곡 제목","artist":"찬양팀","hymnRef":""}],"summary":"곡의 핵심 주제 한 줄 요약","relatedBook":"시편","relatedChapter":23,"relatedVerse":1}',
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * Fast, non-hanging Multimodal Praise Song Recognition with automatic Vocal-Isolation Fallback:
 * Stage 1: Reuses prepared 16kHz WAV + vocal-isolated WAV (or decodes in <0.3s).
 * Stage 2: Sends audio (+ optional On-Device Whisper lyric hint) to Gemini Flash (strict 18s timeout).
 * Stage 2b (Auto Vocal-Isolation Fallback): If Stage 2 couldn't extract title or lyrics,
 *          automatically retries with the 240Hz~3600Hz + noise-gate vocal-extracted WAV!
 * Stage 3: If lyrics were heard and title needs verification, runs fast 9s Google Search Grounding.
 */
export async function identifyPraiseFromAudioWithGemini({
  apiKey,
  model = 'gemini-3.5-flash-lite',
  audioBlob,
  preparedAudio = null,
  onDeviceHint = '',
  forceVocalIsolate = false,
  onProgress,
  signal = null,
}) {
  const cleanKey = String(apiKey || '').replace(/\s+/g, '');
  if (!cleanKey || (!audioBlob && !preparedAudio)) return null;

  let prepared = preparedAudio;
  if (!prepared) {
    onProgress?.('1/2 · 녹음 오디오 변환 및 보이스 추출 필터 준비 중...');
    prepared = await preparePraiseAudioBuffers(audioBlob);
  }
  const { mimeType, base64, wavBlob, sizeKb, vocalBase64, vocalWavBlob, vocalSizeKb } = prepared;

  const runAudioPass = async ({ useVocal, labelPrefix }) => {
    const dataB64 = useVocal && vocalBase64 ? vocalBase64 : base64;
    const kb = useVocal && vocalBase64 ? vocalSizeKb : sizeKb;
    const payload = {
      contents: [
        {
          role: 'user',
          parts: [
            { inline_data: { mime_type: useVocal && vocalBase64 ? 'audio/wav' : mimeType, data: dataB64 } },
            { text: buildAudioPrompt(useVocal, onDeviceHint) },
          ],
        },
      ],
      generationConfig: {
        maxOutputTokens: 2048,
        responseMimeType: 'application/json',
      },
    };
    const { res, usedModel } = await callGeminiWithFallback(cleanKey, model, payload, {
      mode: 'audio',
      timeoutMs: 14000,
      signal,
      onModelAttempt: (m) => onProgress?.(`${labelPrefix} (${kb}KB · ${m})`),
    });
    const json = await res.json();
    const parsed = parsePraiseGeminiResponse(json, usedModel);
    if (useVocal) parsed.vocalFilterUsed = true;
    return parsed;
  };

  let result = await runAudioPass({
    useVocal: Boolean(forceVocalIsolate && vocalBase64),
    labelPrefix: forceVocalIsolate
      ? '2/2 · 보이스 추출 필터(반주 제거) 오디오를 AI가 분석 중...'
      : '2/2 · AI가 녹음된 노래를 듣고 분석 중...',
  });

  // Auto fallback: if raw audio couldn't identify song or lyrics, retry with vocal-isolation filter!
  if (
    !forceVocalIsolate &&
    vocalBase64 &&
    !result.title &&
    (!result.heardLyrics || result.heardLyrics.length < 3)
  ) {
    onProgress?.('반주·잡음 제거(보이스 추출 필터) 적용 후 목소리만 재분석 중...');
    try {
      const vocalResult = await runAudioPass({
        useVocal: true,
        labelPrefix: '보이스 추출(240~3600Hz) 재분석 중...',
      });
      if (vocalResult.title || vocalResult.heardLyrics || vocalResult.candidates?.length) {
        result = vocalResult;
      } else {
        result.vocalFilterUsed = true;
      }
    } catch {
      // Keep first pass diagnostics cleanly
    }
  }

  result.wavBlob = wavBlob;
  result.vocalWavBlob = vocalWavBlob;

  // Stage 3: Fast 9s Google Search Grounding when lyrics were heard but title is uncertain
  if (
    result.heardLyrics &&
    result.heardLyrics.length >= 4 &&
    (!result.title || result.confidence !== 'high')
  ) {
    onProgress?.(
      `들린 가사(“${result.heardLyrics.slice(0, 24)}…”)로 웹에서 곡 제목을 교차 확인 중...`
    );
    try {
      const grounded = await identifyPraiseWithGemini({
        apiKey: cleanKey,
        model: result.usedModel || model,
        transcript: result.title
          ? `${result.heardLyrics} (추정 후보: ${result.title} ${result.artist})`
          : result.heardLyrics,
        useSearchGrounding: true,
        timeoutMs: 9000,
        signal,
      });
      if (grounded && grounded.title) {
        return {
          ...result,
          ...grounded,
          heardLyrics: result.heardLyrics,
          audioDescription: result.audioDescription,
          isInstrumental: result.isInstrumental,
          vocalFilterUsed: result.vocalFilterUsed,
          key: grounded.key || result.key,
          bpm: grounded.bpm || result.bpm,
          candidates:
            grounded.candidates?.length > 0 ? grounded.candidates : result.candidates,
          source: 'gemini-search',
          wavBlob,
          vocalWavBlob,
        };
      }
    } catch {
      // Keep prior result cleanly if grounding times out or fails
    }
  }

  return result;
}
