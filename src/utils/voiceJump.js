/* Real-time Korean voice-to-Bible-verse jump utilities:
   1) Instant Korean spoken number & book/chapter/verse parser (e.g. "요한복음 삼장 십육절", "시편 23편")
   2) Local loaded Bible phrase matcher (e.g. "여호와는 나의 목자시니")
   3) Gemini AI semantic voice resolver (e.g. "다윗과 골리앗 이야기", "산상수훈 팔복")
*/

import { BOOKS_META, findBookIdByName } from '../data/booksMeta.js';

const SINO_DIGITS = {
  영: 0, 공: 0, 일: 1, 이: 2, 삼: 3, 사: 4, 오: 5, 육: 6, 륙: 6, 칠: 7, 팔: 8, 구: 9,
};

function parseSinoKoreanNumber(token) {
  if (!token) return null;
  if (/^\d+$/.test(token)) return parseInt(token, 10);

  let total = 0;
  let current = 0;
  for (const ch of token) {
    if (ch in SINO_DIGITS) {
      current = SINO_DIGITS[ch];
    } else if (ch === '백') {
      total += (current || 1) * 100;
      current = 0;
    } else if (ch === '십') {
      total += (current || 1) * 10;
      current = 0;
    } else {
      return null;
    }
  }
  const result = total + current;
  return result > 0 ? result : null;
}

/**
 * Convert spoken Korean numbers inside a transcript (like "시편 이십삼편 일절") into digits ("시편 23편 1절").
 */
export function normalizeSpokenKoreanNumbers(raw) {
  let text = String(raw || '').trim();
  // Normalize spaced book ordinals: "요한 1서" -> "요한1서", "고린도 전서" -> "고린도전서"
  text = text
    .replace(/요한\s*일\s*서/g, '요한1서')
    .replace(/요한\s*이\s*서/g, '요한2서')
    .replace(/요한\s*삼\s*서/g, '요한3서')
    .replace(/요한\s*([1-3])\s*서/g, '요한$1서')
    .replace(/(사무엘|열왕기|역대)\s*(상|하)/g, '$1$2')
    .replace(/(고린도|데살로니가|디모데|베드로)\s*(전|후)\s*서/g, '$1$2서');

  // Replace Sino-Korean numbers right before 장/편/절
  text = text.replace(/([일이삼사오육륙칠팔구십백]+)\s*(장|편|절)/g, (full, numWord, unit) => {
    const n = parseSinoKoreanNumber(numWord);
    return n ? `${n}${unit}` : full;
  });

  // Also replace native Korean single-word numbers before 장/편/절 (한장 -> 1장, 두절 -> 2절 등)
  const nativeMap = { 한: 1, 첫: 1, 두: 2, 세: 3, 네: 4 };
  text = text.replace(/([한첫두세네])\s*(장|편|절)/g, (full, w, unit) => `${nativeMap[w]}${unit}`);

  return text;
}

// Sort all Korean book names & multi-char aliases longest-first so "요한계시록" matches before "요한"
const SORTED_BOOK_PATTERNS = BOOKS_META.flatMap((b) => {
  const names = new Set([b.name, ...b.aliases.filter((a) => /[가-힣]/.test(a) && a.length >= 2)]);
  return [...names].map((label) => ({ bookId: b.id, label }));
}).sort((a, b) => b.label.length - a.label.length);

/**
 * Extract a Bible reference anywhere inside a spoken Korean sentence:
 * e.g. "오늘 말씀은 로마서 8장 28절입니다" -> { bookId: 44, chapter: 8, verse: 28, hasExplicitVerse: true }
 */
export function parseSpokenVerseReference(transcript) {
  const norm = normalizeSpokenKoreanNumbers(transcript);
  if (!norm) return null;

  for (const { bookId, label } of SORTED_BOOK_PATTERNS) {
    const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(
      `${escaped}\\s*(?:제\\s*)?(\\d+)\\s*(?:장|편)(?:\\s*(\\d+)\\s*절)?`,
      'i'
    );
    const m = norm.match(regex);
    if (m) {
      const meta = BOOKS_META[bookId];
      const chapter = parseInt(m[1], 10);
      if (chapter >= 1 && chapter <= meta.chapters) {
        const verse = m[2] ? Math.max(1, parseInt(m[2], 10)) : 1;
        return {
          bookId,
          chapter,
          verse,
          hasExplicitVerse: Boolean(m[2]),
          source: 'voice-regex',
        };
      }
    }

    // Also handle "요한복음 3 16" or "창세기 1:1"
    const shortRegex = new RegExp(`${escaped}\\s*(\\d+)\\s*[:\\s]\\s*(\\d+)`, 'i');
    const sm = norm.match(shortRegex);
    if (sm) {
      const meta = BOOKS_META[bookId];
      const chapter = parseInt(sm[1], 10);
      if (chapter >= 1 && chapter <= meta.chapters) {
        return {
          bookId,
          chapter,
          verse: Math.max(1, parseInt(sm[2], 10)),
          hasExplicitVerse: true,
          source: 'voice-regex',
        };
      }
    }
  }

  // Fallback for single-character abbreviations like "창 1장 1절" or "요 3:16"
  const abbrMatch = norm.match(/(?:^|\s)([가-힣]{1,2})\s*(\d+)\s*(?:장|편|:)\s*(\d+)?\s*절?/);
  if (abbrMatch) {
    const bookId = findBookIdByName(abbrMatch[1]);
    if (bookId !== -1) {
      const meta = BOOKS_META[bookId];
      const chapter = parseInt(abbrMatch[2], 10);
      if (chapter >= 1 && chapter <= meta.chapters) {
        return {
          bookId,
          chapter,
          verse: abbrMatch[3] ? Math.max(1, parseInt(abbrMatch[3], 10)) : 1,
          hasExplicitVerse: Boolean(abbrMatch[3]),
          source: 'voice-regex',
        };
      }
    }
  }

  return null;
}

/**
 * Search locally loaded Bible text for a spoken phrase (at least 5 Korean chars).
 */
export function findSpokenPhraseInLocalBible(bibleData, transcript) {
  if (!bibleData) return null;
  const cleaned = String(transcript || '')
    .replace(/(찾아줘|열어줘|보여줘|읽어줘|이동해줘|말씀|구절)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length < 5) return null;

  const compactQuery = cleaned.replace(/\s+/g, '');
  for (let bIdx = 0; bIdx < bibleData.length; bIdx += 1) {
    const chapters = bibleData[bIdx]?.chapters || [];
    for (let cIdx = 0; cIdx < chapters.length; cIdx += 1) {
      const verses = chapters[cIdx] || [];
      for (let vIdx = 0; vIdx < verses.length; vIdx += 1) {
        const vText = verses[vIdx];
        if (!vText) continue;
        if (vText.includes(cleaned) || vText.replace(/\s+/g, '').includes(compactQuery)) {
          return {
            bookId: bIdx,
            chapter: cIdx + 1,
            verse: vIdx + 1,
            hasExplicitVerse: true,
            source: 'local-phrase',
          };
        }
      }
    }
  }
  return null;
}

/**
 * Ask Gemini AI to resolve natural-language speech (e.g. "다윗과 골리앗 이야기", "산상수훈 팔복")
 * into an exact canonical { bookId, chapter, verse, reason }.
 */
export async function resolveVoiceWithGemini({
  apiKey,
  model = 'gemini-3.5-flash-lite',
  transcript,
}) {
  const cleanKey = String(apiKey || '').replace(/\s+/g, '');
  if (!cleanKey) return null;

  const prompt = [
    '사용자가 음성으로 말한 성경 구절 요청을 가장 정확한 한국어 개역개정 성경 66권의 위치로 변환해 주세요.',
    '반드시 아래 JSON 형식만 출력하고 다른 텍스트는 출력하지 마세요:',
    '{"book":"요한복음","chapter":3,"verse":16,"reason":"하나님의 사랑 구절"}',
    '성경 구절을 특정할 수 없으면 {"book":"","chapter":0,"verse":0,"reason":""}를 출력하세요.',
    `사용자 음성: "${transcript}"`,
  ].join('\n');

  const body = JSON.stringify({
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 0.1,
      maxOutputTokens: 200,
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
    throw new Error(`Gemini 음성 분석 실패 (HTTP ${res.status})`);
  }

  const data = await res.json();
  const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
  const jsonMatch = rawText.match(/\{[\s\S]*\}/);
  if (!jsonMatch) return null;

  const obj = JSON.parse(jsonMatch[0]);
  const bookId = findBookIdByName(obj.book);
  if (bookId === -1) return null;

  const meta = BOOKS_META[bookId];
  const chapter = Math.max(1, Math.min(meta.chapters, parseInt(obj.chapter, 10) || 1));
  const verse = Math.max(1, parseInt(obj.verse, 10) || 1);

  return {
    bookId,
    chapter,
    verse,
    hasExplicitVerse: Boolean(obj.verse),
    reason: obj.reason || '',
    source: 'gemini-ai',
  };
}
