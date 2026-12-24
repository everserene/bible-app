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
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-2.0-flash',
];

function buildModelCandidates(preferred) {
  const list = [];
  const add = (m) => {
    const clean = String(m || '').trim();
    if (clean && !list.includes(clean)) list.push(clean);
  };
  add(preferred);
  for (const m of GEMINI_AUDIO_FALLBACK_MODELS) add(m);
  return list;
}

async function callGeminiWithFallback(cleanKey, preferredModel, payloadObj) {
  const models = buildModelCandidates(preferredModel);
  const body = JSON.stringify(payloadObj);
  let lastRes = null;
  let lastErrMsg = '';

  for (const m of models) {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent?key=${encodeURIComponent(cleanKey)}`,
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body }
    );
    if (res.ok) return res;
    lastRes = res;
    const errJson = await res.json().catch(() => null);
    lastErrMsg = errJson?.error?.message || '';
    // Only retry next model on 404 (not found) or 400 unsupported-modality errors (not invalid API key)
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

function parsePraiseGeminiResponse(data) {
  const raw = data?.candidates?.[0]?.content?.parts
    ?.map((p) => p.text || '')
    .join('')
    .trim() || '';
  const m = raw.match(/\{[\s\S]*\}/);
  if (!m) return null;
  const obj = JSON.parse(m[0]);
  if (!obj.title && !obj.heardLyrics) return null;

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

  return {
    title: String(obj.title || '').trim(),
    artist: String(obj.artist || '').trim(),
    hymnRef: String(obj.hymnRef || '').trim(),
    key: String(obj.key || '').trim(),
    bpm: obj.bpm ? Number(obj.bpm) || null : null,
    heardLyrics: String(obj.heardLyrics || '').trim(),
    summary: String(obj.summary || '').trim(),
    relatedVerse,
  };
}

/**
 * Encode mono Float32 PCM samples into a standard 16-bit little-endian WAV ArrayBuffer.
 * Gently normalizes quiet speaker audio (capped at 10x gain) so distant playback stays clear.
 */
export function encodePcm16Wav(samples, sampleRate = 16000) {
  const len = samples.length;
  let peak = 0;
  for (let i = 0; i < len; i += 1) {
    const a = Math.abs(samples[i]);
    if (a > peak) peak = a;
  }
  const gain = peak > 0.006 && peak < 0.72 ? Math.min(10, 0.84 / peak) : 1;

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
    const v = Math.max(-1, Math.min(1, samples[i] * gain));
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
 * Decode any browser-recorded audio Blob (webm/mp4/ogg) and convert to 16kHz mono PCM WAV,
 * which is universally supported by all Gemini multimodal models without codec rejections.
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
      const targetRate = 16000;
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
  };
}

/**
 * Identify any Korean CCM / Hymn from spoken lyrics or title using Gemini AI.
 * Returns metadata (title, artist, key, bpm, relatedVerse) — never reproduces copyrighted sheet images.
 */
export async function identifyPraiseWithGemini({
  apiKey,
  model = 'gemini-2.5-flash',
  transcript,
}) {
  const cleanKey = String(apiKey || '').replace(/\s+/g, '');
  if (!cleanKey) return null;

  const prompt = [
    '사용자가 음성으로 부르거나 말한 기독교 찬양곡(찬송가 또는 한국 CCM)의 제목과 음악 정보를 정확히 찾아주세요.',
    '반드시 아래 JSON 형식만 출력하고 다른 설명은 쓰지 마세요:',
    '{"title":"곡 제목","artist":"작곡가 또는 찬양팀","hymnRef":"찬송가 번호(없으면 빈 문자열)","key":"원키 예: G","bpm":72,"summary":"곡의 핵심 주제 한 줄 요약","relatedBook":"시편","relatedChapter":23,"relatedVerse":1}',
    '곡을 알 수 없으면 {"title":""}만 출력하세요.',
    `사용자 음성/가사: "${transcript}"`,
  ].join('\n');

  const payload = {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 0.15,
      maxOutputTokens: 320,
      responseMimeType: 'application/json',
    },
  };

  const res = await callGeminiWithFallback(cleanKey, model, payload);
  const data = await res.json();
  const parsed = parsePraiseGeminiResponse(data);
  return parsed?.title ? parsed : null;
}

/**
 * Identify a Christian praise song / hymn directly from raw recorded audio (including songs played
 * from another phone/speaker with piano, guitar, or band accompaniment) using Gemini multimodal audio.
 */
export async function identifyPraiseFromAudioWithGemini({
  apiKey,
  model = 'gemini-2.5-flash',
  audioBlob,
}) {
  const cleanKey = String(apiKey || '').replace(/\s+/g, '');
  if (!cleanKey || !audioBlob) return null;

  const { mimeType, base64 } = await prepareGeminiAudioInlineData(audioBlob);

  const prompt = [
    '첨부된 오디오는 다른 폰/스피커에서 재생 중이거나 사용자가 직접 부른 기독교 찬양곡(한국 CCM, 워십, 찬송가, 가스펠)입니다.',
    '반주와 노래 목소리, 멜로디, 가사를 주의 깊게 듣고 어떤 찬양곡인지 정확히 찾아주세요.',
    '반드시 아래 JSON 형식만 출력하고 다른 설명은 쓰지 마세요:',
    '{"title":"정확한 곡 제목(모르면 빈 문자열)","artist":"찬양팀 또는 작곡가","hymnRef":"새찬송가 번호 예: 찬송가 305장 (없으면 빈 문자열)","key":"들리는 조성 또는 원키 예: G","bpm":76,"heardLyrics":"오디오에서 실제로 들린 핵심 가사 한두 줄(들리지 않으면 빈 문자열)","summary":"곡의 핵심 주제 한 줄 요약","relatedBook":"시편","relatedChapter":23,"relatedVerse":1}',
    '소리가 거의 없거나 기독교 찬양이 전혀 들리지 않으면 {"title":"","heardLyrics":""}만 출력하세요.',
  ].join('\n');

  const payload = {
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
          { text: prompt },
        ],
      },
    ],
    generationConfig: {
      temperature: 0.15,
      maxOutputTokens: 450,
      responseMimeType: 'application/json',
    },
  };

  const res = await callGeminiWithFallback(cleanKey, model, payload);
  const data = await res.json();
  return parsePraiseGeminiResponse(data);
}
