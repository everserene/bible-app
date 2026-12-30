/* 100% Copyright-Free / Public-Domain Scripture & Group Meditation Sharing Module
   - Korean: 개역한글 (1910/1961 Public Domain, eBible.org / Free Use Bible API bible.helloao.org)
   - English (optional parallel): BSB (CC0), WEB (Public Domain), KJV (Public Domain)
   - Zero API key required, CORS-enabled, offline-seeded for all 12 daily meditation chapters + localStorage LRU cache. */

import { BOOKS_META } from '../data/booksMeta.js';
import { PUBLIC_DOMAIN_CHAPTER_SEED } from '../data/publicDomainMeditationSeed.js';

export const USFM_BOOK_CODES = [
  'GEN', 'EXO', 'LEV', 'NUM', 'DEU', 'JOS', 'JDG', 'RUT', '1SA', '2SA',
  '1KI', '2KI', '1CH', '2CH', 'EZR', 'NEH', 'EST', 'JOB', 'PSA', 'PRO',
  'ECC', 'SNG', 'ISA', 'JER', 'LAM', 'EZK', 'DAN', 'HOS', 'JOL', 'AMO',
  'OBA', 'JON', 'MIC', 'NAM', 'HAB', 'ZEP', 'HAG', 'ZEC', 'MAL',
  'MAT', 'MRK', 'LUK', 'JHN', 'ACT', 'ROM', '1CO', '2CO', 'GAL', 'EPH',
  'PHP', 'COL', '1TH', '2TH', '1TI', '2TI', 'TIT', 'PHM', 'HEB', 'JAS',
  '1PE', '2PE', '1JN', '2JN', '3JN', 'JUD', 'REV',
];

export const PUBLIC_DOMAIN_TRANSLATIONS = [
  {
    id: 'kor_old',
    name: '개역한글 (퍼블릭 도메인)',
    shortName: '개역한글',
    lang: 'ko',
    license: 'Public Domain (저작권 보호기간 만료 · Free Use Bible API / eBible.org)',
  },
  {
    id: 'BSB',
    name: 'BSB (Berean Standard Bible)',
    shortName: 'BSB',
    lang: 'en',
    license: 'CC0 1.0 Public Domain (berean.bible)',
  },
  {
    id: 'ENGWEBP',
    name: 'WEB (World English Bible)',
    shortName: 'WEB',
    lang: 'en',
    license: 'Public Domain (worldenglish.bible)',
  },
  {
    id: 'eng_kjv',
    name: 'KJV (King James Version)',
    shortName: 'KJV',
    lang: 'en',
    license: 'Public Domain (1769 Authorized Version)',
  },
];

const CACHE_KEY = 'medpub_pd_bible_cache_v1';
const memCache = new Map();

function readDiskCache() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return {};
    const raw = window.localStorage.getItem(CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeDiskCache(entryKey, map) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const store = readDiskCache();
    delete store[entryKey];
    store[entryKey] = { map, ts: Date.now() };
    const keys = Object.keys(store);
    if (keys.length > 80) {
      keys
        .sort((a, b) => (store[a]?.ts || 0) - (store[b]?.ts || 0))
        .slice(0, keys.length - 80)
        .forEach((k) => {
          delete store[k];
        });
    }
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota errors
  }
}

function parseHelloaoChapter(json) {
  const map = {};
  for (const item of json?.chapter?.content || []) {
    if (item?.type === 'verse' && item.number) {
      const parts = [];
      for (const c of item.content || []) {
        if (typeof c === 'string') {
          parts.push(c);
        } else if (c && typeof c.text === 'string') {
          parts.push(c.text);
        }
      }
      const clean = parts.join(' ').replace(/\s+/g, ' ').trim();
      if (clean) {
        map[item.number] = clean;
      }
    }
  }
  return map;
}

export function getSeededPublicDomainChapter(translationId, bookId, chapter) {
  const seedKey = `${bookId}:${chapter}`;
  const seeded = PUBLIC_DOMAIN_CHAPTER_SEED[seedKey]?.[translationId];
  return seeded && Object.keys(seeded).length > 0 ? seeded : null;
}

/**
 * Fetches a full chapter verse map { [verseNum]: text } from 100% public-domain sources.
 * Uses pre-bundled offline seed first, then localStorage cache, then bible.helloao.org Free Use Bible API.
 */
export async function fetchPublicDomainChapter(translationId, bookId, chapter, signal = null) {
  const safeTrans = PUBLIC_DOMAIN_TRANSLATIONS.some((t) => t.id === translationId)
    ? translationId
    : 'kor_old';
  const code = USFM_BOOK_CODES[bookId];
  if (!code || !chapter || chapter < 1) return {};

  const cacheKey = `${safeTrans}:${bookId}:${chapter}`;
  if (memCache.has(cacheKey)) {
    return memCache.get(cacheKey);
  }

  const seeded = getSeededPublicDomainChapter(safeTrans, bookId, chapter);
  if (seeded) {
    memCache.set(cacheKey, seeded);
    return seeded;
  }

  const disk = readDiskCache();
  if (disk[cacheKey]?.map && Object.keys(disk[cacheKey].map).length > 0) {
    memCache.set(cacheKey, disk[cacheKey].map);
    return disk[cacheKey].map;
  }

  const url = `https://bible.helloao.org/api/${encodeURIComponent(safeTrans)}/${code}/${chapter}.json`;
  const res = await fetch(url, { signal: signal || undefined });
  if (!res.ok) {
    throw new Error(`성경 본문 불러오기 실패 (HTTP ${res.status})`);
  }
  const json = await res.json();
  const map = parseHelloaoChapter(json);
  if (Object.keys(map).length > 0) {
    memCache.set(cacheKey, map);
    writeDiskCache(cacheKey, map);
  }
  return map;
}

/**
 * Builds a shareable URL so friends, family, or small groups open the EXACT same meditation passage together.
 */
export const PUBLIC_SHARE_BASE_URL = 'https://everserene.github.io/bible-app/meditation/';

export function buildGroupMeditationShareUrl({ passage, groupName = '', baseUrl = '' }) {
  if (!passage) return baseUrl || PUBLIC_SHARE_BASE_URL;
  const runtimeOrigin =
    typeof window !== 'undefined' ? window.location.origin : '';
  const isPublicWeb =
    runtimeOrigin.startsWith('https://') &&
    !runtimeOrigin.includes('appassets.androidplatform.net') &&
    !runtimeOrigin.includes('localhost');
  const originUrl =
    baseUrl ||
    (isPublicWeb
      ? `${window.location.origin}${window.location.pathname}`
      : PUBLIC_SHARE_BASE_URL);
  const params = new URLSearchParams();
  if (passage.id && !String(passage.id).startsWith('custom-')) {
    params.set('pid', String(passage.id));
  }
  params.set('b', String(passage.bookId));
  params.set('c', String(passage.chapter));
  params.set('s', String(passage.startVerse));
  params.set('e', String(passage.endVerse));
  const cleanGroup = String(groupName || '').trim().slice(0, 32);
  if (cleanGroup) {
    params.set('g', cleanGroup);
  }
  return `${originUrl}?${params.toString()}`;
}

/**
 * Parses shared group meditation parameters from URL query string.
 */
export function parseGroupMeditationUrlParams(searchStr) {
  try {
    const params = new URLSearchParams(searchStr || '');
    const pid = params.get('pid') || '';
    const bRaw = params.get('b');
    const cRaw = params.get('c');
    const sRaw = params.get('s');
    const eRaw = params.get('e');
    const groupName = (params.get('g') || '').trim().slice(0, 32);

    if (bRaw === null && !pid) {
      return { passageParams: null, groupName };
    }
    const bookId = Number(bRaw);
    const chapter = Number(cRaw);
    const startVerse = Number(sRaw) || 1;
    const endVerse = Math.max(startVerse, Number(eRaw) || startVerse);

    if (
      bRaw !== null &&
      Number.isInteger(bookId) &&
      bookId >= 0 &&
      bookId < BOOKS_META.length &&
      Number.isInteger(chapter) &&
      chapter >= 1 &&
      chapter <= BOOKS_META[bookId].chapters
    ) {
      return {
        passageParams: { pid, bookId, chapter, startVerse, endVerse },
        groupName,
      };
    }
    if (pid) {
      return { passageParams: { pid }, groupName };
    }
    return { passageParams: null, groupName };
  } catch {
    return { passageParams: null, groupName: '' };
  }
}

/**
 * Formats a warm group sharing message for KakaoTalk / SMS / Web Share API.
 */
export function buildMeditationShareMessage({
  passageRef,
  groupName = '',
  highlightedText = '',
  anchorSentence = '',
  confession = '',
  includeConfession = false,
  prayer = '',
  shareUrl = '',
}) {
  const lines = [];
  lines.push(
    groupName
      ? `✨ [${groupName}] 오늘의 말씀 묵상 나눔 · ${passageRef}`
      : `✨ 오늘의 말씀 묵상 나눔 · ${passageRef}`
  );
  if (highlightedText) {
    lines.push('');
    lines.push(`🖍️ 마음에 새긴 말씀\n“${highlightedText}”`);
  }
  if (includeConfession && confession) {
    lines.push('');
    lines.push(`💬 나의 나눔\n${confession}`);
  }
  if (anchorSentence) {
    lines.push('');
    lines.push(`💛 오늘 품을 한 문장\n“${anchorSentence}”`);
  }
  if (prayer) {
    lines.push('');
    lines.push(`🙏 오늘의 기도\n${prayer}`);
  }
  if (shareUrl) {
    lines.push('');
    lines.push(`📖 같은 본문으로 함께 묵상하기:\n${shareUrl}`);
  }
  return lines.join('\n');
}
