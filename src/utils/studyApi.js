/* Public-domain English (WEB/KJV), Original Hebrew (WLCa) & Greek (SBLGNT),
   BDB/Thayer/Strong's Lexicon client (via CORS-enabled bolls.life API),
   and direct browser Google Gemini AI Bible Study client. */

const chapterCache = new Map();
const dictCache = new Map();

const STUDY_BUNDLE_CACHE_KEY = 'bible_study_bundle_cache_v1';
const STRONG_DICT_CACHE_KEY = 'bible_strong_dict_cache_v1';
const AI_STUDY_CACHE_KEY = 'bible_ai_study_cache_v1';

function readLruStore(storageKey) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return {};
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeLruEntry(storageKey, entryKey, value, maxEntries = 60) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const store = readLruStore(storageKey);
    delete store[entryKey];
    store[entryKey] = { data: value, ts: Date.now() };
    const keys = Object.keys(store);
    if (keys.length > maxEntries) {
      keys
        .sort((a, b) => (store[a]?.ts || 0) - (store[b]?.ts || 0))
        .slice(0, keys.length - maxEntries)
        .forEach((k) => {
          delete store[k];
        });
    }
    window.localStorage.setItem(storageKey, JSON.stringify(store));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadCachedAiStudyMessages(verseKey) {
  if (!verseKey) return [];
  const store = readLruStore(AI_STUDY_CACHE_KEY);
  const entry = store[verseKey]?.data;
  return Array.isArray(entry) ? entry : [];
}

export function saveCachedAiStudyMessages(verseKey, messages) {
  if (!verseKey || !Array.isArray(messages) || messages.length === 0) return;
  writeLruEntry(AI_STUDY_CACHE_KEY, verseKey, messages.slice(-24), 60);
}

function stripHtmlTags(str) {
  return String(str || '')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Strip Strong's <S>...</S>, morph <m>...</m>, and HTML tags to produce clean reading text.
 */
export function cleanBibleMarkup(rawText) {
  return String(rawText || '')
    .replace(/<S>\d+<\/S>/gi, '')
    .replace(/<m>[^<]*<\/m>/gi, '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+([.,;:!?])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Translate common Robinson Greek morphology tags (e.g. V-IAI-3S, N-NSF) into concise Korean grammar labels.
 */
export function translateMorphToKorean(morph) {
  if (!morph) return '';
  const code = String(morph).trim().toUpperCase();
  const parts = code.split('-');
  const posMap = {
    N: '명사',
    V: '동사',
    A: '형용사',
    T: '관사',
    P: '대명사',
    R: '관계대명사',
    D: '지시대명사',
    PREP: '전치사',
    CONJ: '접속사',
    ADV: '부사',
    PRT: '불변화사',
    INJ: '감탄사',
    HEB: '히브리 음역',
    ARAM: '아람어',
  };
  const pos = posMap[parts[0]] || parts[0];
  if (parts.length === 1) return pos;

  const details = [];
  const p1 = parts[1] || '';

  if (parts[0] === 'V') {
    const tenseMap = { P: '현재', I: '미완료', F: '미래', A: '부정과거', X: '완료', Y: '대과거' };
    const voiceMap = { A: '능동태', M: '중간태', P: '수동태', E: '중/수동', D: '디포넌트', O: '수동디포넌트' };
    const moodMap = { I: '직설법', S: '가정법', O: '희구법', M: '명령법', N: '부정사', P: '분사' };
    if (tenseMap[p1[0]]) details.push(tenseMap[p1[0]]);
    if (voiceMap[p1[1]]) details.push(voiceMap[p1[1]]);
    if (moodMap[p1[2]]) details.push(moodMap[p1[2]]);
  } else if (['N', 'A', 'T', 'P', 'R', 'D'].includes(parts[0])) {
    const caseMap = { N: '주격', G: '소유격', D: '여격', A: '목적격', V: '호격' };
    const numMap = { S: '단수', P: '복수' };
    const genMap = { M: '남성', F: '여성', N: '중성' };
    if (caseMap[p1[0]]) details.push(caseMap[p1[0]]);
    if (numMap[p1[1]]) details.push(numMap[p1[1]]);
    if (genMap[p1[2]]) details.push(genMap[p1[2]]);
  }

  return details.length > 0 ? `${pos} · ${details.join(' ')}` : `${pos} (${code})`;
}

/**
 * Parse a tagged Hebrew (WLCa) or Greek (SBLGNT) verse string into interactive word tokens.
 */
export function parseOriginalVerseTokens(rawText, testament) {
  if (!rawText) return [];
  const prefix = testament === 'OT' ? 'H' : 'G';
  const rawParts = String(rawText).trim().split(/\s+/);
  const tokens = [];

  rawParts.forEach((chunk) => {
    const strongs = [];
    const sRegex = /<S>(\d+)<\/S>/gi;
    let m;
    while ((m = sRegex.exec(chunk)) !== null) {
      strongs.push(`${prefix}${m[1]}`);
    }
    const morphMatch = chunk.match(/<m>([^<]+)<\/m>/i);
    const morph = morphMatch ? morphMatch[1].trim() : '';
    const word = cleanBibleMarkup(chunk);
    if (!word && strongs.length === 0) return;

    tokens.push({
      word: word || strongs.join(' '),
      strongs,
      morph,
      morphKo: morph ? translateMorphToKorean(morph) : '',
    });
  });

  return tokens;
}

/**
 * Fetch an entire chapter from bolls.life (WEB, KJV, WLCa, SBLGNT) with in-memory caching.
 * Returns a Map<verseNumber, rawText>.
 */
async function fetchBollsChapter(translationCode, bookId, chapter) {
  const key = `${translationCode}:${bookId}:${chapter}`;
  if (chapterCache.has(key)) return chapterCache.get(key);

  const url = `https://bolls.life/get-text/${encodeURIComponent(translationCode)}/${bookId + 1}/${chapter}/`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`${translationCode} 본문 요청 실패 (HTTP ${res.status})`);
  }
  const rows = await res.json();
  const map = new Map();
  if (Array.isArray(rows)) {
    rows.forEach((row) => {
      if (row && typeof row.verse === 'number') {
        map.set(row.verse, String(row.text || ''));
      }
    });
  }
  chapterCache.set(key, map);
  return map;
}

const ENGLISH_CHAPTER_CACHE_KEY = 'bible_english_chapter_cache_v1';

/**
 * Fetch clean English chapter map (1-indexed via Map) for inline reader overlay (BSB, WEB, KJV).
 * Automatically caches chapters in localStorage (LRU) so visited chapters also display offline.
 */
export async function fetchEnglishChapterMap(version, bookId, chapter) {
  const code = String(version || '').trim();
  const cacheKey = `${code}:${bookId}:${chapter}`;
  const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;

  const persistedRows = readLruStore(ENGLISH_CHAPTER_CACHE_KEY)[cacheKey]?.data || null;
  if (isOffline && Array.isArray(persistedRows)) {
    const offlineMap = new Map();
    persistedRows.forEach((txt, idx) => {
      if (txt) offlineMap.set(idx + 1, txt);
    });
    return offlineMap;
  }

  try {
    const rawMap = await fetchBollsChapter(code, bookId, chapter);
    const cleaned = new Map();
    let maxVerse = 0;
    rawMap.forEach((raw, vNum) => {
      const txt = cleanBibleMarkup(raw);
      cleaned.set(vNum, txt);
      if (vNum > maxVerse) maxVerse = vNum;
    });
    if (maxVerse > 0) {
      const compact = Array.from({ length: maxVerse }, (_, i) => cleaned.get(i + 1) || '');
      writeLruEntry(ENGLISH_CHAPTER_CACHE_KEY, cacheKey, compact, 50);
    }
    return cleaned;
  } catch (err) {
    if (Array.isArray(persistedRows)) {
      const fallbackMap = new Map();
      persistedRows.forEach((txt, idx) => {
        if (txt) fallbackMap.set(idx + 1, txt);
      });
      return fallbackMap;
    }
    throw err;
  }
}

/**
 * Fetch full study bundle for a single verse: English WEB, English KJV, and Original Hebrew (WLCa) or Greek (SBLGNT).
 */
export async function fetchVerseStudyBundle(bookId, chapter, verse) {
  const testament = bookId < 39 ? 'OT' : 'NT';
  const originalCode = testament === 'OT' ? 'WLCa' : 'SBLGNT';
  const bundleKey = `${bookId}:${chapter}:${verse}`;
  const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;

  const cachedStore = readLruStore(STUDY_BUNDLE_CACHE_KEY);
  const cachedBundle = cachedStore[bundleKey]?.data || null;
  if (isOffline && cachedBundle) {
    return { ...cachedBundle, fromOfflineCache: true };
  }

  const [webMap, kjvMap, origMap] = await Promise.all([
    fetchBollsChapter('WEB', bookId, chapter).catch(() => new Map()),
    fetchBollsChapter('KJV', bookId, chapter).catch(() => new Map()),
    fetchBollsChapter(originalCode, bookId, chapter).catch(() => new Map()),
  ]);

  const rawOrig = origMap.get(verse) || '';
  const webText = cleanBibleMarkup(webMap.get(verse) || '');
  const kjvText = cleanBibleMarkup(kjvMap.get(verse) || '');

  if (!rawOrig && !webText && !kjvText && cachedBundle) {
    return { ...cachedBundle, fromOfflineCache: true };
  }

  const tokens = parseOriginalVerseTokens(rawOrig, testament);
  const result = {
    testament,
    originalLangLabel: testament === 'OT' ? '히브리어 (WLC)' : '헬라어 (SBLGNT)',
    webText,
    kjvText,
    originalPlain: cleanBibleMarkup(rawOrig),
    tokens,
  };

  if (webText || kjvText || rawOrig) {
    writeLruEntry(STUDY_BUNDLE_CACHE_KEY, bundleKey, result, 80);
  }
  return result;
}

/**
 * Parse BDBT HTML dictionary response from bolls.life safely into structured plain-text fields.
 */
function parseBdbtDefinitionHtml(code, html) {
  const str = String(html || '');
  const extractAfter = (labelRegex) => {
    const m = str.match(labelRegex);
    return m ? stripHtmlTags(m[1]) : '';
  };

  const original = extractAfter(/Original:\s*<b>([\s\S]*?)<\/b>/i);
  const transliteration = extractAfter(/Transliteration:\s*<b>([\s\S]*?)<\/b>/i);
  const phonetic = extractAfter(/Phonetic:\s*<b>([\s\S]*?)<\/b>/i);
  const partOfSpeech = extractAfter(/Part\(s\) of speech:\s*([^<]+)/i);
  const origin = extractAfter(/Origin:\s*([\s\S]*?)(?:<p|<br|$)/i);
  const strongsSummary = extractAfter(/Strongs?:\s*([\s\S]*?)(?:<p\s*\/>|$)/i);

  // Extract list items or numbered definitions cleanly
  const definitions = [];
  const liMatches = [...str.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)];
  if (liMatches.length > 0) {
    liMatches.forEach((m) => {
      // Remove nested <ol> to keep leaf entries crisp
      const cleaned = stripHtmlTags(m[1].replace(/<ol[\s\S]*?<\/ol>/gi, ''));
      if (cleaned && cleaned.length > 1) definitions.push(cleaned);
    });
  } else {
    const pMatches = [...str.matchAll(/<p[^>]*>\s*<b>\d+\.<\/b>([\s\S]*?)<\/p>/gi)];
    pMatches.forEach((m) => {
      const cleaned = stripHtmlTags(m[1]);
      if (cleaned) definitions.push(cleaned);
    });
  }

  return {
    code,
    original,
    transliteration,
    phonetic,
    partOfSpeech,
    origin,
    definitions: definitions.slice(0, 12),
    strongsSummary,
    fallbackText: definitions.length === 0 && !strongsSummary ? stripHtmlTags(str) : '',
  };
}

/**
 * Fetch Strong's Hebrew (H...) or Greek (G...) lexicon entry from bolls.life BDBT dictionary.
 */
export async function fetchStrongDefinition(strongCode) {
  const code = String(strongCode || '').trim().toUpperCase();
  if (!code) throw new Error('유효한 스트롱 번호가 아닙니다.');
  if (dictCache.has(code)) return dictCache.get(code);

  const persisted = readLruStore(STRONG_DICT_CACHE_KEY)[code]?.data || null;
  if (persisted && typeof navigator !== 'undefined' && navigator.onLine === false) {
    dictCache.set(code, persisted);
    return persisted;
  }

  try {
    const url = `https://bolls.life/dictionary-definition/BDBT/${encodeURIComponent(code)}/`;
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`원어 사전 조회 실패 (HTTP ${res.status})`);
    }
    const rows = await res.json();
    const entry = Array.isArray(rows)
      ? rows.find((r) => String(r.topic || '').toUpperCase() === code) || rows[0]
      : null;

    if (!entry || !entry.definition) {
      throw new Error(`${code}에 대한 원어 사전 항목을 찾지 못했습니다.`);
    }

    const parsed = parseBdbtDefinitionHtml(code, entry.definition);
    dictCache.set(code, parsed);
    writeLruEntry(STRONG_DICT_CACHE_KEY, code, parsed, 100);
    return parsed;
  } catch (err) {
    if (persisted) {
      dictCache.set(code, persisted);
      return persisted;
    }
    throw err;
  }
}

const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';

async function postGeminiGenerate(apiKey, model, payload) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  return fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

/**
 * Call Google Gemini API directly from the browser using the user's own Google AI Studio API key.
 */
export async function askGeminiBibleStudy({
  apiKey,
  model = DEFAULT_GEMINI_MODEL,
  verseContext,
  history = [],
  userPrompt,
}) {
  const cleanKey = String(apiKey || '').replace(/\s+/g, '');
  if (!cleanKey) {
    throw new Error('Google AI Studio에서 발급받은 Gemini API 키를 먼저 입력해 주세요.');
  }

  const systemText = [
    '당신은 한국어 성경 연구를 돕는 따뜻하고 학술적으로 정확한 성경 원어·주해 도우미입니다.',
    '답변은 반드시 자연스러운 한국어로 작성하며, 가독성 좋게 짧은 소제목과 글머리 기호로 정리해 주세요.',
    '히브리어·헬라어 단어를 설명할 때는 원어 표기, 한글 발음(음역), 스트롱 번호, 문법적 뉘앙스, 문맥상 의미를 쉽게 풀어 설명하세요.',
    '아래 제공된 본문과 원어 데이터를 우선 참고하되, 확실하지 않은 내용은 추측하지 말고 신중하게 설명하세요.',
    '',
    '[현재 연구 중인 구절 정보]',
    `- 성경 주소: ${verseContext.ref}`,
    verseContext.korean ? `- 한국어(${verseContext.koreanName}): ${verseContext.korean}` : '',
    verseContext.web ? `- 영어(WEB): ${verseContext.web}` : '',
    verseContext.kjv ? `- 영어(KJV): ${verseContext.kjv}` : '',
    verseContext.originalPlain
      ? `- 원어(${verseContext.originalLangLabel}): ${verseContext.originalPlain}`
      : '',
    verseContext.strongsList?.length
      ? `- 주요 원어 단어(Strong's): ${verseContext.strongsList.join(', ')}`
      : '',
  ]
    .filter(Boolean)
    .join('\n');

  const contents = [
    ...history.map((msg) => ({
      role: msg.role === 'model' ? 'model' : 'user',
      parts: [{ text: msg.text }],
    })),
    {
      role: 'user',
      parts: [{ text: userPrompt }],
    },
  ];

  const payload = {
    systemInstruction: { parts: [{ text: systemText }] },
    contents,
    generationConfig: {
      temperature: 0.45,
      maxOutputTokens: 2048,
    },
  };

  let activeModel = model || DEFAULT_GEMINI_MODEL;
  let res = await postGeminiGenerate(cleanKey, activeModel, payload);

  // Auto-fallback to gemini-3.5-flash-lite if a saved/selected model returns 404 (deprecated/unavailable)
  if (res.status === 404 && activeModel !== DEFAULT_GEMINI_MODEL) {
    activeModel = DEFAULT_GEMINI_MODEL;
    res = await postGeminiGenerate(cleanKey, activeModel, payload);
  }

  if (!res.ok) {
    const errJson = await res.json().catch(() => null);
    const apiErrMsg = errJson?.error?.message || '';
    if (res.status === 400 && /API key/i.test(apiErrMsg)) {
      throw new Error('Gemini API 키가 올바르지 않습니다. Google AI Studio에서 키를 다시 확인해 주세요.');
    }
    if (res.status === 403) {
      throw new Error('Gemini API 키 권한이 거부되었습니다. 키 설정 및 활성 상태를 확인해 주세요.');
    }
    if (res.status === 429) {
      throw new Error('Gemini API 무료 요청 한도에 잠시 도달했습니다. 잠시 후 다시 시도해 주세요.');
    }
    throw new Error(`Gemini AI 요청 실패 (HTTP ${res.status})${apiErrMsg ? `: ${apiErrMsg}` : ''}`);
  }

  const data = await res.json();
  const text =
    data?.candidates?.[0]?.content?.parts
      ?.map((p) => p.text || '')
      .join('')
      .trim() || '';

  if (!text) {
    throw new Error('Gemini AI로부터 응답 텍스트를 받지 못했습니다. 질문을 조금 바꿔 다시 시도해 주세요.');
  }

  return text;
}
