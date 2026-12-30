/* Public-Domain Passage Range Parser & Daily Custom Passage Storage
   - Parses flexible Korean/English Bible references across all 66 books (e.g. "시 23:1-6", "고후 10:12-18").
   - Stores today's selected passage locally in browser storage. */

import { BOOKS_META, findBookIdByName } from '../data/booksMeta.js';

const TODAY_CUSTOM_PASSAGE_KEY = 'medpub_today_custom_passage_v1';

export function getLocalDateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parsePassageRange(input, maxVerseFallback = 176) {
  const raw = String(input || '')
    .replace(/\u00a0/g, ' ')
    .trim();
  if (!raw) return null;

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

  const maxV = Math.max(1, Number(maxVerseFallback) || 176);
  let startVerse = 1;
  let endVerse = Math.min(maxV, 12);

  if (rawStartV) {
    startVerse = Math.max(1, Math.min(maxV, Number.parseInt(rawStartV, 10) || 1));
    if (rawEndV) {
      endVerse = Math.max(startVerse, Math.min(maxV, Number.parseInt(rawEndV, 10) || startVerse));
    } else {
      endVerse = startVerse;
    }
  }

  return { bookId, chapter, startVerse, endVerse };
}

export function createCustomMeditationPassage({
  bookId,
  chapter,
  startVerse,
  endVerse,
  title = '',
  theme = '함께 묵상 본문',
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

export function loadTodayCustomPassage(dateKey = getLocalDateKey()) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(TODAY_CUSTOM_PASSAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.dateKey === dateKey && parsed?.passage) {
      return parsed.passage;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveTodayCustomPassage(passage, dateKey = getLocalDateKey()) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    if (!passage) {
      window.localStorage.removeItem(TODAY_CUSTOM_PASSAGE_KEY);
    } else {
      window.localStorage.setItem(
        TODAY_CUSTOM_PASSAGE_KEY,
        JSON.stringify({ dateKey, passage })
      );
    }
  } catch {
    // Ignore storage quota errors
  }
}
