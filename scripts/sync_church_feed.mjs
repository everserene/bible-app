#!/usr/bin/env node
/* Automated Public Feed Synchronizer for 산호세 새누리교회 (NCBC | Saenuri Church).
   - Fetches ONLY official public church pages & standard YouTube Atom XML:
     1. YouTube official channel Atom RSS (@Saenurifamily, UC3d57o7oNAxyR-uTP4LMILQ)
     2. Church Center public registrations (https://saenuri.churchcenter.com/registrations/events)
     3. NCBC Sunday Service Program announcements (https://www.ncbc.org/sunday-service)
   - Gracefully preserves previously synced items per source if any endpoint temporarily fails.
   - Outputs `public/data/church-feed-saenuri-sj.json` for zero-backend offline-resilient PWA sync. */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const OUTPUT_PATH = path.join(ROOT_DIR, 'public', 'data', 'church-feed-saenuri-sj.json');

const YOUTUBE_CHANNEL_ID = 'UC3d57o7oNAxyR-uTP4LMILQ';
const YOUTUBE_FEED_URL = `https://www.youtube.com/feeds/videos.xml?channel_id=${YOUTUBE_CHANNEL_ID}`;
const CHURCH_CENTER_EVENTS_URL = 'https://saenuri.churchcenter.com/registrations/events';
const NCBC_SUNDAY_URL = 'https://www.ncbc.org/sunday-service';

const EN_TO_KO_BOOK = [
  ['1 chronicles', '역대상'],
  ['2 chronicles', '역대하'],
  ['1 corinthians', '고린도전서'],
  ['2 corinthians', '고린도후서'],
  ['1 thessalonians', '데살로니가전서'],
  ['2 thessalonians', '데살로니가후서'],
  ['1 timothy', '디모데전서'],
  ['2 timothy', '디모데후서'],
  ['1 peter', '베드로전서'],
  ['2 peter', '베드로후서'],
  ['1 john', '요한일서'],
  ['2 john', '요한이서'],
  ['3 john', '요한삼서'],
  ['1 samuel', '사무엘상'],
  ['2 samuel', '사무엘하'],
  ['1 kings', '열왕기상'],
  ['2 kings', '열왕기하'],
  ['song of songs', '아가'],
  ['song of solomon', '아가'],
  ['deuteronomy', '신명기'],
  ['ecclesiastes', '전도서'],
  ['lamentations', '예레미야애가'],
  ['philippians', '빌립보서'],
  ['colossians', '골로새서'],
  ['revelation', '요한계시록'],
  ['nehemiah', '느헤미야'],
  ['ephesians', '에베소서'],
  ['galatians', '갈라디아서'],
  ['proverbs', '잠언'],
  ['leviticus', '레위기'],
  ['jeremiah', '예레미야'],
  ['zechariah', '스가랴'],
  ['habakkuk', '하박국'],
  ['zephaniah', '스바냐'],
  ['philemon', '빌레몬서'],
  ['genesis', '창세기'],
  ['exodus', '출애굽기'],
  ['numbers', '민수기'],
  ['joshua', '여호수아'],
  ['judges', '사사기'],
  ['esther', '에스더'],
  ['psalms', '시편'],
  ['psalm', '시편'],
  ['isaiah', '이사야'],
  ['ezekiel', '에스겔'],
  ['daniel', '다니엘'],
  ['obadiah', '오바댜'],
  ['malachi', '말라기'],
  ['matthew', '마태복음'],
  ['hebrews', '히브리서'],
  ['romans', '로마서'],
  ['haggai', '학개'],
  ['hosea', '호세아'],
  ['micah', '미가'],
  ['nahum', '나훔'],
  ['jonah', '요나'],
  ['james', '야고보서'],
  ['titus', '디도서'],
  ['ezra', '에스라'],
  ['ruth', '룻기'],
  ['joel', '요엘'],
  ['amos', '아모스'],
  ['mark', '마가복음'],
  ['luke', '누가복음'],
  ['john', '요한복음'],
  ['acts', '사도행전'],
  ['jude', '유다서'],
  ['job', '욥기'],
];

const KO_BOOK_NAMES = [
  '창세기', '출애굽기', '레위기', '민수기', '신명기', '여호수아', '사사기', '룻기',
  '사무엘상', '사무엘하', '열왕기상', '열왕기하', '역대상', '역대하', '에스라', '느헤미야',
  '에스더', '욥기', '시편', '잠언', '전도서', '아가', '이사야', '예레미야', '예레미야애가',
  '에스겔', '다니엘', '호세아', '요엘', '아모스', '오바댜', '요나', '미가', '나훔', '하박국',
  '스바냐', '학개', '스가랴', '말라기', '마태복음', '마가복음', '누가복음', '요한복음',
  '사도행전', '로마서', '고린도전서', '고린도후서', '갈라디아서', '에베소서', '빌립보서',
  '골로새서', '데살로니가전서', '데살로니가후서', '디모데전서', '디모데후서', '디도서',
  '빌레몬서', '히브리서', '야고보서', '베드로전서', '베드로후서', '요한일서', '요한이서',
  '요한삼서', '유다서', '요한계시록',
  '창', '출', '레', '민', '신', '수', '삿', '룻', '삼상', '삼하', '왕상', '왕하', '대상', '대하',
  '스', '느', '에', '욥', '시', '잠', '전', '아', '사', '렘', '애', '겔', '단', '호', '욜', '암',
  '옵', '욘', '미', '나', '합', '습', '학', '슥', '말', '마', '막', '눅', '요', '행', '롬',
  '고전', '고후', '갈', '엡', '빌', '골', '살전', '살후', '딤전', '딤후', '딛', '몬', '히',
  '약', '벧전', '벧후', '요일', '요이', '요삼', '유', '계',
];

const MONTH_MAP = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
};

function decodeHtmlEntities(str) {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
}

function stripTags(html) {
  const withoutHiddenBlocks = String(html || '')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(style|script|svg|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ');
  return decodeHtmlEntities(withoutHiddenBlocks.replace(/<[^>]+>/g, ' '))
    .replace(/(?:\.css-[a-z0-9_-]+|@media)[^{]*\{[^}]*\}/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function slugId(prefix, raw) {
  const clean = String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9가-힣]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  return `${prefix}_${clean || 'item'}`;
}

export function extractBibleReference(text) {
  const src = String(text || '');
  if (!src) return '';

  // 1) Korean full / abbreviated book + chapter:verse or chapter장 verse절
  const koBooksSorted = [...KO_BOOK_NAMES].sort((a, b) => b.length - a.length);
  const koPattern = new RegExp(
    `(${koBooksSorted.join('|')})\\s*(\\d{1,3})\\s*(?:[:장편]\\s*(\\d{1,3})(?:\\s*[-~–]\\s*(\\d{1,3}))?\\s*절?|(?:\\s*[-~–]\\s*(\\d{1,3}))?\\s*장)`,
    'u'
  );
  const koMatch = src.match(koPattern);
  if (koMatch) {
    const [, book, ch, v1, v2] = koMatch;
    if (v1) return v2 ? `${book} ${ch}:${v1}-${v2}` : `${book} ${ch}:${v1}`;
    return `${book} ${ch}:1`;
  }

  // 2) English book name + chapter:verse (mapped to Korean book name so Bible jump works natively!)
  for (const [enBook, koBook] of EN_TO_KO_BOOK) {
    const re = new RegExp(
      `\\b${enBook.replace(/\s+/g, '\\s+')}\\s+(?:chapters?\\s+)?(\\d{1,3})(?:\\s*:\\s*(\\d{1,3})(?:\\s*[-–~]\\s*(\\d{1,3}))?)?`,
      'i'
    );
    const m = src.match(re);
    if (m) {
      const [, ch, v1, v2] = m;
      if (v1) return v2 ? `${koBook} ${ch}:${v1}-${v2}` : `${koBook} ${ch}:${v1}`;
      return `${koBook} ${ch}:1`;
    }
  }

  return '';
}

function parseDateToIso(dateStr, fallbackYear = new Date().getFullYear()) {
  const s = String(dateStr || '').trim();
  if (!s) return '';

  // YYYY-MM-DD or YYYY.MM.DD
  let m = s.match(/(\d{4})[./-](\d{1,2})[./-](\d{1,2})/);
  if (m) {
    return `${m[1]}-${String(m[2]).padStart(2, '0')}-${String(m[3]).padStart(2, '0')}`;
  }

  // MM/DD/YYYY or MM.DD.YY
  m = s.match(/\b(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})\b/);
  if (m) {
    const yr = m[3].length === 2 ? `20${m[3]}` : m[3];
    return `${yr}-${String(m[1]).padStart(2, '0')}-${String(m[2]).padStart(2, '0')}`;
  }

  // "8–10 January 2027" or "28–31 December 2026" or "19 December 2026"
  m = s.match(/(\d{1,2})(?:\s*[-–]\s*\d{1,2})?\s+([A-Za-z]+)\s+(\d{4})/);
  if (m) {
    const mon = MONTH_MAP[m[2].toLowerCase()];
    if (mon) {
      return `${m[3]}-${String(mon).padStart(2, '0')}-${String(m[1]).padStart(2, '0')}`;
    }
  }

  // "20 October – 22 December 2026" -> use start date or end date
  m = s.match(/(\d{1,2})\s+([A-Za-z]+)\s*[-–]\s*(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})/);
  if (m) {
    const mon = MONTH_MAP[m[4].toLowerCase()];
    if (mon) {
      return `${m[5]}-${String(mon).padStart(2, '0')}-${String(m[3]).padStart(2, '0')}`;
    }
  }

  // "January 8–10, 2027" or "Dec 31, 2026" or "January 5-8"
  m = s.match(/([A-Za-z]+)\s+(\d{1,2})(?:\s*[-–]\s*\d{1,2})?(?:,?\s*(\d{4}))?/);
  if (m) {
    const mon = MONTH_MAP[m[1].toLowerCase()];
    if (mon) {
      const yr = m[3] || String(fallbackYear);
      return `${yr}-${String(mon).padStart(2, '0')}-${String(m[2]).padStart(2, '0')}`;
    }
  }

  return '';
}

function classifyProgramCategory(title) {
  const t = String(title || '').toLowerCase();
  if (/retreat|수련회|집회|부흥|christmas|fellowship|송구영신|신년/.test(t)) return '수련회·집회';
  if (/discipleship|제자|양육|성경공부|qt|living life|class|bible study/.test(t)) return '제자훈련·양육';
  if (/youth|children|kids|choir|awana|ym|mosaic|다음세대|유초등|중고등/.test(t)) return '다음세대';
  if (/mission|선교|봉사|donation/.test(t)) return '선교·봉사';
  if (/newcomer|새가족|세미나|seminar/.test(t)) return '새가족·세미나';
  return '기타';
}

function classifyNewsCategory(title, body) {
  const t = `${title} ${body}`.toLowerCase();
  if (/worship|service|예배|기도회|prayer|송구영신|새벽/.test(t)) return '예배';
  if (/mission|선교|cambodia|malawi/.test(t)) return '선교';
  if (/group|목장|소그룹|fellowship/.test(t)) return '목장·소그룹';
  if (/study|class|훈련|양육|discipleship|bible/.test(t)) return '교육·훈련';
  return '공지';
}

async function fetchTextWithTimeout(url, timeoutMs = 15000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; SaenuriChurchHubSync/1.0)',
        'Accept-Language': 'ko-KR,ko;q=0.9,en-US;q=0.8,en;q=0.7',
      },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

export function parseYouTubeAtomXml(xml) {
  const entries = xml.match(/<entry>[\s\S]*?<\/entry>/g) || [];
  const sermons = [];

  for (const entry of entries) {
    const videoId = (entry.match(/<yt:videoId>([^<]+)<\/yt:videoId>/) || [])[1]?.trim() || '';
    const titleRaw = (entry.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '';
    const publishedRaw = (entry.match(/<published>([^<]+)<\/published>/) || [])[1] || '';
    const descRaw = (entry.match(/<media:description>([\s\S]*?)<\/media:description>/) || [])[1] || '';
    const title = decodeHtmlEntities(titleRaw).trim();
    const desc = decodeHtmlEntities(descRaw).trim();
    if (!videoId || !title) continue;

    // Skip pure choir / worship song clips without sermon message
    if (/^\[?새누리\s*(성가대|워쉽|찬양)|^Saenuri Worship/i.test(title)) {
      continue;
    }

    const dateFromTitle = parseDateToIso(title);
    const dateFromPub = publishedRaw ? publishedRaw.slice(0, 10) : '';
    const date = dateFromTitle || dateFromPub || new Date().toISOString().slice(0, 10);

    const passageRef = extractBibleReference(title) || extractBibleReference(desc);

    let serviceType = '주일예배';
    if (/토요아침|Saturday Morning/i.test(title)) serviceType = '토요아침예배';
    else if (/십이시\s*기도회|12:?00?\s*PM\s*Prayer/i.test(title)) serviceType = '기도회';
    else if (/금요|겟세마네|Friday/i.test(title)) serviceType = '금요기도회';
    else if (/말씀으로\s*행복한\s*아침|Happy\s*Morning/i.test(title)) serviceType = '새벽·말씀통독';
    else if (/수요|Wednesday/i.test(title)) serviceType = '수요예배';

    let preacher = '산호세 새누리교회';
    if (/손경일|Kyung-?il\s+Son|Son\s+Kyung-?il|Kenneth\s+Son/i.test(title)) {
      preacher = '손경일 담임목사';
    } else {
      const koPastor = title.match(/([가-힣]{2,4})\s*(담임목사|목사|전도사|선교사)/);
      const enPastor = title.match(/(?:Pastor|Rev\.?)\s+([A-Za-z][A-Za-z\s-]{2,24}?)(?:\s*["|:,]|$)/i);
      if (koPastor) preacher = `${koPastor[1]} ${koPastor[2]}`;
      else if (enPastor) preacher = `Pastor ${enPastor[1].trim()}`;
    }

    const firstDescLine = desc
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l && !/^https?:\/\//.test(l) && !/^#/.test(l))
      .slice(0, 2)
      .join(' ');

    sermons.push({
      id: `auto_yt_${videoId}`,
      date,
      serviceType,
      title,
      preacher,
      passageRef,
      notes: firstDescLine.slice(0, 180),
      videoUrl: `https://www.youtube.com/watch?v=${videoId}`,
      autoSynced: true,
      source: 'YouTube @Saenurifamily',
      createdAt: Date.parse(publishedRaw) || Date.now(),
    });

    if (sermons.length >= 12) break;
  }

  return sermons;
}

export function parseChurchCenterEventsHtml(html) {
  const programs = [];
  const seen = new Set();

  // Extract event links of form /registrations/events/<id>
  const linkRegex = /<a\b[^>]*href="(\/registrations\/events\/(\d+)[^"]*)"[^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = linkRegex.exec(html)) !== null) {
    const relHref = m[1];
    const eventId = m[2];
    const innerHtml = m[3]
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<(style|script|svg|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<img[^>]*>/gi, ' ');
    if (seen.has(eventId)) continue;

    // Extract clean text fragments inside the anchor card
    const textChunks = innerHtml
      .split(/<\/(?:div|span|p|h1|h2|h3|h4|li)>/i)
      .map((part) => stripTags(part))
      .filter(
        (part) =>
          part &&
          !/^(Featured|Open|Registration\s+Open)$/i.test(part) &&
          !/[{}]|^\.css-|^@media/i.test(part)
      );

    const isLikelyDateChunk = (chunk) =>
      /^(?:\d{1,2}\s*[-–]\s*\d{1,2}\s+)?(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,4}/i.test(
        chunk
      ) ||
      /^\d{1,2}(?:\s*[-–]\s*\d{1,2})?\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{4}$/i.test(
        chunk
      );

    const title =
      textChunks.find((c) => !isLikelyDateChunk(c)) || textChunks[0] || stripTags(innerHtml);
    if (!title || title.length < 3 || /^All Categories/i.test(title) || /[{}]|^\.css-/i.test(title)) {
      continue;
    }

    seen.add(eventId);
    const datePart =
      textChunks.find(
        (c) =>
          c !== title &&
          /\b(202\d|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/i.test(c)
      ) || '';
    const deadlineDate = parseDateToIso(datePart);

    programs.push({
      id: `auto_cc_${eventId}`,
      title,
      category: classifyProgramCategory(title),
      deadlineDate,
      eventDate: datePart,
      applyUrl: `https://saenuri.churchcenter.com${relHref.split('?')[0]}`,
      note: datePart
        ? `Church Center 공식 행사 일정: ${datePart} (클릭해 상세 안내 및 신청 진행)`
        : 'Church Center 공식 상시 접수 프로그램 (클릭해 신청 페이지로 이동)',
      status: 'planned',
      autoSynced: true,
      source: 'Church Center Signups',
      createdAt: Date.now(),
    });
  }

  return programs;
}

export function parseNcbcSundayHtml(html) {
  const news = [];
  const extraSermons = [];

  // Extract Squarespace page content text blocks cleanly
  const mainMatch = html.match(/<main[\s\S]*?<\/main>/i) || [html];
  const bodyHtml = mainMatch[0];
  const plainBody = stripTags(bodyHtml);

  // Prefer the bulletin date right after "Welcome to Sunday Worship" (e.g. "12.20.26")
  const headerDateMatch = plainBody.match(
    /Welcome to Sunday Worship[\s\S]{0,80}?\b(0?\d|1[0-2])[./](0?\d|[12]\d|3[01])[./](2\d)\b/i
  );
  const fallbackDateMatch = plainBody.match(/\b(0?\d|1[0-2])[./](0?\d|[12]\d|3[01])[./](2\d)\b/);
  const dateMatch = headerDateMatch || fallbackDateMatch;
  const bulletinDate = dateMatch
    ? `20${dateMatch[3]}-${String(dateMatch[1]).padStart(2, '0')}-${String(dateMatch[2]).padStart(2, '0')}`
    : new Date().toISOString().slice(0, 10);

  // Locate Announcements section
  const annSplit = bodyHtml.split(/>Announcements</i);
  if (annSplit.length > 1) {
    // Take the main announcements section (usually the last split after Order of Service)
    const annHtml = annSplit[annSplit.length - 1].split(/>Weekly Gatherings</i)[0] || '';

    // Parse Squarespace accordion / heading + paragraph pairs
    const blockRegex = /<(?:h2|h3|h4|button[^>]*accordion-item__click-target)[^>]*>([\s\S]*?)<\/(?:h2|h3|h4|button)>([\s\S]*?)(?=<(?:h2|h3|h4|button[^>]*accordion-item__click-target)|$)/gi;
    let bm;
    const seenTitles = new Set();
    while ((bm = blockRegex.exec(annHtml)) !== null) {
      const heading = stripTags(bm[1]);
      const contentHtml = bm[2];
      const contentText = stripTags(contentHtml);
      if (!heading || heading.length < 3 || heading.length > 90) continue;
      if (/^(Order of Service|Weekly Gatherings|Letter from)/i.test(heading)) continue;
      if (seenTitles.has(heading)) continue;
      seenTitles.add(heading);

      const urlMatch = contentHtml.match(/href="(https?:\/\/[^"]+)"/i);
      news.push({
        id: slugId('auto_ncbc', heading),
        date: bulletinDate,
        category: classifyNewsCategory(heading, contentText),
        title: heading,
        body: contentText.slice(0, 320) || '자세한 내용은 교회 주보 및 Church Center에서 확인하세요.',
        linkUrl: urlMatch ? urlMatch[1] : NCBC_SUNDAY_URL,
        pinned: /new year|송구영신|신년|special|특별|retreat/i.test(heading),
        read: false,
        autoSynced: true,
        source: 'NCBC 주일 주보 (ncbc.org)',
        createdAt: Date.now(),
      });

      if (news.length >= 10) break;
    }
  }

  // Also extract EM Sunday Messages from Order of Service if present
  const plain = stripTags(bodyHtml);
  const msgRegex = /(9:30a|11:30a)\s*[-–]\s*([^(]{4,70})\(([^)]{3,40})\)\s*[-–]\s*((?:Rev\.|Pastor)\s+[A-Za-z\s]+)/gi;
  let mm;
  while ((mm = msgRegex.exec(plain)) !== null) {
    const [, timeLabel, rawTitle, rawRef, preacher] = mm;
    const passageRef = extractBibleReference(rawRef) || rawRef.trim();
    extraSermons.push({
      id: slugId('auto_ncbc_msg', `${bulletinDate}_${timeLabel}`),
      date: bulletinDate,
      serviceType: `주일예배 (${timeLabel})`,
      title: rawTitle.trim(),
      preacher: preacher.trim(),
      passageRef,
      notes: 'NCBC 주일 예배 주보에서 자동 동기화된 설교 정보입니다.',
      videoUrl: NCBC_SUNDAY_URL,
      autoSynced: true,
      source: 'NCBC 주일 주보',
      createdAt: Date.now(),
    });
  }

  return { news, extraSermons, bulletinDate };
}

function readExistingFeed() {
  try {
    if (!fs.existsSync(OUTPUT_PATH)) return null;
    return JSON.parse(fs.readFileSync(OUTPUT_PATH, 'utf8'));
  } catch {
    return null;
  }
}

async function main() {
  const existing = readExistingFeed() || {
    churchId: 'saenuri-sj',
    churchName: '산호세 새누리교회',
    syncedAt: null,
    sources: {},
    sermons: [],
    programs: [],
    news: [],
  };

  let sermons = Array.isArray(existing.sermons) ? existing.sermons : [];
  let programs = Array.isArray(existing.programs) ? existing.programs : [];
  let news = Array.isArray(existing.news) ? existing.news : [];
  const sources = { ...(existing.sources || {}) };
  const nowIso = new Date().toISOString();

  // 1) YouTube Official Sermons Atom RSS
  try {
    const ytXml = await fetchTextWithTimeout(YOUTUBE_FEED_URL);
    const ytSermons = parseYouTubeAtomXml(ytXml);
    if (ytSermons.length > 0) {
      sermons = ytSermons;
      sources.youtube = { ok: true, count: ytSermons.length, syncedAt: nowIso };
      console.log(`[YouTube] Synced ${ytSermons.length} sermons from @Saenurifamily`);
    } else {
      sources.youtube = { ok: false, note: 'No sermon entries parsed', syncedAt: nowIso };
    }
  } catch (err) {
    console.warn(`[YouTube] Skipped (${err.message}); preserving ${sermons.length} existing items`);
    sources.youtube = { ok: false, error: err.message, syncedAt: nowIso };
  }

  // 2) Church Center Registrations / Programs
  try {
    const ccHtml = await fetchTextWithTimeout(CHURCH_CENTER_EVENTS_URL);
    const ccPrograms = parseChurchCenterEventsHtml(ccHtml);
    if (ccPrograms.length > 0) {
      programs = ccPrograms;
      sources.churchCenter = { ok: true, count: ccPrograms.length, syncedAt: nowIso };
      console.log(
        `[ChurchCenter] Synced ${ccPrograms.length} open programs: ${ccPrograms
          .map((p) => `${p.title} (${p.eventDate || '상시'})`)
          .join(' | ')}`
      );
    } else {
      sources.churchCenter = { ok: false, note: 'No event cards parsed', syncedAt: nowIso };
    }
  } catch (err) {
    console.warn(`[ChurchCenter] Skipped (${err.message}); preserving ${programs.length} existing items`);
    sources.churchCenter = { ok: false, error: err.message, syncedAt: nowIso };
  }

  // 3) NCBC Weekly Sunday Bulletin Announcements
  try {
    const ncbcHtml = await fetchTextWithTimeout(NCBC_SUNDAY_URL);
    const { news: ncbcNews, extraSermons, bulletinDate } = parseNcbcSundayHtml(ncbcHtml);
    if (ncbcNews.length > 0) {
      news = ncbcNews;
      sources.ncbcBulletin = {
        ok: true,
        count: ncbcNews.length,
        bulletinDate,
        syncedAt: nowIso,
      };
      console.log(
        `[NCBC Bulletin] Synced ${ncbcNews.length} announcements (${bulletinDate}): ${ncbcNews
          .slice(0, 4)
          .map((n) => n.title)
          .join(' | ')}`
      );
    } else {
      sources.ncbcBulletin = { ok: false, note: 'No announcements parsed', syncedAt: nowIso };
    }
    if (extraSermons.length > 0) {
      const existingIds = new Set(sermons.map((s) => s.id));
      for (const s of extraSermons) {
        if (!existingIds.has(s.id)) sermons.push(s);
      }
    }
  } catch (err) {
    console.warn(`[NCBC Bulletin] Skipped (${err.message}); preserving ${news.length} existing items`);
    sources.ncbcBulletin = { ok: false, error: err.message, syncedAt: nowIso };
  }

  const out = {
    schemaVersion: 1,
    churchId: 'saenuri-sj',
    churchName: '산호세 새누리교회',
    syncedAt: nowIso,
    sources,
    sermons,
    programs,
    news,
  };

  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, `${JSON.stringify(out, null, 2)}\n`, 'utf8');
  console.log(`Wrote ${OUTPUT_PATH} (${sermons.length} sermons, ${programs.length} programs, ${news.length} news)`);
}

if (process.argv[1] === __filename) {
  main().catch((err) => {
    console.error('[sync_church_feed] Fatal error:', err);
    process.exit(0); // Never fail Pages build if church sites are temporarily unreachable
  });
}
