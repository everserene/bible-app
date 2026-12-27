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
  '헌신',
  '결단',
  '진리',
];

const EMPHASIS_PATTERNS = [
  /핵심|중요한|기억하|결론|의미|이유는|첫째|둘째|셋째|마지막으로/,
  /바랍니다|축원합니다|살아가|결단|적용|붙잡|회복되|누리|고백|선포/,
];

const NOISE_PATTERN =
  /\[음악\]|\[박수\]|\[웃음\]|♪|성가대|찬양대|특송|헌금위원|주차|마이크|볼륨|구독|좋아요|알림|유튜브|방송\s*송출|Tel\.|내선번호|남침례교/i;

const KO_END_RE =
  /(?:합니다|입니다|됩니다|있습니다|없습니다|바랍니다|축원합니다|믿습니다|주십니다|하십니다|것입니다|합시다|십시다|해요|예요|거예요|하세요|보세요|거죠|말입니다|거든요|잖아요|네요|군요|습니다|니다|이다|한다|된다)[.?!]?$/;

function parseTimestampSec(label) {
  const parts = String(label || '')
    .trim()
    .split(':')
    .map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n))) return null;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return null;
}

function formatMmSs(totalSec) {
  if (totalSec === null || totalSec === undefined) return '';
  const sec = Math.max(0, Math.floor(Number(totalSec) || 0));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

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
 * Parse pasted YouTube transcript (with optional mm:ss timestamps) or freeform sermon notes
 * into structured core points + theme keywords, 100% locally in the browser.
 */
export function summarizePastedSermonText(rawText, { title = '', passageRef = '' } = {}) {
  const raw = String(rawText || '').trim();
  if (!raw || raw.length < 20) return null;

  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  // Detect YouTube transcript lines with timestamps (e.g. "18:40" on its own line or "18:40 text")
  const chunks = [];
  let pendingTimeSec = null;
  for (const line of lines) {
    const soloTs = line.match(/^(\d{1,2}:\d{2}(?::\d{2})?)$/);
    if (soloTs) {
      pendingTimeSec = parseTimestampSec(soloTs[1]);
      continue;
    }
    const inlineTs = line.match(/^(\d{1,2}:\d{2}(?::\d{2})?)\s+(.+)$/);
    if (inlineTs) {
      const text = inlineTs[2]
        .replace(/\[(?:음악|박수|웃음|Music|Applause)\]/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (text) chunks.push({ timeSec: parseTimestampSec(inlineTs[1]), text });
      pendingTimeSec = null;
      continue;
    }
    const text = line
      .replace(/\[(?:음악|박수|웃음|Music|Applause)\]/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (text) {
      chunks.push({ timeSec: pendingTimeSec, text });
      pendingTimeSec = null;
    }
  }

  if (chunks.length === 0) return null;

  // Build sentences from chunks
  const sentences = [];
  let buf = '';
  let bufTime = chunks[0].timeSec;
  const flush = () => {
    const clean = buf
      .replace(/^(?:자\s+|이제\s+|여러분\s+|아멘\s+|할렐루야\s+|[-•*]\s*)+/, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (clean.length >= 16) {
      sentences.push({ timeSec: bufTime, text: clean });
    }
    buf = '';
  };

  for (const ch of chunks) {
    if (!buf) bufTime = ch.timeSec;
    // Split multi-sentence pasted paragraphs cleanly
    const subParts = ch.text.split(/(?<=[.?!])\s+/);
    for (const part of subParts) {
      if (!buf) bufTime = ch.timeSec;
      buf = buf ? `${buf} ${part}` : part;
      if (
        (buf.length >= 24 && (/[.?!]$/.test(buf) || KO_END_RE.test(buf))) ||
        buf.length >= 135
      ) {
        flush();
      }
    }
  }
  flush();

  if (sentences.length === 0) {
    return {
      source: 'user_paste',
      sourceLabel: '직접 요약',
      keywords: [],
      points: [
        {
          phase: '요약',
          timeSec: chunks[0].timeSec,
          timeLabel: formatMmSs(chunks[0].timeSec),
          text: raw.slice(0, 180),
        },
      ],
    };
  }

  // If user pasted short bullet notes (<= 4 sentences), keep them cleanly as-is
  if (sentences.length <= 4) {
    const phaseMap = ['핵심 1', '핵심 2', '핵심 3', '결론·적용'];
    return {
      source: 'user_paste',
      sourceLabel: '자막·메모 요약',
      keywords: extractKeywords(raw),
      points: sentences.map((s, i) => ({
        phase: sentences.length === 1 ? '핵심 요약' : phaseMap[i] || `핵심 ${i + 1}`,
        timeSec: s.timeSec,
        timeLabel: formatMmSs(s.timeSec),
        text: s.text.slice(0, 180),
      })),
    };
  }

  // Score longer transcript & select up to 4 balanced points
  const titleWords = `${title} ${passageRef}`
    .replace(/[^가-힣a-zA-Z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);

  const scored = sentences
    .map((s, idx) => {
      const t = s.text;
      if (t.length < 20 || t.length > 180 || NOISE_PATTERN.test(t)) return null;
      let score = 1;
      const lower = t.toLowerCase();
      for (const kw of titleWords) {
        if (lower.includes(kw.toLowerCase())) score += 4.5;
      }
      let theo = 0;
      for (const term of SERMON_THEOLOGY_TERMS) {
        if (lower.includes(term)) {
          theo += 1;
          if (theo >= 4) break;
        }
      }
      score += theo * 1.8;
      for (const re of EMPHASIS_PATTERNS) {
        if (re.test(t)) score += 3.5;
      }
      if (KO_END_RE.test(t) || /[.!]$/.test(t)) score += 2;
      if (t.length >= 40 && t.length <= 120) score += 1.5;
      return { ...s, idx, score };
    })
    .filter(Boolean);

  const targetCount = Math.min(4, Math.max(2, Math.floor(sentences.length / 3)));
  const phases =
    targetCount === 4
      ? ['도입', '핵심 1', '핵심 2', '결론·적용']
      : targetCount === 3
        ? ['도입', '핵심', '결론·적용']
        : ['핵심 1', '결론·적용'];

  const picked = [];
  for (let q = 0; q < targetCount; q += 1) {
    const lo = Math.floor((q / targetCount) * sentences.length);
    const hi = Math.ceil(((q + 1) / targetCount) * sentences.length);
    const cands = scored.filter((s) => s.idx >= lo && s.idx < hi).sort((a, b) => b.score - a.score);
    const best = cands.find((c) => picked.every((p) => wordJaccard(p.text, c.text) < 0.45));
    if (best) {
      picked.push({
        phase: phases[q],
        timeSec: best.timeSec,
        timeLabel: formatMmSs(best.timeSec),
        text: best.text,
      });
    }
  }

  if (picked.length === 0) {
    const top = [...scored].sort((a, b) => b.score - a.score).slice(0, 3);
    top.sort((a, b) => a.idx - b.idx);
    top.forEach((b, i) =>
      picked.push({
        phase: `핵심 ${i + 1}`,
        timeSec: b.timeSec,
        timeLabel: formatMmSs(b.timeSec),
        text: b.text,
      })
    );
  }

  return {
    source: 'user_paste',
    sourceLabel: '자막·메모 요약',
    keywords: extractKeywords(raw),
    points: picked,
  };
}

function extractKeywords(text) {
  const lower = String(text || '').toLowerCase();
  const freq = [];
  for (const term of SERMON_THEOLOGY_TERMS) {
    const m = lower.match(new RegExp(term, 'g'));
    if (m && m.length >= 2) freq.push([term, m.length]);
  }
  return freq
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([k]) => k);
}
