/* Complete 66-book Korean Bible metadata, abbreviations, reference parser, daily verses, and 365-day reading plan */

export const BOOKS_META = [
  // 구약 (Old Testament: 0 - 38)
  { id: 0, name: '창세기', abbr: '창', testament: 'OT', category: '모세오경', chapters: 50, aliases: ['창', '창세기', 'gen', 'gn', 'genesis'] },
  { id: 1, name: '출애굽기', abbr: '출', testament: 'OT', category: '모세오경', chapters: 40, aliases: ['출', '출애굽기', '출애굽', 'ex', 'exo', 'exodus'] },
  { id: 2, name: '레위기', abbr: '레', testament: 'OT', category: '모세오경', chapters: 27, aliases: ['레', '레위기', '레위', 'lv', 'lev', 'leviticus'] },
  { id: 3, name: '민수기', abbr: '민', testament: 'OT', category: '모세오경', chapters: 36, aliases: ['민', '민수기', '민수', 'nm', 'num', 'numbers'] },
  { id: 4, name: '신명기', abbr: '신', testament: 'OT', category: '모세오경', chapters: 34, aliases: ['신', '신명기', '신명', 'dt', 'deu', 'deuteronomy'] },
  { id: 5, name: '여호수아', abbr: '수', testament: 'OT', category: '역사서', chapters: 24, aliases: ['수', '여호수아', '수아', 'js', 'jos', 'joshua'] },
  { id: 6, name: '사사기', abbr: '삿', testament: 'OT', category: '역사서', chapters: 21, aliases: ['삿', '사사기', '사사', 'jz', 'jdg', 'judges'] },
  { id: 7, name: '룻기', abbr: '룻', testament: 'OT', category: '역사서', chapters: 4, aliases: ['룻', '룻기', 'rt', 'rut', 'ruth'] },
  { id: 8, name: '사무엘상', abbr: '삼상', testament: 'OT', category: '역사서', chapters: 31, aliases: ['삼상', '사무엘상', '사상', '1sm', '1sa', '1samuel'] },
  { id: 9, name: '사무엘하', abbr: '삼하', testament: 'OT', category: '역사서', chapters: 24, aliases: ['삼하', '사무엘하', '사하', '2sm', '2sa', '2samuel'] },
  { id: 10, name: '열왕기상', abbr: '왕상', testament: 'OT', category: '역사서', chapters: 22, aliases: ['왕상', '열왕기상', '1rs', '1ki', '1kings'] },
  { id: 11, name: '열왕기하', abbr: '왕하', testament: 'OT', category: '역사서', chapters: 25, aliases: ['왕하', '열왕기하', '2rs', '2ki', '2kings'] },
  { id: 12, name: '역대상', abbr: '대상', testament: 'OT', category: '역사서', chapters: 29, aliases: ['대상', '역대상', '1cr', '1ch', '1chronicles'] },
  { id: 13, name: '역대하', abbr: '대하', testament: 'OT', category: '역사서', chapters: 36, aliases: ['대하', '역대하', '2cr', '2ch', '2chronicles'] },
  { id: 14, name: '에스라', abbr: '스', testament: 'OT', category: '역사서', chapters: 10, aliases: ['스', '에스라', 'ed', 'ezr', 'ezra'] },
  { id: 15, name: '느헤미야', abbr: '느', testament: 'OT', category: '역사서', chapters: 13, aliases: ['느', '느헤미야', '느헤미아', '느혜미야', '느혜미아', '느헤미야서', '느헤미아서', 'ne', 'neh', 'nehemiah'] },
  { id: 16, name: '에스더', abbr: '에', testament: 'OT', category: '역사서', chapters: 10, aliases: ['에', '에스더', '에스더서', 'et', 'est', 'esther'] },
  { id: 17, name: '욥기', abbr: '욥', testament: 'OT', category: '시가서', chapters: 42, aliases: ['욥', '욥기', 'jó', 'job'] },
  { id: 18, name: '시편', abbr: '시', testament: 'OT', category: '시가서', chapters: 150, aliases: ['시', '시편', 'sl', 'ps', 'psa', 'psalm', 'psalms'] },
  { id: 19, name: '잠언', abbr: '잠', testament: 'OT', category: '시가서', chapters: 31, aliases: ['잠', '잠언', 'pv', 'pro', 'proverbs'] },
  { id: 20, name: '전도서', abbr: '전', testament: 'OT', category: '시가서', chapters: 12, aliases: ['전', '전도서', 'ec', 'ecc', 'ecclesiastes'] },
  { id: 21, name: '아가', abbr: '아', testament: 'OT', category: '시가서', chapters: 8, aliases: ['아', '아가', '아가서', 'ct', 'sng', 'song'] },
  { id: 22, name: '이사야', abbr: '사', testament: 'OT', category: '대선지서', chapters: 66, aliases: ['사', '이사야', '이사아', '이사야서', '이사아서', 'is', 'isa', 'isaiah'] },
  { id: 23, name: '예레미야', abbr: '렘', testament: 'OT', category: '대선지서', chapters: 52, aliases: ['렘', '예레미야', '예레미아', '예례미야', '예례미아', '예레미야서', 'jr', 'jer', 'jeremiah'] },
  { id: 24, name: '예레미야애가', abbr: '애', testament: 'OT', category: '대선지서', chapters: 5, aliases: ['애', '애가', '예레미야애가', '예레미아애가', 'lm', 'lam', 'lamentations'] },
  { id: 25, name: '에스겔', abbr: '겔', testament: 'OT', category: '대선지서', chapters: 48, aliases: ['겔', '에스겔', '애스겔', '에스겔서', 'ez', 'ezk', 'ezekiel'] },
  { id: 26, name: '다니엘', abbr: '단', testament: 'OT', category: '대선지서', chapters: 12, aliases: ['단', '다니엘', '다니엘서', 'dn', 'dan', 'daniel'] },
  { id: 27, name: '호세아', abbr: '호', testament: 'OT', category: '소선지서', chapters: 14, aliases: ['호', '호세아', '호세야', '호세아서', 'os', 'hos', 'hosea'] },
  { id: 28, name: '요엘', abbr: '욜', testament: 'OT', category: '소선지서', chapters: 3, aliases: ['욜', '요엘', '요엘서', 'jl', 'jol', 'joel'] },
  { id: 29, name: '아모스', abbr: '암', testament: 'OT', category: '소선지서', chapters: 9, aliases: ['암', '아모스', '아모스서', 'am', 'amo', 'amos'] },
  { id: 30, name: '오바댜', abbr: '옵', testament: 'OT', category: '소선지서', chapters: 1, aliases: ['옵', '오바댜', '오바다', '오바디아', '오바댜서', 'ob', 'oba', 'obadiah'] },
  { id: 31, name: '요나', abbr: '욘', testament: 'OT', category: '소선지서', chapters: 4, aliases: ['욘', '요나', '요나서', 'jn', 'jon', 'jonah'] },
  { id: 32, name: '미가', abbr: '미', testament: 'OT', category: '소선지서', chapters: 7, aliases: ['미', '미가', '미가서', 'mq', 'mic', 'micah'] },
  { id: 33, name: '나훔', abbr: '나', testament: 'OT', category: '소선지서', chapters: 3, aliases: ['나', '나훔', '나훔서', 'na', 'nam', 'nahum'] },
  { id: 34, name: '하박국', abbr: '합', testament: 'OT', category: '소선지서', chapters: 3, aliases: ['합', '하박국', '하박국서', 'hc', 'hab', 'habakkuk'] },
  { id: 35, name: '스바냐', abbr: '습', testament: 'OT', category: '소선지서', chapters: 3, aliases: ['습', '스바냐', '스바나', '스바니아', '스바냐서', 'sf', 'zep', 'zephaniah'] },
  { id: 36, name: '학개', abbr: '학', testament: 'OT', category: '소선지서', chapters: 2, aliases: ['학', '학개', '학게', '학개서', 'ag', 'hag', 'haggai'] },
  { id: 37, name: '스가랴', abbr: '슥', testament: 'OT', category: '소선지서', chapters: 14, aliases: ['슥', '스가랴', '스가라', '스가리아', '스가랴서', 'zc', 'zec', 'zechariah'] },
  { id: 38, name: '말라기', abbr: '말', testament: 'OT', category: '소선지서', chapters: 4, aliases: ['말', '말라기', '말라기서', 'ml', 'mal', 'malachi'] },

  // 신약 (New Testament: 39 - 65)
  { id: 39, name: '마태복음', abbr: '마', testament: 'NT', category: '복음서', chapters: 28, aliases: ['마', '마태', '마테', '마태복음', '마테복음', 'mt', 'mat', 'matthew'] },
  { id: 40, name: '마가복음', abbr: '막', testament: 'NT', category: '복음서', chapters: 16, aliases: ['막', '마가', '마가복음', 'mc', 'mrk', 'mark'] },
  { id: 41, name: '누가복음', abbr: '눅', testament: 'NT', category: '복음서', chapters: 24, aliases: ['눅', '누가', '누가복음', 'lc', 'luk', 'luke'] },
  { id: 42, name: '요한복음', abbr: '요', testament: 'NT', category: '복음서', chapters: 21, aliases: ['요', '요한', '요한복음', 'jo', 'jhn', 'john'] },
  { id: 43, name: '사도행전', abbr: '행', testament: 'NT', category: '역사서', chapters: 28, aliases: ['행', '사도행전', '사도', 'atos', 'act', 'acts'] },
  { id: 44, name: '로마서', abbr: '롬', testament: 'NT', category: '바울서신', chapters: 16, aliases: ['롬', '로마', '로마서', 'rm', 'rom', 'romans'] },
  { id: 45, name: '고린도전서', abbr: '고전', testament: 'NT', category: '바울서신', chapters: 16, aliases: ['고전', '고린도전서', '고린도전', '1co', '1cor', '1corinthians'] },
  { id: 46, name: '고린도후서', abbr: '고후', testament: 'NT', category: '바울서신', chapters: 13, aliases: ['고후', '고린도후서', '고린도후', '2co', '2cor', '2corinthians'] },
  { id: 47, name: '갈라디아서', abbr: '갈', testament: 'NT', category: '바울서신', chapters: 6, aliases: ['갈', '갈라디아', '갈라디아서', '갈라디야', '갈라디야서', 'gl', 'gal', 'galatians'] },
  { id: 48, name: '에베소서', abbr: '엡', testament: 'NT', category: '바울서신', chapters: 6, aliases: ['엡', '에베소', '에베소서', '에배소', '에배소서', 'ef', 'eph', 'ephesians'] },
  { id: 49, name: '빌립보서', abbr: '빌', testament: 'NT', category: '바울서신', chapters: 4, aliases: ['빌', '빌립보', '빌립보서', 'fp', 'php', 'philippians'] },
  { id: 50, name: '골로새서', abbr: '골', testament: 'NT', category: '바울서신', chapters: 4, aliases: ['골', '골로새', '골로새서', '골로세', '골로세서', 'cl', 'col', 'colossians'] },
  { id: 51, name: '데살로니가전서', abbr: '살전', testament: 'NT', category: '바울서신', chapters: 5, aliases: ['살전', '데살로니가전서', '데살로니가전', '데살로니카전서', '1ts', '1th', '1thessalonians'] },
  { id: 52, name: '데살로니가후서', abbr: '살후', testament: 'NT', category: '바울서신', chapters: 3, aliases: ['살후', '데살로니가후서', '데살로니가후', '데살로니카후서', '2ts', '2th', '2thessalonians'] },
  { id: 53, name: '디모데전서', abbr: '딤전', testament: 'NT', category: '바울서신', chapters: 6, aliases: ['딤전', '디모데전서', '디모데전', '1tm', '1ti', '1timothy'] },
  { id: 54, name: '디모데후서', abbr: '딤후', testament: 'NT', category: '바울서신', chapters: 4, aliases: ['딤후', '디모데후서', '디모데후', '2tm', '2ti', '2timothy'] },
  { id: 55, name: '디도서', abbr: '딛', testament: 'NT', category: '바울서신', chapters: 3, aliases: ['딛', '디도', '디도서', 'tt', 'tit', 'titus'] },
  { id: 56, name: '빌레몬서', abbr: '몬', testament: 'NT', category: '바울서신', chapters: 1, aliases: ['몬', '빌레몬', '빌레몬서', '빌래몬서', 'fm', 'phm', 'philemon'] },
  { id: 57, name: '히브리서', abbr: '히', testament: 'NT', category: '공동서신', chapters: 13, aliases: ['히', '히브리', '히브리서', 'hb', 'heb', 'hebrews'] },
  { id: 58, name: '야고보서', abbr: '약', testament: 'NT', category: '공동서신', chapters: 5, aliases: ['약', '야고보', '야고보서', 'tg', 'jas', 'james'] },
  { id: 59, name: '베드로전서', abbr: '벧전', testament: 'NT', category: '공동서신', chapters: 5, aliases: ['벧전', '베드로전서', '베드로전', '베전', '1pe', '1pet', '1peter'] },
  { id: 60, name: '베드로후서', abbr: '벧후', testament: 'NT', category: '공동서신', chapters: 3, aliases: ['벧후', '베드로후서', '베드로후', '베후', '2pe', '2pet', '2peter'] },
  { id: 61, name: '요한1서', abbr: '요일', testament: 'NT', category: '공동서신', chapters: 5, aliases: ['요일', '요1', '요한1', '요한1서', '요한일서', '1jo', '1jn', '1john'] },
  { id: 62, name: '요한2서', abbr: '요이', testament: 'NT', category: '공동서신', chapters: 1, aliases: ['요이', '요2', '요한2', '요한2서', '요한이서', '2jo', '2jn', '2john'] },
  { id: 63, name: '요한3서', abbr: '요삼', testament: 'NT', category: '공동서신', chapters: 1, aliases: ['요삼', '요3', '요한3', '요한3서', '요한삼서', '3jo', '3jn', '3john'] },
  { id: 64, name: '유다서', abbr: '유', testament: 'NT', category: '공동서신', chapters: 1, aliases: ['유', '유다', '유다서', 'jd', 'jud', 'jude'] },
  { id: 65, name: '요한계시록', abbr: '계', testament: 'NT', category: '예언서', chapters: 22, aliases: ['계', '계시록', '요한계시록', 'ap', 'rev', 'revelation'] },
];

export const TOTAL_CHAPTERS = BOOKS_META.reduce((acc, b) => acc + b.chapters, 0); // 1189
export const OT_CHAPTERS = BOOKS_META.filter((b) => b.testament === 'OT').reduce((acc, b) => acc + b.chapters, 0); // 929
export const NT_CHAPTERS = BOOKS_META.filter((b) => b.testament === 'NT').reduce((acc, b) => acc + b.chapters, 0); // 260

// Build lookup map from alias -> book id (longest alias checked first when parsing prefixes)
const ALIAS_MAP = new Map();
BOOKS_META.forEach((b) => {
  b.aliases.forEach((alias) => {
    ALIAS_MAP.set(alias.toLowerCase(), b.id);
  });
});

function editDistanceAtMostOne(a, b) {
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > 1) return false;
  let i = 0;
  let j = 0;
  let diffs = 0;
  while (i < la && j < lb) {
    if (a[i] === b[j]) {
      i += 1;
      j += 1;
    } else {
      diffs += 1;
      if (diffs > 1) return false;
      if (la > lb) i += 1;
      else if (lb > la) j += 1;
      else {
        i += 1;
        j += 1;
      }
    }
  }
  if (i < la || j < lb) diffs += 1;
  return diffs <= 1;
}

export function findBookIdByName(rawName, { allowFuzzy = true } = {}) {
  if (!rawName) return -1;
  const cleaned = String(rawName).trim().toLowerCase().replace(/\s+/g, '');
  if (!cleaned) return -1;
  if (ALIAS_MAP.has(cleaned)) return ALIAS_MAP.get(cleaned);

  // Strip optional trailing "서" (e.g. "느헤미야서" -> "느헤미야", "미가서" -> "미가")
  const withoutSeo = cleaned.length >= 3 && cleaned.endsWith('서') ? cleaned.slice(0, -1) : '';
  if (withoutSeo && ALIAS_MAP.has(withoutSeo)) return ALIAS_MAP.get(withoutSeo);

  // Partial prefix match for full Korean names (at least 2 chars)
  if (cleaned.length >= 2) {
    const found = BOOKS_META.find((b) => b.name.startsWith(cleaned));
    if (found) return found.id;
  }

  // Tolerate 1-character Korean/English typos on 3+ char book names (e.g. "느헤미아" -> "느헤미야", "출에굽기" -> "출애굽기")
  if (allowFuzzy && cleaned.length >= 3) {
    const candidates = withoutSeo ? [cleaned, withoutSeo] : [cleaned];
    for (const cand of candidates) {
      if (cand.length < 3) continue;
      const fuzzyMatch = BOOKS_META.find(
        (b) =>
          b.name.length >= 3 &&
          (b.name[0] === cand[0] || b.name.slice(1) === cand.slice(1)) &&
          editDistanceAtMostOne(cand, b.name)
      );
      if (fuzzyMatch) return fuzzyMatch.id;
    }
  }

  return -1;
}

/**
 * Parse strings like "요 3:16", "요한복음 3장 16절", "느헤미아 10장", "느헤미야 10:32-34", "창1:1", "시편 23", "1 John 4:8"
 */
export function parseVerseReference(input) {
  if (!input) return null;
  const trimmed = String(input).replace(/\u00a0/g, ' ').trim();
  if (!trimmed) return null;

  // Match book prefix (including "요한1서", "요1 4:8", "요한 1서", "1 John", "느헤미아10장") + chapter + optional verse/range
  const match = trimmed.match(
    /^((?:[1-3]\s*)?[가-힣a-zA-Z]+(?:[1-3]서|[1-3](?=\s+\d)|\s+[1-3]?[가-힣a-zA-Z]+)?)\s*(\d+)\s*(?:장|편)?(?:\s*[:.\s]\s*(\d+)\s*(?:절)?(?:\s*[-~–—]\s*(\d+)\s*(?:절)?)?)?$/
  );
  if (!match) return null;

  const [, rawBook, rawChapter, rawVerse, rawEndVerse] = match;
  const bookId = findBookIdByName(rawBook, { allowFuzzy: true });
  if (bookId === -1) return null;

  const meta = BOOKS_META[bookId];
  const chapter = parseInt(rawChapter, 10);
  if (isNaN(chapter) || chapter < 1 || chapter > meta.chapters) return null;

  const verse = rawVerse ? parseInt(rawVerse, 10) : 1;
  const parsedEnd = rawEndVerse ? parseInt(rawEndVerse, 10) : null;
  return {
    bookId,
    chapter, // 1-indexed
    verse: isNaN(verse) || verse < 1 ? 1 : verse, // 1-indexed
    endVerse: parsedEnd && !isNaN(parsedEnd) && parsedEnd >= verse ? parsedEnd : null,
    hasExplicitVerse: Boolean(rawVerse),
  };
}

export function formatChapterLabel(bookId, chapter) {
  const meta = BOOKS_META[bookId];
  if (!meta) return '';
  const unit = bookId === 18 ? '편' : '장';
  return `${meta.name} ${chapter}${unit}`;
}

export function formatVerseRef(bookId, chapter, verse) {
  const meta = BOOKS_META[bookId];
  if (!meta) return '';
  return `${meta.name} ${chapter}:${verse}`;
}

export function makeVerseKey(bookId, chapter, verse) {
  return `${bookId}:${chapter}:${verse}`;
}

export function parseVerseKey(key) {
  const [b, c, v] = key.split(':').map(Number);
  return { bookId: b, chapter: c, verse: v };
}

export function makeChapterKey(bookId, chapter) {
  return `${bookId}:${chapter}`;
}

// Curated beloved daily verses across Scripture
export const DAILY_VERSES = [
  { bookId: 18, chapter: 23, verse: 1, theme: '인도하심' },
  { bookId: 42, chapter: 3, verse: 16, theme: '사랑' },
  { bookId: 49, chapter: 4, verse: 13, theme: '능력' },
  { bookId: 22, chapter: 41, verse: 10, theme: '위로' },
  { bookId: 44, chapter: 8, verse: 28, theme: '소망' },
  { bookId: 19, chapter: 3, verse: 5, theme: '신뢰' },
  { bookId: 39, chapter: 11, verse: 28, theme: '안식' },
  { bookId: 18, chapter: 119, verse: 105, theme: '말씀' },
  { bookId: 23, chapter: 29, verse: 11, theme: '소망' },
  { bookId: 49, chapter: 4, verse: 6, theme: '평안' },
  { bookId: 5, chapter: 1, verse: 9, theme: '용기' },
  { bookId: 18, chapter: 46, verse: 1, theme: '피난처' },
  { bookId: 42, chapter: 14, verse: 6, theme: '진리' },
  { bookId: 44, chapter: 12, verse: 2, theme: '변화' },
  { bookId: 45, chapter: 13, verse: 4, theme: '사랑' },
  { bookId: 19, chapter: 16, verse: 9, theme: '인도하심' },
  { bookId: 22, chapter: 40, verse: 31, theme: '새 힘' },
  { bookId: 18, chapter: 121, verse: 1, theme: '도움' },
  { bookId: 39, chapter: 6, verse: 33, theme: '우선순위' },
  { bookId: 57, chapter: 11, verse: 1, theme: '믿음' },
  { bookId: 51, chapter: 5, verse: 16, theme: '기쁨' },
  { bookId: 18, chapter: 37, verse: 4, theme: '기쁨' },
  { bookId: 42, chapter: 14, verse: 27, theme: '평안' },
  { bookId: 47, chapter: 2, verse: 20, theme: '믿음' },
  { bookId: 48, chapter: 2, verse: 8, theme: '은혜' },
  { bookId: 18, chapter: 27, verse: 1, theme: '담대함' },
  { bookId: 19, chapter: 4, verse: 23, theme: '지혜' },
  { bookId: 39, chapter: 5, verse: 14, theme: '사명' },
  { bookId: 44, chapter: 15, verse: 13, theme: '소망' },
  { bookId: 58, chapter: 1, verse: 5, theme: '지혜' },
  { bookId: 59, chapter: 5, verse: 7, theme: '맡김' },
  { bookId: 61, chapter: 4, verse: 19, theme: '사랑' },
  { bookId: 0, chapter: 1, verse: 1, theme: '창조' },
  { bookId: 18, chapter: 91, verse: 2, theme: '보호' },
  { bookId: 18, chapter: 139, verse: 14, theme: '감사' },
  { bookId: 24, chapter: 3, verse: 22, theme: '자비' },
];

export function getDayOfYear(date = new Date()) {
  const start = new Date(date.getFullYear(), 0, 0);
  const diff = date - start;
  const oneDay = 1000 * 60 * 60 * 24;
  return Math.max(1, Math.min(365, Math.floor(diff / oneDay)));
}

export function getTodayDailyVerse(offset = 0) {
  const day = getDayOfYear();
  const idx = (day + offset + DAILY_VERSES.length * 100) % DAILY_VERSES.length;
  return DAILY_VERSES[idx];
}

// Flat list of all 1,189 chapters in canonical order for 365-day reading plan
const ALL_CHAPTERS_FLAT = [];
BOOKS_META.forEach((b) => {
  for (let ch = 1; ch <= b.chapters; ch += 1) {
    ALL_CHAPTERS_FLAT.push({ bookId: b.id, chapter: ch });
  }
});

/**
 * Returns today's chapters for a 365-day canonical Bible reading plan (3-4 chapters/day)
 */
export function getDailyPlanChapters(dayNumber = getDayOfYear()) {
  const safeDay = Math.max(1, Math.min(365, dayNumber));
  const startIdx = Math.floor(((safeDay - 1) * ALL_CHAPTERS_FLAT.length) / 365);
  const endIdx = Math.floor((safeDay * ALL_CHAPTERS_FLAT.length) / 365);
  return ALL_CHAPTERS_FLAT.slice(startIdx, endIdx);
}
