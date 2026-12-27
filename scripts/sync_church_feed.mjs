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

function formatMmSs(totalSec) {
  const sec = Math.max(0, Math.floor(Number(totalSec) || 0));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

function cleanYouTubeDescription(rawDesc) {
  const lines = String(rawDesc || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => {
      if (!l) return false;
      if (/^https?:\/\//i.test(l) || /^#/.test(l)) return false;
      if (/^[=\-*_~]{3,}/.test(l)) return false;
      if (
        /saenurifamily\.com|ncbc\.org|churchcenter\.com|CCLI|교회소개|구독|좋아요|Website\s*:|온라인\s*예배에\s*오신|남침례교|SBC|건강한\s*교회|Tel\.|내선번호|방송\s*송출|양해를\s*바랍니다|기술적인\s*문제|새가족\s*모임|목장\s*모임|헌금\s*안내|650-210|Mountain\s+View|Middlefield/i.test(
          l
        )
      ) {
        return false;
      }
      if (/^\[?(교회|예배|헌금|문의|주소|전화|링크|안내)/i.test(l)) return false;
      return true;
    });
  return lines;
}

export function buildDescriptionSummary(rawDesc) {
  const raw = String(rawDesc || '');
  // Only treat YouTube description as a summary when it explicitly contains a sermon summary/outline section
  if (!/(?:설교\s*요약|말씀\s*요약|설교\s*개요|Sermon\s*(?:Summary|Notes|Outline))/i.test(raw)) {
    return null;
  }
  const lines = cleanYouTubeDescription(raw).filter(
    (l) => l.length >= 24 && !/@[a-z0-9.-]+\.[a-z]{2,}/i.test(l)
  );
  if (lines.length === 0) return null;
  const points = lines.slice(0, 4).map((text, idx) => ({
    phase: idx === 0 ? '요약' : `핵심 ${idx}`,
    timeSec: null,
    timeLabel: '',
    text: text.slice(0, 160),
  }));
  return {
    source: 'youtube_description',
    sourceLabel: '영상 설명 요약',
    keywords: [],
    points,
  };
}

async function resolveGeminiFlashModels(apiKey) {
  const fallback = ['models/gemini-3.5-flash', 'models/gemini-3-flash-preview', 'models/gemini-2.5-flash'];
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`
    );
    if (!res.ok) return fallback;
    const data = await res.json();
    const models = Array.isArray(data?.models) ? data.models : [];
    const usable = models
      .filter((m) => {
        const name = String(m?.name || '');
        const methods = Array.isArray(m?.supportedGenerationMethods) ? m.supportedGenerationMethods : [];
        if (!methods.includes('generateContent')) return false;
        if (!/^models\/gemini-/i.test(name)) return false;
        if (!/flash/i.test(name)) return false;
        if (/tts|image|audio|live|embedding|computer-use|robotics|deep-research/i.test(name)) {
          return false;
        }
        return true;
      })
      .map((m) => {
        const name = String(m.name);
        const verMatch = name.match(/gemini-(\d+(?:\.\d+)?)/i);
        const ver = verMatch ? Number(verMatch[1]) : 0;
        const isLite = /lite/i.test(name) ? 1 : 0;
        const isPreview = /preview|exp/i.test(name) ? 1 : 0;
        const isLatest = /latest/i.test(name) ? 1 : 0;
        return { name, ver, isLite, isPreview, isLatest };
      })
      .sort((a, b) => {
        if (b.ver !== a.ver) return b.ver - a.ver;
        if (a.isLite !== b.isLite) return a.isLite - b.isLite;
        if (a.isPreview !== b.isPreview) return a.isPreview - b.isPreview;
        return b.isLatest - a.isLatest;
      })
      .map((x) => x.name);

    return usable.length > 0 ? usable.slice(0, 3) : fallback;
  } catch {
    return fallback;
  }
}

export async function summarizeYouTubeWithGemini(
  videoUrl,
  { title = '', passageRef = '', modelCandidates = null } = {}
) {
  const apiKey = String(process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey || !videoUrl) return { summary: null, error: 'no-key' };

  const models =
    Array.isArray(modelCandidates) && modelCandidates.length > 0
      ? modelCandidates
      : ['models/gemini-3.5-flash'];

  const prompt = [
    `다음 산호세 새누리교회 설교 영상("${title}", 본문: "${passageRef || '영상 참조'}")의 실제 설교 내용을 한국어로 요약해 주세요.`,
    '앞부분 찬양/성가대/광고/인사는 제외하고 설교 본론만 정리하세요.',
    '반드시 아래 JSON 형식으로만 답하세요:',
    '{"keywords":["키워드1","키워드2","키워드3"],"points":[{"phase":"도입","timeLabel":"mm:ss","text":"1~2문장 핵심 요약"},{"phase":"핵심 1","timeLabel":"mm:ss","text":"1~2문장 핵심 요약"},{"phase":"핵심 2","timeLabel":"mm:ss","text":"1~2문장 핵심 요약"},{"phase":"결론·적용","timeLabel":"mm:ss","text":"삶 적용 포함 1~2문장 요약"}]}',
  ].join('\n');

  let lastError = 'no-model';

  for (const modelName of models) {
    const normalizedModel = modelName.startsWith('models/') ? modelName : `models/${modelName}`;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 90000);
    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/${normalizedModel}:generateContent?key=${encodeURIComponent(
        apiKey
      )}`;

      const res = await fetch(endpoint, {
        method: 'POST',
        signal: ctrl.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  fileData: { fileUri: videoUrl },
                  videoMetadata: { fps: 0.1 },
                },
                { text: prompt },
              ],
            },
          ],
          generationConfig: {
            responseMimeType: 'application/json',
            mediaResolution: 'MEDIA_RESOLUTION_LOW',
          },
        }),
      });
      if (!res.ok) {
        let detail = `HTTP ${res.status}`;
        try {
          const errJson = await res.json();
          if (errJson?.error?.message) {
            detail = `${normalizedModel} HTTP ${res.status}: ${String(errJson.error.message).slice(0, 140)}`;
          }
        } catch {
          // Ignore parse error
        }
        lastError = detail;
        // Live/upcoming/untranscoded YouTube stream cannot be processed by ANY model — don't waste retries
        if (/cannot be processed|no supported video format|not found|private/i.test(detail)) {
          return { summary: null, error: detail, unprocessable: true };
        }
        // Try next candidate model on 404/429/503
        if (res.status === 404 || res.status === 429 || res.status === 503) continue;
        return { summary: null, error: detail };
      }
      const data = await res.json();
      const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      const jsonMatch = rawText.match(/\{[\s\S]*\}/);
      const parsed = JSON.parse(jsonMatch ? jsonMatch[0] : rawText);
      if (!Array.isArray(parsed?.points) || parsed.points.length === 0) {
        lastError = `${normalizedModel}:empty-points`;
        continue;
      }

      const parseSec = (lbl) => {
        const m = String(lbl || '').match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
        if (!m) return null;
        return m[3]
          ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3])
          : Number(m[1]) * 60 + Number(m[2]);
      };

      const points = parsed.points
        .slice(0, 4)
        .map((p, idx) => ({
          phase: String(p?.phase || `핵심 ${idx + 1}`),
          timeSec: parseSec(p?.timeLabel),
          timeLabel: String(p?.timeLabel || ''),
          text: String(p?.text || '').trim().slice(0, 220),
        }))
        .filter((p) => p.text);

      if (points.length === 0) {
        lastError = `${normalizedModel}:no-valid-points`;
        continue;
      }

      return {
        summary: {
          source: 'gemini_ai',
          sourceLabel: 'AI 설교 요약',
          keywords: Array.isArray(parsed.keywords) ? parsed.keywords.slice(0, 4).map(String) : [],
          points,
        },
        error: null,
        model: normalizedModel,
      };
    } catch (err) {
      lastError = `${normalizedModel}:${err?.name === 'AbortError' ? 'timeout-90s' : err?.message || 'error'}`;
    } finally {
      clearTimeout(timer);
    }
  }

  return { summary: null, error: lastError };
}

function extractTitleKeywords(title, passageRef) {
  const stop = new Set([
    '새누리교회',
    '주일예배',
    '주일1부예배',
    '주일2부예배',
    '주일3부예배',
    '주일4부예배',
    '토요아침예배',
    '금요기도회',
    '수요예배',
    '담임목사',
    '목사',
    '손경일',
    '설교',
    '예배',
    '말씀',
    'saenuri',
    'church',
    'sunday',
    'service',
    'senior',
    'pastor',
    'kyung',
    'sohn',
    'son',
  ]);
  const tokens = `${title || ''} ${passageRef || ''}`
    .replace(/[^가-힣a-zA-Z0-9\s]/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !/^\d+$/.test(t) && !stop.has(t.toLowerCase()));
  return Array.from(new Set(tokens)).slice(0, 10);
}

const SERMON_THEOLOGY_TERMS = [
  '하나님',
  '예수',
  '그리스도',
  '주님',
  '성령',
  '말씀',
  '은혜',
  '믿음',
  '구원',
  '십자가',
  '복음',
  '기도',
  '순종',
  '사랑',
  '소망',
  '회복',
  '돌파',
  '변화',
  '사명',
  '제자',
  '교회',
  '약속',
  '축복',
  '감사',
  '평강',
  '영광',
  '거룩',
  '회개',
  '생명',
  '천국',
  '진리',
  'god',
  'jesus',
  'christ',
  'grace',
  'faith',
  'gospel',
  'prayer',
  'spirit',
  'kingdom',
  'love',
  'hope',
];

const SERMON_EMPHASIS_PATTERNS = [
  /핵심|중요한|기억하|결론|의미|이유는|첫째|둘째|셋째|마지막으로/,
  /바랍니다|축원합니다|살아가|결단|적용|붙잡|회복되|누리|고백|선포/,
  /remember|important|gospel|therefore|calls us|invites us|trust/i,
];

const SERMON_NOISE_PATTERN =
  /\[음악\]|\[박수\]|\[웃음\]|♪|성가대|찬양대|특송|헌금위원|주차|마이크|볼륨|화면|자막|구독|좋아요|알림|유튜브|방송사고|안내위원|광고를?\s*드리|헌금\s*드리겠/;

const KO_SENTENCE_END_RE =
  /(?:합니다|입니다|됩니다|있습니다|없습니다|바랍니다|축원합니다|믿습니다|주십니다|하십니다|것입니다|합시다|십시다|해요|예요|거예요|하세요|보세요|거죠|말입니다|거든요|잖아요|네요|군요|습니다|니다|이다|한다|된다)[.?!]?$/;

function wordJaccard(a, b) {
  const toSet = (s) =>
    new Set(
      String(s || '')
        .toLowerCase()
        .replace(/[^가-힣a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 2)
    );
  const sa = toSet(a);
  const sb = toSet(b);
  if (sa.size === 0 || sb.size === 0) return 0;
  let inter = 0;
  for (const w of sa) {
    if (sb.has(w)) inter += 1;
  }
  return inter / (sa.size + sb.size - inter);
}

/**
 * Summarize timed caption segments from a YouTube sermon video into 3-4 chronological core points.
 * Pure deterministic extractive summarization (no external/paid LLM required).
 */
export function summarizeSermonTranscript(segments, { title = '', passageRef = '' } = {}) {
  if (!Array.isArray(segments) || segments.length < 8) return null;

  // 1) Normalize and remove pure music/applause markers
  const cleaned = segments
    .map((seg) => ({
      startSec: Number(seg.startSec) || 0,
      text: String(seg.text || '')
        .replace(/\[(?:음악|박수|웃음|Music|Applause)\]/gi, ' ')
        .replace(/[♪♫]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim(),
    }))
    .filter((seg) => seg.text.length >= 2);

  if (cleaned.length < 8) return null;

  const totalSec = cleaned[cleaned.length - 1].startSec;

  // 2) For full Sunday worship livestreams (> 35 min), skip opening praise/choir segment
  let startIdx = 0;
  let endIdx = cleaned.length;
  if (totalSec >= 2100) {
    const bookName = String(passageRef || '').split(/\s+/)[0] || '';
    const minSearchSec = totalSec * 0.12;
    const maxSearchSec = totalSec * 0.55;
    let foundCueIdx = -1;
    for (let i = 0; i < cleaned.length; i += 1) {
      const s = cleaned[i];
      if (s.startSec < minSearchSec) continue;
      if (s.startSec > maxSearchSec) break;
      if (
        /오늘\s*(?:본문|말씀|우리가|함께\s*읽)|하나님의?\s*말씀|성경\s*봉독|말씀을?\s*(?:나누|전하|보겠)|본문\s*말씀/.test(
          s.text
        ) ||
        (bookName.length >= 2 && s.text.includes(bookName))
      ) {
        foundCueIdx = i;
        break;
      }
    }
    if (foundCueIdx > 0) {
      startIdx = foundCueIdx;
    } else {
      // Fallback: skip opening 18% of worship songs
      const cutSec = totalSec * 0.18;
      const idx = cleaned.findIndex((s) => s.startSec >= cutSec);
      if (idx > 0) startIdx = idx;
    }
    // Trim final 3 minutes of benediction/choir/announcements
    const tailCutSec = totalSec - 180;
    for (let i = cleaned.length - 1; i > startIdx + 10; i -= 1) {
      if (cleaned[i].startSec <= tailCutSec) {
        endIdx = i + 1;
        break;
      }
    }
  }

  const body = cleaned.slice(startIdx, endIdx);
  if (body.length < 6) return null;

  // 3) Reconstruct sentences from caption chunks
  const sentences = [];
  let bufText = '';
  let bufStart = body[0].startSec;
  let prevSec = body[0].startSec;

  const flush = () => {
    const t = bufText
      .replace(/^(?:자\s+|이제\s+|그래서\s+이제\s+|여러분\s+|아멘\s+|할렐루야\s+)+/, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (t.length >= 24) {
      sentences.push({ startSec: bufStart, text: t });
    }
    bufText = '';
  };

  for (let i = 0; i < body.length; i += 1) {
    const seg = body[i];
    const gap = seg.startSec - prevSec;
    if (bufText && gap >= 1.35 && bufText.length >= 26) {
      flush();
      bufStart = seg.startSec;
    }
    if (!bufText) bufStart = seg.startSec;
    bufText = bufText ? `${bufText} ${seg.text}` : seg.text;
    prevSec = seg.startSec;

    if (
      (bufText.length >= 34 && (/[.?!]$/.test(bufText) || KO_SENTENCE_END_RE.test(bufText))) ||
      bufText.length >= 135
    ) {
      flush();
    }
  }
  flush();

  if (sentences.length < 3) return null;

  // 4) Score each sentence
  const titleKeywords = extractTitleKeywords(title, passageRef);
  const scored = sentences
    .map((sent, idx) => {
      const t = sent.text;
      if (t.length < 26 || t.length > 165) return null;
      if (SERMON_NOISE_PATTERN.test(t)) return null;

      // Penalize ASR stutter / repeated words
      const words = t.toLowerCase().split(/\s+/).filter(Boolean);
      const uniqueRatio = words.length > 0 ? new Set(words).size / words.length : 0;
      if (uniqueRatio < 0.58) return null;

      let score = 0;
      const lower = t.toLowerCase();

      // Title & scripture keyword hits
      for (const kw of titleKeywords) {
        if (lower.includes(kw.toLowerCase())) score += 5.5;
      }

      // Theological core terms (up to 4 unique terms)
      let theoHits = 0;
      for (const term of SERMON_THEOLOGY_TERMS) {
        if (lower.includes(term)) {
          theoHits += 1;
          if (theoHits >= 4) break;
        }
      }
      score += theoHits * 1.8;

      // Emphasis / application cues
      for (const re of SERMON_EMPHASIS_PATTERNS) {
        if (re.test(t)) score += 3.5;
      }

      // Well-formed ending & sweet-spot length (45-115 chars)
      if (KO_SENTENCE_END_RE.test(t) || /[.!]$/.test(t)) score += 2.2;
      if (t.length >= 45 && t.length <= 118) score += 1.8;

      // Slight penalty for pure prayers ("주시옵소서", "기도합니다") when looking for sermon points
      if (/주시옵소서|기도드리옵나이다|예수님의?\s*이름으로\s*기도/.test(t)) score -= 4;

      return { ...sent, idx, score };
    })
    .filter((s) => s && s.score >= 3.0);

  if (scored.length === 0) return null;

  // 5) Select up to 4 temporally balanced non-duplicate points (서론 -> 핵심 1 -> 핵심 2 -> 결론·적용)
  const targetCount = Math.min(4, Math.max(2, Math.floor(sentences.length / 4) || 2));
  const phaseLabels =
    targetCount === 4
      ? ['도입', '핵심 1', '핵심 2', '결론·적용']
      : targetCount === 3
        ? ['도입', '핵심', '결론·적용']
        : ['핵심 1', '결론·적용'];

  const picked = [];
  const totalCount = sentences.length;
  for (let q = 0; q < targetCount; q += 1) {
    const lo = Math.floor((q / targetCount) * totalCount);
    const hi = Math.ceil(((q + 1) / targetCount) * totalCount);
    const candidates = scored
      .filter((s) => s.idx >= lo && s.idx < hi)
      .sort((a, b) => b.score - a.score);
    const best = candidates.find((c) => picked.every((p) => wordJaccard(p.text, c.text) < 0.42));
    if (best) {
      picked.push({
        phase: phaseLabels[q],
        timeSec: Math.floor(best.startSec),
        timeLabel: formatMmSs(best.startSec),
        text: best.text,
      });
    }
  }

  // Fallback fill if some quarters had no high-scoring sentence
  if (picked.length < 2) {
    const topAll = [...scored].sort((a, b) => b.score - a.score);
    for (const c of topAll) {
      if (picked.length >= 3) break;
      if (picked.every((p) => wordJaccard(p.text, c.text) < 0.42)) {
        picked.push({
          phase: `핵심 ${picked.length + 1}`,
          timeSec: Math.floor(c.startSec),
          timeLabel: formatMmSs(c.startSec),
          text: c.text,
        });
      }
    }
    picked.sort((a, b) => a.timeSec - b.timeSec);
  }

  if (picked.length === 0) return null;

  // 6) Extract top recurring sermon theme keywords
  const freq = new Map();
  const fullBodyText = body.map((b) => b.text).join(' ').toLowerCase();
  for (const term of SERMON_THEOLOGY_TERMS) {
    if (term.length < 2 || /^[a-z]+$/.test(term)) continue;
    const matches = fullBodyText.match(new RegExp(term, 'g'));
    if (matches && matches.length >= 3) {
      freq.set(term, matches.length);
    }
  }
  const keywords = Array.from(freq.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([k]) => k);

  return {
    source: 'youtube_caption',
    sourceLabel: '자막 자동 요약',
    keywords,
    points: picked,
  };
}

function parseJson3Transcript(jsonText) {
  const data = JSON.parse(jsonText);
  const events = Array.isArray(data?.events) ? data.events : [];
  const segments = [];
  for (const ev of events) {
    if (!Array.isArray(ev?.segs)) continue;
    const text = ev.segs
      .map((s) => s?.utf8 || '')
      .join('')
      .replace(/\n+/g, ' ')
      .trim();
    if (!text) continue;
    segments.push({
      startSec: (Number(ev.tStartMs) || 0) / 1000,
      text: decodeHtmlEntities(text),
    });
  }
  return segments;
}

function parseXmlTranscript(xmlText) {
  const segments = [];
  const re = /<(?:text|p)\b[^>]*\b(?:start|t)="([^"]+)"[^>]*>([\s\S]*?)<\/(?:text|p)>/gi;
  let m;
  while ((m = re.exec(xmlText)) !== null) {
    const rawTime = Number(m[1]);
    const startSec = Number.isFinite(rawTime) ? (rawTime > 10000 ? rawTime / 1000 : rawTime) : 0;
    const text = decodeHtmlEntities(m[2].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
    if (text) segments.push({ startSec, text });
  }
  return segments;
}

function pickBestCaptionTrack(tracks) {
  if (!Array.isArray(tracks) || tracks.length === 0) return null;
  const isKo = (t) => /^ko\b/i.test(t.languageCode || '');
  const isEn = (t) => /^en\b/i.test(t.languageCode || '');
  return (
    tracks.find((t) => isKo(t) && t.kind !== 'asr') ||
    tracks.find((t) => isKo(t)) ||
    tracks.find((t) => isEn(t) && t.kind !== 'asr') ||
    tracks.find((t) => isEn(t)) ||
    tracks[0]
  );
}

async function fetchCaptionTracksViaInnertube(videoId, clientConfig) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12000);
  try {
    const res = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
      method: 'POST',
      signal: ctrl.signal,
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': clientConfig.userAgent,
        'Accept-Language': 'ko-KR,ko;q=0.9,en-US;q=0.8',
      },
      body: JSON.stringify({
        videoId,
        context: {
          client: {
            clientName: clientConfig.clientName,
            clientVersion: clientConfig.clientVersion,
            hl: 'ko',
            gl: 'US',
            ...(clientConfig.extra || {}),
          },
        },
      }),
    });
    if (!res.ok) return { tracks: null, reason: `HTTP ${res.status}` };
    const data = await res.json();
    const tracks = data?.captions?.playerCaptionsTracklistRenderer?.captionTracks;
    const status = data?.playabilityStatus?.status || 'UNKNOWN';
    if (Array.isArray(tracks) && tracks.length > 0) {
      return { tracks, reason: 'ok' };
    }
    return { tracks: null, reason: `status=${status}` };
  } catch (err) {
    return { tracks: null, reason: err?.message || 'error' };
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchYouTubeTranscript(videoId) {
  const clients = [
    {
      clientName: 'ANDROID',
      clientVersion: '20.10.38',
      userAgent: 'com.google.android.youtube/20.10.38 (Linux; U; Android 14) gzip',
      extra: { androidSdkVersion: 34 },
    },
    {
      clientName: 'IOS',
      clientVersion: '20.10.4',
      userAgent: 'com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3 like Mac OS X;)',
    },
  ];

  let tracks = null;
  let lastReason = 'no-tracks';

  for (const cfg of clients) {
    const r = await fetchCaptionTracksViaInnertube(videoId, cfg);
    if (r.tracks) {
      tracks = r.tracks;
      break;
    }
    lastReason = `${cfg.clientName}:${r.reason}`;
  }

  // Watch page HTML fallback
  if (!tracks) {
    try {
      const html = await fetchTextWithTimeout(`https://www.youtube.com/watch?v=${videoId}&hl=ko`, 12000);
      const m = html.match(/"captionTracks":(\[[\s\S]*?\])/);
      if (m) {
        const parsed = JSON.parse(m[1]);
        if (Array.isArray(parsed) && parsed.length > 0) tracks = parsed;
      }
    } catch (err) {
      lastReason = `watch:${err?.message || 'error'}`;
    }
  }

  if (!tracks) return { segments: null, reason: lastReason };

  const chosen = pickBestCaptionTrack(tracks);
  if (!chosen?.baseUrl) return { segments: null, reason: 'no-baseUrl' };

  // Fetch JSON3 timedtext first, fallback to XML
  try {
    const jsonUrl = chosen.baseUrl.includes('fmt=')
      ? chosen.baseUrl.replace(/fmt=[^&]+/, 'fmt=json3')
      : `${chosen.baseUrl}&fmt=json3`;
    const body = await fetchTextWithTimeout(jsonUrl, 12000);
    if (body.trim().startsWith('{')) {
      const segments = parseJson3Transcript(body);
      if (segments.length > 0) return { segments, lang: chosen.languageCode || 'ko', reason: 'ok' };
    }
  } catch {
    // Fall through to XML
  }

  try {
    const xmlBody = await fetchTextWithTimeout(chosen.baseUrl, 12000);
    const segments = parseXmlTranscript(xmlBody);
    if (segments.length > 0) return { segments, lang: chosen.languageCode || 'ko', reason: 'ok' };
    return { segments: null, reason: 'empty-xml' };
  } catch (err) {
    return { segments: null, reason: `timedtext:${err?.message || 'error'}` };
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

    const cleanDescLines = cleanYouTubeDescription(desc);
    const firstDescLine = cleanDescLines.slice(0, 2).join(' ');
    const descSummary = buildDescriptionSummary(desc);

    sermons.push({
      id: `auto_yt_${videoId}`,
      videoId,
      date,
      serviceType,
      title,
      preacher,
      passageRef,
      notes: firstDescLine.slice(0, 180),
      summary: descSummary,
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

const LIVE_PAGES_FEED_URL = 'https://everserene.github.io/bible-app/data/church-feed-saenuri-sj.json';

async function readExistingFeed() {
  // Prefer live published feed so previously generated AI summaries are cached across cron runs
  try {
    const raw = await fetchTextWithTimeout(`${LIVE_PAGES_FEED_URL}?t=${Date.now()}`, 8000);
    const parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.sermons)) return parsed;
  } catch {
    // Fall back to committed local seed JSON
  }
  try {
    if (!fs.existsSync(OUTPUT_PATH)) return null;
    return JSON.parse(fs.readFileSync(OUTPUT_PATH, 'utf8'));
  } catch {
    return null;
  }
}

async function main() {
  const existing = (await readExistingFeed()) || {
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

  // 1) YouTube Official Sermons Atom RSS + Gemini AI / Caption Sermon Summaries
  try {
    const prevSermonMap = new Map(
      (Array.isArray(existing.sermons) ? existing.sermons : []).map((s) => [s.id, s])
    );
    const ytXml = await fetchTextWithTimeout(YOUTUBE_FEED_URL);
    const ytSermons = parseYouTubeAtomXml(ytXml);
    if (ytSermons.length > 0) {
      let aiSummaryCount = 0;
      let captionSummaryCount = 0;
      let cachedSummaryCount = 0;
      let descSummaryCount = 0;
      const failReasons = [];
      const geminiKey = String(process.env.GEMINI_API_KEY || '').trim();
      const hasGeminiKey = Boolean(geminiKey);
      const geminiModels = hasGeminiKey ? await resolveGeminiFlashModels(geminiKey) : [];
      if (hasGeminiKey) {
        console.log(`[Gemini] Candidate models: ${geminiModels.join(', ')}`);
      }
      let geminiBudget = 6;
      let ytBlockedCount = 0;

      for (const s of ytSermons) {
        // Keep personal notes blank on auto-synced YouTube sermons (descriptions are church boilerplate)
        s.notes = '';

        const cached = prevSermonMap.get(s.id);
        if (
          cached?.summary &&
          (cached.summary.source === 'gemini_ai' || cached.summary.source === 'youtube_caption') &&
          cached.summary.points?.length > 0
        ) {
          s.summary = cached.summary;
          cachedSummaryCount += 1;
          continue;
        }
        if (hasGeminiKey && geminiBudget > 0 && s.videoUrl) {
          const { summary: aiSum, error: aiErr, model: usedModel, unprocessable } =
            await summarizeYouTubeWithGemini(s.videoUrl, {
              title: s.title,
              passageRef: s.passageRef,
              modelCandidates: geminiModels,
            });
          if (!unprocessable) geminiBudget -= 1;
          if (aiSum && aiSum.points.length > 0) {
            s.summary = aiSum;
            aiSummaryCount += 1;
            console.log(`[Gemini] OK ${s.videoId} (${s.date}) via ${usedModel} (${aiSum.points.length} pts)`);
            continue;
          }
          if (aiErr) {
            console.log(`[Gemini] SKIP ${s.videoId} (${s.date}): ${aiErr}`);
            failReasons.push(`${s.videoId}:${aiErr}`);
          }
        }
        if (s.videoId && ytBlockedCount < 2) {
          const cap = await fetchYouTubeTranscript(s.videoId);
          if (cap.segments && cap.segments.length >= 8) {
            const sum = summarizeSermonTranscript(cap.segments, {
              title: s.title,
              passageRef: s.passageRef,
            });
            if (sum && sum.points.length > 0) {
              s.summary = sum;
              captionSummaryCount += 1;
              continue;
            }
            failReasons.push(`${s.videoId}:low-signal`);
          } else {
            if (/LOGIN_REQUIRED/i.test(cap.reason || '')) ytBlockedCount += 1;
            failReasons.push(`${s.videoId}:${cap.reason}`);
          }
        }
        if (s.summary?.source === 'youtube_description') {
          descSummaryCount += 1;
        }
      }

      sermons = ytSermons;
      sources.youtube = {
        ok: true,
        count: ytSermons.length,
        aiSummaries: aiSummaryCount,
        captionSummaries: captionSummaryCount + cachedSummaryCount,
        descSummaries: descSummaryCount,
        syncedAt: nowIso,
      };
      console.log(
        `[YouTube] Synced ${ytSermons.length} sermons from @Saenurifamily (ai: ${aiSummaryCount}, cached: ${cachedSummaryCount}, caption: ${captionSummaryCount}, desc: ${descSummaryCount}${
          failReasons.length > 0 ? `, notes: ${failReasons.slice(0, 3).join(' | ')}` : ''
        })`
      );
      const sampleWithSummary = ytSermons.find((s) => s.summary?.points?.length > 0);
      if (sampleWithSummary) {
        console.log(
          `[YouTube Summary Sample] ${sampleWithSummary.title} -> ${sampleWithSummary.summary.points
            .map((p) => `[${p.phase} ${p.timeLabel}] ${p.text.slice(0, 55)}`)
            .join(' // ')}`
        );
      }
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
