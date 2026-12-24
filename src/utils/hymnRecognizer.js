/* Praise song & hymn recognizer:
   1) Instant match against user's uploaded local sheets (IndexedDB)
   2) Instant match against built-in public-domain classic hymns (with SVG staff notation)
   3) Optional Gemini AI song identification (identifies CCM / hymn title, artist, key, tempo, related verse) */

import { PUBLIC_HYMNS } from '../data/publicHymns.js';
import { BOOKS_META, findBookIdByName } from '../data/booksMeta.js';

function normalizeText(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '');
}

/**
 * Score how well a spoken transcript matches a song's title, hymn number, or keywords.
 */
function scoreMatch(queryNorm, candidates) {
  if (!queryNorm || queryNorm.length < 2) return 0;
  let best = 0;
  for (const raw of candidates) {
    const cand = normalizeText(raw);
    if (!cand) continue;
    if (queryNorm === cand) return 100;
    if (queryNorm.includes(cand) && cand.length >= 2) {
      best = Math.max(best, 70 + Math.min(25, cand.length * 3));
    } else if (cand.includes(queryNorm) && queryNorm.length >= 2) {
      best = Math.max(best, 60 + Math.min(25, queryNorm.length * 3));
    }
  }
  return best;
}

/**
 * Synchronously match spoken lyrics/title/hymn number against user's own sheets first,
 * then built-in public-domain hymns.
 */
export function matchPraiseLocally(transcript, customSheets = []) {
  const queryNorm = normalizeText(transcript);
  if (!queryNorm) return null;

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
    const s = scoreMatch(queryNorm, kws);
    if (s > bestCustomScore) {
      bestCustomScore = s;
      bestCustom = sheet;
    }
  }
  if (bestCustom && bestCustomScore >= 60) {
    return { type: 'custom', item: bestCustom, score: bestCustomScore };
  }

  // 2. Check built-in public-domain classic hymns
  let bestPublic = null;
  let bestPublicScore = 0;
  for (const hymn of PUBLIC_HYMNS) {
    const kws = [hymn.titleKo, hymn.titleEn, hymn.hymnRef, ...(hymn.keywords || [])];
    const s = scoreMatch(queryNorm, kws);
    if (s > bestPublicScore) {
      bestPublicScore = s;
      bestPublic = hymn;
    }
  }
  if (bestPublic && bestPublicScore >= 60) {
    return { type: 'public', item: bestPublic, score: bestPublicScore };
  }

  return null;
}

/**
 * Identify any Korean CCM / Hymn from spoken lyrics or title using Gemini AI.
 * Returns metadata (title, artist, key, bpm, relatedVerse) — never reproduces copyrighted sheet images.
 */
export async function identifyPraiseWithGemini({
  apiKey,
  model = 'gemini-3.5-flash-lite',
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

  const body = JSON.stringify({
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 0.15,
      maxOutputTokens: 320,
      responseMimeType: 'application/json',
    },
  });

  const callModel = (m) =>
    fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent?key=${encodeURIComponent(cleanKey)}`,
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body }
    );

  let res = await callModel(model || 'gemini-3.5-flash-lite');
  if (res.status === 404 && model !== 'gemini-3.5-flash-lite') {
    res = await callModel('gemini-3.5-flash-lite');
  }
  if (!res.ok) {
    throw new Error(`Gemini 찬양곡 인식 실패 (HTTP ${res.status})`);
  }

  const data = await res.json();
  const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
  const m = raw.match(/\{[\s\S]*\}/);
  if (!m) return null;
  const obj = JSON.parse(m[0]);
  if (!obj.title) return null;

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
    title: obj.title,
    artist: obj.artist || '',
    hymnRef: obj.hymnRef || '',
    key: obj.key || '',
    bpm: obj.bpm || null,
    summary: obj.summary || '',
    relatedVerse,
  };
}
