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
  'gemini-3.5-flash',
  'gemini-3.5-flash-lite',
  'gemini-3.0-flash',
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
];

const GEMINI_TEXT_FALLBACK_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.5-flash',
  'gemini-3.0-flash',
  'gemini-2.5-flash',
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
    if (clean && !list.includes(clean)) list.push(clean);
  };
  // For audio understanding, prefer full flash over flash-lite when user kept default lite model
  if (mode === 'audio') {
    if (preferred && !/lite/i.test(preferred)) add(preferred);
    add('gemini-3.5-flash');
    add(preferred);
    for (const m of GEMINI_AUDIO_FALLBACK_MODELS) add(m);
  } else {
    add(preferred);
    for (const m of GEMINI_TEXT_FALLBACK_MODELS) add(m);
  }
  return list;
}

async function callGeminiWithFallback(cleanKey, preferredModel, payloadObj, mode = 'text') {
  const models = buildModelCandidates(preferredModel, mode);
  const body = JSON.stringify(payloadObj);
  let lastRes = null;
  let lastErrMsg = '';

  for (const m of models) {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent?key=${encodeURIComponent(cleanKey)}`,
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body }
    );
    if (res.ok) return { res, usedModel: m };
    lastRes = res;
    const errJson = await res.json().catch(() => null);
    lastErrMsg = errJson?.error?.message || '';
    const isKeyErr = res.status === 400 && /API key/i.test(lastErrMsg);
    if (res.status === 401 || res.status === 403 || res.status === 429 || isKeyErr) {
      break;
    }
    if (res.status !== 404 && res.status !== 400) {
      break;
    }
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
export function encodePcm16Wav(samples, sampleRate = 24000) {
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
  // Target comfortable RMS ~0.16 (capped at 12x gain so silence isn't amplified into static)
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
    // Soft-limit spikes above 0.9 to prevent harsh digital clipping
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

/**
 * Decode any browser-recorded audio Blob (webm/mp4/ogg) and convert to 24kHz mono PCM WAV,
 * which preserves singing clarity & upper harmonics and is supported by every Gemini model.
 */
async function prepareGeminiAudioInlineData(audioBlob) {
  const rawBuf = await audioBlob.arrayBuffer();
  const AudioCtx =
    typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);

  if (AudioCtx) {
    let decodeCtx = null;
    try {
      decodeCtx = new AudioCtx();
      const decoded = await decodeCtx.decodeAudioData(rawBuf.slice(0));
      const targetRate = 24000;
      const targetLen = Math.max(1, Math.ceil(decoded.duration * targetRate));
      let mono;
      if (typeof OfflineAudioContext !== 'undefined') {
        const offline = new OfflineAudioContext(1, targetLen, targetRate);
        const src = offline.createBufferSource();
        src.buffer = decoded;
        src.connect(offline.destination);
        src.start(0);
        const rendered = await offline.startRendering();
        mono = rendered.getChannelData(0);
      } else {
        const ch0 = decoded.getChannelData(0);
        const ratio = decoded.sampleRate / targetRate;
        const outLen = Math.max(1, Math.floor(ch0.length / ratio));
        mono = new Float32Array(outLen);
        for (let i = 0; i < outLen; i += 1) {
          mono[i] = ch0[Math.min(ch0.length - 1, Math.floor(i * ratio))];
        }
      }
      const wavBuf = encodePcm16Wav(mono, targetRate);
      return {
        mimeType: 'audio/wav',
        base64: arrayBufferToBase64(wavBuf),
        wavBlob: new Blob([wavBuf], { type: 'audio/wav' }),
      };
    } catch {
      // Fallback to raw recorded container if browser cannot decode its own blob
    } finally {
      decodeCtx?.close?.().catch(() => {});
    }
  }

  const baseMime = String(audioBlob.type || 'audio/webm').split(';')[0].trim() || 'audio/webm';
  return {
    mimeType: baseMime,
    base64: arrayBufferToBase64(rawBuf),
    wavBlob: audioBlob,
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
}) {
  const cleanKey = String(apiKey || '').replace(/\s+/g, '');
  if (!cleanKey) return null;

  const prompt = [
    '사용자가 말하거나 녹음에서 추출된 기독교 찬양곡(새찬송가 또는 한국 CCM/워십/가스펠)의 정확한 제목과 음악 정보를 찾아주세요.',
    '반드시 아래 JSON 객체 하나만 출력하고 다른 설명은 쓰지 마세요:',
    '{"title":"정확한 곡 제목","artist":"찬양팀 또는 작곡가","hymnRef":"찬송가 번호 예: 찬송가 305장 (없으면 빈 문자열)","key":"원키 예: G","bpm":72,"confidence":"high|medium|low","candidates":[{"title":"후보곡1","artist":"찬양팀","hymnRef":""}],"summary":"곡의 핵심 주제 한 줄 요약","relatedBook":"시편","relatedChapter":23,"relatedVerse":1}',
    '가사가 짧거나 약간 부정확해도 가장 유력한 찬양곡 1~3개를 title과 candidates에 제시하세요.',
    `입력 가사/제목: "${transcript}"`,
  ].join('\n');

  const payload = {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 0.15,
      maxOutputTokens: 2048,
      ...(useSearchGrounding ? {} : { responseMimeType: 'application/json' }),
    },
    ...(useSearchGrounding ? { tools: [{ google_search: {} }] } : {}),
  };

  const { res, usedModel } = await callGeminiWithFallback(cleanKey, model, payload, 'text');
  const data = await res.json();
  const parsed = parsePraiseGeminiResponse(data, usedModel);
  if (useSearchGrounding) parsed.source = 'gemini-search';
  return parsed?.title || parsed?.candidates?.length ? parsed : null;
}

/**
 * Shazam-style acoustic audio fingerprinting via AudD API (https://api.audd.io/).
 * Recognizes PURE INSTRUMENTAL INTROS (전주) and commercial CCM/hymn recordings in 4–6 seconds.
 */
export async function identifyPraiseWithAudD({ apiToken, audioBlob }) {
  const cleanToken = String(apiToken || '').trim();
  if (!cleanToken || !audioBlob) return null;

  const form = new FormData();
  form.append('api_token', cleanToken);
  form.append('return', 'apple_music,spotify');
  form.append('file', audioBlob, 'praise_clip.wav');

  const res = await fetch('https://api.audd.io/', {
    method: 'POST',
    body: form,
  });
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

/**
 * 2-Stage Multimodal Praise Song Recognition from raw speaker audio:
 * Stage 1: Gemini Audio listens to 24kHz RMS-normalized WAV (maxOutputTokens: 4096 so thinking
 *          never truncates output!), transcribes ALL audible Korean/English lyrics, describes
 *          instruments/intro, and returns best match + candidates.
 * Stage 2: If lyrics were heard, automatically verifies/resolves the exact Korean CCM / Hymn
 *          via Gemini + live Google Search Grounding!
 */
export async function identifyPraiseFromAudioWithGemini({
  apiKey,
  model = 'gemini-3.5-flash',
  audioBlob,
  onProgress,
}) {
  const cleanKey = String(apiKey || '').replace(/\s+/g, '');
  if (!cleanKey || !audioBlob) return null;

  const { mimeType, base64, wavBlob } = await prepareGeminiAudioInlineData(audioBlob);

  const stage1Prompt = [
    '첨부된 오디오는 다른 스마트폰 스피커나 현장에서 재생 중인 기독교 찬양곡(한국 CCM, 워십, 새찬송가, 복음성가) 녹음입니다.',
    '다음 순서로 아주 주의 깊게 듣고 분석해 주세요:',
    '1. 노래 목소리에서 들리는 한국어/영어 가사를 단어나 조각이라도 최대한 정확히 받아쓰기(heardLyrics) 하세요.',
    '2. 아직 가사가 나오지 않은 전주/간주라면 isInstrumental을 true로 표시하고, 들리는 악기·분위기·알려진 멜로디 특징을 audioDescription에 한국어로 적으세요.',
    '3. 들린 가사나 멜로디로 유력한 기독교 찬양곡(마커스워십, 제이어스, 어노인팅, 위러브, 아이자야씩스티원, 팀룩워십, 소향, 새찬송가 등)을 찾고, 확신이 100%가 아니더라도 가장 비슷한 후보 1~3개를 candidates에 반드시 채워 주세요.',
    '반드시 아래 JSON 형식만 출력하세요:',
    '{"title":"가장 유력한 곡 제목(전혀 알 수 없을 때만 빈 문자열)","artist":"찬양팀 또는 작곡가","hymnRef":"새찬송가 번호 예: 찬송가 305장 (없으면 빈 문자열)","key":"들리는 조성 예: G","bpm":76,"heardLyrics":"실제로 들린 가사 그대로 받아쓰기","audioDescription":"들린 소리 설명 예: 여성 보컬과 피아노 반주 / 피아노 전주만 들림","isInstrumental":false,"confidence":"high|medium|low","candidates":[{"title":"후보곡 제목","artist":"찬양팀","hymnRef":""}],"summary":"곡의 핵심 주제 한 줄 요약","relatedBook":"시편","relatedChapter":23,"relatedVerse":1}',
  ].join('\n');

  const stage1Payload = {
    contents: [
      {
        role: 'user',
        parts: [
          {
            inline_data: {
              mime_type: mimeType,
              data: base64,
            },
          },
          { text: stage1Prompt },
        ],
      },
    ],
    generationConfig: {
      temperature: 0.15,
      // Keep generous headroom so Gemini 3.5/2.5 thinking tokens never truncate JSON output!
      maxOutputTokens: 4096,
      responseMimeType: 'application/json',
    },
  };

  onProgress?.('AI가 녹음된 노래의 가사와 멜로디를 듣고 있습니다...');
  const { res, usedModel } = await callGeminiWithFallback(cleanKey, model, stage1Payload, 'audio');
  const data = await res.json();
  const stage1 = parsePraiseGeminiResponse(data, usedModel);
  stage1.wavBlob = wavBlob;

  // Stage 2: If Korean/English lyrics were heard, run live Google Search Grounding to pinpoint exact CCM title!
  if (stage1.heardLyrics && stage1.heardLyrics.length >= 4 && (!stage1.title || stage1.confidence !== 'high')) {
    onProgress?.(`들린 가사(“${stage1.heardLyrics.slice(0, 26)}…”)로 웹에서 정확한 찬양곡을 교차 확인하는 중...`);
    try {
      const grounded = await identifyPraiseWithGemini({
        apiKey: cleanKey,
        model,
        transcript: stage1.title
          ? `${stage1.heardLyrics} (추정 후보: ${stage1.title} ${stage1.artist})`
          : stage1.heardLyrics,
        useSearchGrounding: true,
      });
      if (grounded && grounded.title) {
        return {
          ...stage1,
          ...grounded,
          heardLyrics: stage1.heardLyrics,
          audioDescription: stage1.audioDescription,
          isInstrumental: stage1.isInstrumental,
          key: grounded.key || stage1.key,
          bpm: grounded.bpm || stage1.bpm,
          candidates:
            grounded.candidates?.length > 0 ? grounded.candidates : stage1.candidates,
          source: 'gemini-search',
          wavBlob,
        };
      }
    } catch {
      // If search grounding fails or isn't enabled on key, keep Stage 1 result cleanly
    }
  }

  return stage1;
}
