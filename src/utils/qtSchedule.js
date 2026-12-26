/* Personal QT Schedule Sync (GitHub JSON/CSV/TXT or Local File) + Flexible Passage Range Parser:
   - Lets users follow Sarang Church's "날마다 솟는 샘물" (or any church QT schedule) by
     storing ONLY date -> Bible reference mappings (e.g. "2026-12-26": "고후 10:12-18")
     in their own GitHub repo or local file, cached in localStorage for 100% offline use.
   - Never bundles or scrapes copyrighted devotional texts. */

import { BOOKS_META, findBookIdByName } from '../data/booksMeta.js';

const QT_SCHEDULE_CONFIG_KEY = 'bible_qt_schedule_config_v1';
const QT_SCHEDULE_DATA_KEY = 'bible_qt_schedule_data_v1';
const TODAY_CUSTOM_PASSAGE_KEY = 'bible_meditation_today_custom_v1';

export function getLocalDateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Parse a flexible Korean or English Bible passage range:
 * Examples:
 * - "고후 10:12-18"
 * - "고린도후서 10장 12~18절"
 * - "시편 23:1-6"
 * - "요 3:16"
 * - "창 1장"
 */
export function parsePassageRange(input, bibleData = null) {
  const raw = String(input || '')
    .replace(/\u00a0/g, ' ')
    .trim();
  if (!raw) return null;

  // Match: <book> <chapter> (장|편)? ([:.\s]+ <startVerse> ([-~–—] <endVerse>)? 절?)?
  const match = raw.match(
    /^((?:[1-3]\s*)?[가-힣a-zA-Z]+(?:\s+[a-zA-Z]+)*)\s*(\d+)\s*(?:장|편)?(?:\s*[:.\s]\s*(\d+)\s*(?:절)?(?:\s*[-~–—]\s*(\d+)\s*(?:절)?)?)?$/
  );
  if (!match) return null;

  const [, rawBook, rawChap, rawStartV, rawEndV] = match;
  const bookId = findBookIdByName(rawBook);
  if (bookId === -1) return null;

  const meta = BOOKS_META[bookId];
  const chapter = Number.parseInt(rawChap, 10);
  if (Number.isNaN(chapter) || chapter < 1 || chapter > meta.chapters) return null;

  const chapVerses = bibleData?.[bookId]?.chapters?.[chapter - 1];
  const maxVerseInChap = Array.isArray(chapVerses) && chapVerses.length > 0 ? chapVerses.length : 176;

  let startVerse = 1;
  let endVerse = Math.min(maxVerseInChap, 10);

  if (rawStartV) {
    startVerse = Math.max(1, Math.min(maxVerseInChap, Number.parseInt(rawStartV, 10) || 1));
    if (rawEndV) {
      endVerse = Math.max(startVerse, Math.min(maxVerseInChap, Number.parseInt(rawEndV, 10) || startVerse));
    } else {
      endVerse = startVerse;
    }
  } else if (Array.isArray(chapVerses) && chapVerses.length > 0) {
    endVerse = chapVerses.length;
  }

  return {
    bookId,
    chapter,
    startVerse,
    endVerse,
  };
}

/**
 * Build a complete meditation passage record from any custom book/chapter/verse range.
 */
export function createCustomMeditationPassage({
  bookId,
  chapter,
  startVerse,
  endVerse,
  title = '',
  theme = '오늘의 QT 본문',
  sourceLabel = '직접 지정 본문',
}) {
  const meta = BOOKS_META[bookId];
  const refLabel = meta
    ? startVerse === endVerse
      ? `${meta.name} ${chapter}:${startVerse}`
      : `${meta.name} ${chapter}:${startVerse}-${endVerse}`
    : '';
  return {
    id: `custom-${bookId}-${chapter}-${startVerse}-${endVerse}`,
    bookId,
    chapter,
    startVerse,
    endVerse,
    theme,
    sourceLabel,
    title: title || `${refLabel} 말씀 묵상`,
    context: `${refLabel} 본문은 오늘 하나님께서 우리에게 들려주시는 살아 있는 말씀입니다. 본문의 앞뒤 문맥과 반복되는 단어, 그리고 하나님이 어떤 분으로 드러나시는지 차분히 살피며 읽어 보세요.`,
    godsWill: `하나님은 ${refLabel} 말씀을 통해 우리의 생각을 새롭게 하시고, 오늘의 구체적인 삶 속에서 주님의 뜻과 성품을 드러내기를 원하십니다. 본문 속에서 명령하시는 것, 약속하시는 것, 그리고 위로하시는 주님의 마음을 붙잡아 보세요.`,
    questions: [
      `${refLabel} 말씀에서 오늘 내 마음에 가장 깊이 머문 단어나 구절은 무엇인가요?`,
      '이 본문이 보여 주는 하나님은 어떤 분이시며, 지금 내 상황에 어떤 뜻을 전하고 계실까요?',
      '오늘 하루 나의 말과 태도, 관계 속에서 이 말씀을 어떻게 작게라도 실천할 수 있을까요?',
    ],
    actionSteps: [
      `오늘 마음에 와닿은 ${refLabel}의 핵심 구절을 하루 동안 세 번 천천히 되뇌어 보세요.`,
      '오늘 마주하는 일과 만남 속에서 내 감정보다 말씀이 가르치는 온유함과 순종을 먼저 선택해 보세요.',
      '하루를 마무리하며 오늘 말씀이 내 일상에 어떻게 살아 움직였는지 짧게 감사로 기록해 보세요.',
    ],
    anchorSentence: `${refLabel} 말씀을 오늘 내 삶의 기준과 평안으로 붙잡고 걷습니다.`,
    prayer: `살아 계신 하나님, 오늘 ${refLabel} 말씀을 통해 제 영혼에 말씀해 주시니 감사합니다. 오늘 읽고 묵상한 말씀 속에서 주님의 선하신 뜻과 마음을 깊이 깨닫게 하시고, 머리에만 머물지 않고 오늘 저의 가정과 일터, 작은 말과 행동 속에 살아 움직이게 하옵소서. 예수님의 이름으로 기도합니다. 아멘.`,
  };
}

/**
 * Normalize a date string like "2026-12-26", "2026.12.26", "2026/12/26", or "12-26" into "YYYY-MM-DD".
 */
function normalizeDateKey(rawDate) {
  const s = String(rawDate || '').trim();
  const full = s.match(/^(\d{4})[./-](\d{1,2})[./-](\d{1,2})$/);
  if (full) {
    return `${full[1]}-${full[2].padStart(2, '0')}-${full[3].padStart(2, '0')}`;
  }
  const md = s.match(/^(\d{1,2})[./-](\d{1,2})$/);
  if (md) {
    const year = new Date().getFullYear();
    return `${year}-${md[1].padStart(2, '0')}-${md[2].padStart(2, '0')}`;
  }
  return '';
}

/**
 * Parse a QT schedule from JSON object, JSON array, or CSV/plain-text lines.
 * Returns `{ entries: { "YYYY-MM-DD": { ref, title } }, count }`.
 */
export function parseQtScheduleText(rawText) {
  const text = String(rawText || '').trim();
  if (!text) return { entries: {}, count: 0 };

  const entries = {};

  // Try JSON first
  if (text.startsWith('{') || text.startsWith('[')) {
    try {
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed)) {
        parsed.forEach((row) => {
          if (!row || typeof row !== 'object') return;
          const dateKey = normalizeDateKey(row.date || row.day || row.dt);
          const ref = String(row.ref || row.passage || row.verse || '').trim();
          const title = String(row.title || row.theme || '').trim();
          if (dateKey && ref && parsePassageRange(ref)) {
            entries[dateKey] = { ref, title };
          }
        });
      } else if (parsed && typeof parsed === 'object') {
        const sourceObj =
          parsed.schedule && typeof parsed.schedule === 'object' ? parsed.schedule : parsed;
        Object.entries(sourceObj).forEach(([k, val]) => {
          const dateKey = normalizeDateKey(k);
          if (!dateKey) return;
          if (typeof val === 'string') {
            const ref = val.trim();
            if (ref && parsePassageRange(ref)) {
              entries[dateKey] = { ref, title: '' };
            }
          } else if (val && typeof val === 'object') {
            const ref = String(val.ref || val.passage || val.verse || '').trim();
            const title = String(val.title || val.theme || '').trim();
            if (ref && parsePassageRange(ref)) {
              entries[dateKey] = { ref, title };
            }
          }
        });
      }
      return { entries, count: Object.keys(entries).length };
    } catch {
      // Fall through to line-based CSV/TXT parser
    }
  }

  // Line-based CSV / TSV / pipe format: "2026-12-26, 고후 10:12-18, 참된 자랑"
  text.split(/\r?\n/).forEach((line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('//')) return;
    const parts = trimmed.split(/[,|\t]/).map((p) => p.trim());
    if (parts.length < 2) return;
    const dateKey = normalizeDateKey(parts[0]);
    const ref = parts[1];
    const title = parts[2] || '';
    if (dateKey && ref && parsePassageRange(ref)) {
      entries[dateKey] = { ref, title };
    }
  });

  return { entries, count: Object.keys(entries).length };
}

export function loadQtScheduleConfig() {
  try {
    const raw = window.localStorage.getItem(QT_SCHEDULE_CONFIG_KEY);
    if (!raw) {
      return { owner: 'everserene', repo: 'script', branch: 'main', path: 'qt_schedule.json', token: '' };
    }
    const parsed = JSON.parse(raw);
    return {
      owner: parsed.owner || 'everserene',
      repo: parsed.repo || 'script',
      branch: parsed.branch || 'main',
      path: parsed.path || 'qt_schedule.json',
      token: parsed.token || '',
    };
  } catch {
    return { owner: 'everserene', repo: 'script', branch: 'main', path: 'qt_schedule.json', token: '' };
  }
}

export function saveQtScheduleConfig(cfg) {
  try {
    window.localStorage.setItem(QT_SCHEDULE_CONFIG_KEY, JSON.stringify(cfg));
  } catch {
    // Ignore
  }
}

export function loadCachedQtSchedule() {
  try {
    const raw = window.localStorage.getItem(QT_SCHEDULE_DATA_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && parsed.entries ? parsed : null;
  } catch {
    return null;
  }
}

export function saveCachedQtSchedule(schedulePayload) {
  try {
    if (!schedulePayload) {
      window.localStorage.removeItem(QT_SCHEDULE_DATA_KEY);
      return;
    }
    window.localStorage.setItem(QT_SCHEDULE_DATA_KEY, JSON.stringify(schedulePayload));
  } catch {
    // Ignore
  }
}

export function loadTodayCustomPassage(dateKey = getLocalDateKey()) {
  try {
    const raw = window.localStorage.getItem(TODAY_CUSTOM_PASSAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.dateKey === dateKey && parsed.passage) {
      return parsed.passage;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveTodayCustomPassage(passage, dateKey = getLocalDateKey()) {
  try {
    if (!passage) {
      window.localStorage.removeItem(TODAY_CUSTOM_PASSAGE_KEY);
      return;
    }
    window.localStorage.setItem(
      TODAY_CUSTOM_PASSAGE_KEY,
      JSON.stringify({ dateKey, passage })
    );
  } catch {
    // Ignore
  }
}

/**
 * Fetch QT schedule file directly from user's GitHub repository (public or private with PAT).
 */
export async function fetchQtScheduleFromGithub({ owner, repo, branch = 'main', path, token = '' }) {
  const cleanOwner = String(owner || '').trim();
  const cleanRepo = String(repo || '').trim();
  const cleanBranch = String(branch || 'main').trim();
  const cleanPath = String(path || '')
    .trim()
    .replace(/^\/+/, '');
  const cleanToken = String(token || '').replace(/\s+/g, '');

  if (!cleanOwner || !cleanRepo || !cleanPath) {
    throw new Error('GitHub 소유자, 저장소 이름, 파일 경로를 모두 입력해 주세요.');
  }

  const encodedPath = cleanPath
    .split('/')
    .filter(Boolean)
    .map(encodeURIComponent)
    .join('/');
  const url = `https://api.github.com/repos/${encodeURIComponent(cleanOwner)}/${encodeURIComponent(cleanRepo)}/contents/${encodedPath}?ref=${encodeURIComponent(cleanBranch)}`;

  const headers = {
    Accept: 'application/vnd.github.raw+json',
  };
  if (cleanToken) {
    headers.Authorization = `Bearer ${cleanToken}`;
  }

  const res = await fetch(url, { headers });
  if (!res.ok) {
    if (res.status === 404) {
      throw new Error(
        `저장소(${cleanOwner}/${cleanRepo})에서 '${cleanPath}' 파일을 찾지 못했습니다. 비공개 저장소라면 GitHub 토큰(Contents: Read-only)을 입력해 주세요.`
      );
    }
    if (res.status === 401 || res.status === 403) {
      throw new Error('GitHub 인증에 실패했습니다. 토큰 권한(Contents: Read-only)을 확인해 주세요.');
    }
    throw new Error(`GitHub 일정표 불러오기 실패 (HTTP ${res.status})`);
  }

  const rawText = await res.text();
  const { entries, count } = parseQtScheduleText(rawText);
  if (count === 0) {
    throw new Error(
      '파일에서 유효한 날짜·본문 항목을 찾지 못했습니다. 예: {"2026-12-26": "고후 10:12-18"}'
    );
  }

  const payload = {
    source: `${cleanOwner}/${cleanRepo}/${cleanPath}`,
    syncedAt: Date.now(),
    count,
    entries,
  };
  saveQtScheduleConfig({
    owner: cleanOwner,
    repo: cleanRepo,
    branch: cleanBranch,
    path: cleanPath,
    token: cleanToken,
  });
  saveCachedQtSchedule(payload);
  return payload;
}

export const SAMPLE_QT_SCHEDULE_JSON = JSON.stringify(
  {
    '2026-12-26': { ref: '고후 10:12-18', title: '주 안에서 자랑하는 삶' },
    '2026-12-27': { ref: '시 23:1-6', title: '선한 목자의 인도하심' },
    '2026-12-28': { ref: '빌 4:4-7', title: '염려를 기도로 바꾸는 평강' },
  },
  null,
  2
);
