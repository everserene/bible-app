/* Local parser for user-provided Korean Bible files (개역개정 등) in JSON, TXT, or CSV format.
   Includes automatic UTF-8 / EUC-KR (CP949) encoding detection so legacy Korean text files work seamlessly. */

import { BOOKS_META, findBookIdByName } from '../data/booksMeta.js';

function createEmptyBibleBooks() {
  return BOOKS_META.map((b) => ({
    id: b.id,
    name: b.name,
    chapters: Array.from({ length: b.chapters }, () => []),
  }));
}

function setVerse(books, bookId, chapterNum, verseNum, text) {
  if (bookId < 0 || bookId >= 66) return false;
  if (!Number.isInteger(chapterNum) || chapterNum < 1) return false;
  if (!Number.isInteger(verseNum) || verseNum < 1) return false;
  const cleanedText = String(text ?? '').trim();
  if (!cleanedText) return false;

  const book = books[bookId];
  while (book.chapters.length < chapterNum) {
    book.chapters.push([]);
  }
  const chArr = book.chapters[chapterNum - 1];
  while (chArr.length < verseNum) {
    chArr.push('');
  }
  chArr[verseNum - 1] = cleanedText;
  return true;
}

/**
 * Decode an ArrayBuffer trying UTF-8 (fatal) first, then falling back to EUC-KR.
 */
export function decodeFileBuffer(buffer) {
  const bytes = new Uint8Array(buffer);
  // Check UTF-8 BOM
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return {
      text: new TextDecoder('utf-8').decode(bytes.subarray(3)),
      encoding: 'UTF-8 (BOM)',
    };
  }
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return { text, encoding: 'UTF-8' };
  } catch {
    try {
      const text = new TextDecoder('euc-kr').decode(bytes);
      return { text, encoding: 'EUC-KR (CP949)' };
    } catch {
      const text = new TextDecoder('utf-8').decode(bytes);
      return { text, encoding: 'UTF-8 (fallback)' };
    }
  }
}

function parseCSVLine(line) {
  const cols = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cols.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  cols.push(cur.trim());
  return cols;
}

function parseJsonBible(rawText) {
  const parsed = JSON.parse(rawText);
  const books = createEmptyBibleBooks();
  let matchedVerses = 0;
  let skippedLines = 0;
  let detectedFormat = 'JSON';

  // Format 1: Array of 66 book objects [{ name, chapters: [[...]] }]
  if (Array.isArray(parsed) && parsed.length > 0 && Array.isArray(parsed[0]?.chapters)) {
    detectedFormat = 'JSON (권/장/절 계층 구조)';
    parsed.forEach((item, idx) => {
      let bookId = findBookIdByName(item.name || item.book || item.abbrev);
      if (bookId === -1 && parsed.length === 66) {
        bookId = idx;
      }
      if (bookId === -1) {
        skippedLines += 1;
        return;
      }
      item.chapters.forEach((chArr, chIdx) => {
        if (!Array.isArray(chArr)) return;
        chArr.forEach((verseText, vIdx) => {
          if (setVerse(books, bookId, chIdx + 1, vIdx + 1, verseText)) {
            matchedVerses += 1;
          }
        });
      });
    });
    return { books, matchedVerses, skippedLines, detectedFormat };
  }

  // Format 2: Flat array of verse objects [{ book, chapter, verse, text }]
  if (Array.isArray(parsed) && parsed.length > 0 && typeof parsed[0] === 'object') {
    detectedFormat = 'JSON (구절 객체 배열)';
    parsed.forEach((row) => {
      const rawBook = row.book ?? row.bookName ?? row.b ?? row.name;
      let bookId = typeof rawBook === 'number' ? rawBook - 1 : findBookIdByName(rawBook);
      if (bookId === -1 && typeof row.bookId === 'number') {
        bookId = row.bookId >= 1 && row.bookId <= 66 && parsed.every((r) => r.bookId >= 1) ? row.bookId - 1 : row.bookId;
      }
      const ch = parseInt(row.chapter ?? row.c, 10);
      const v = parseInt(row.verse ?? row.v, 10);
      const text = row.text ?? row.content ?? row.verseText ?? row.sentence;
      if (setVerse(books, bookId, ch, v, text)) {
        matchedVerses += 1;
      } else {
        skippedLines += 1;
      }
    });
    return { books, matchedVerses, skippedLines, detectedFormat };
  }

  // Format 2b: Root object with `books` array: { books: [{ id, name, chapters: [{ chapter, verses: [{ verse, text }] }] }] }
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && Array.isArray(parsed.books)) {
    detectedFormat = 'JSON (다중 계층 books/chapters/verses)';
    const preferredKeys = ['GAE', 'NKRV', '개역개정', 'KRV', 'text', 'ko'];
    const extractText = (rawVal) => {
      if (typeof rawVal === 'string') return rawVal;
      if (rawVal && typeof rawVal === 'object') {
        for (const k of preferredKeys) {
          if (typeof rawVal[k] === 'string' && rawVal[k].trim()) return rawVal[k];
        }
        const firstStr = Object.values(rawVal).find((v) => typeof v === 'string' && v.trim());
        return firstStr || '';
      }
      return '';
    };

    parsed.books.forEach((bookItem, idx) => {
      let bookId = findBookIdByName(bookItem.name || bookItem.book || bookItem.id || bookItem.abbrev);
      if (bookId === -1 && parsed.books.length === 66) bookId = idx;
      if (bookId === -1 || !Array.isArray(bookItem.chapters)) {
        skippedLines += 1;
        return;
      }
      bookItem.chapters.forEach((chItem, cIdx) => {
        if (Array.isArray(chItem)) {
          chItem.forEach((vText, vIdx) => {
            if (setVerse(books, bookId, cIdx + 1, vIdx + 1, extractText(vText))) matchedVerses += 1;
          });
          return;
        }
        const chNum = parseInt(chItem?.chapter ?? chItem?.c ?? String(cIdx + 1), 10);
        const verseList = chItem?.verses;
        if (Array.isArray(verseList)) {
          verseList.forEach((vItem, vIdx) => {
            if (typeof vItem === 'string') {
              if (setVerse(books, bookId, chNum, vIdx + 1, vItem)) matchedVerses += 1;
            } else if (vItem && typeof vItem === 'object') {
              const vNum = parseInt(vItem.verse ?? vItem.v ?? String(vIdx + 1), 10);
              const txt = extractText(vItem.text ?? vItem.content ?? vItem.verseText);
              if (setVerse(books, bookId, chNum, vNum, txt)) matchedVerses += 1;
            }
          });
        }
      });
    });
    return { books, matchedVerses, skippedLines, detectedFormat };
  }

  // Format 3: Key-value map { "창1:1": "태초에...", "창세기 1:1": "..." }
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    const entries = Object.entries(parsed);
    // Check nested { "창세기": { "1": { "1": "..." } } }
    if (entries.length > 0 && typeof entries[0][1] === 'object' && entries[0][1] !== null) {
      detectedFormat = 'JSON (권별 중첩 객체)';
      entries.forEach(([bookKey, chObj]) => {
        const bookId = findBookIdByName(bookKey);
        if (bookId === -1 || typeof chObj !== 'object') {
          skippedLines += 1;
          return;
        }
        Object.entries(chObj).forEach(([chKey, vObj]) => {
          const chNum = parseInt(chKey, 10);
          if (Array.isArray(vObj)) {
            vObj.forEach((text, idx) => {
              if (setVerse(books, bookId, chNum, idx + 1, text)) matchedVerses += 1;
            });
          } else if (vObj && typeof vObj === 'object') {
            Object.entries(vObj).forEach(([vKey, text]) => {
              if (setVerse(books, bookId, chNum, parseInt(vKey, 10), text)) matchedVerses += 1;
            });
          }
        });
      });
      return { books, matchedVerses, skippedLines, detectedFormat };
    }

    detectedFormat = 'JSON (구절 키-값 매핑)';
    entries.forEach(([refKey, text]) => {
      const m = refKey.trim().match(/^([가-힣a-zA-Z0-9]+?)\s*(\d+)\s*[:.]\s*(\d+)$/);
      if (!m) {
        skippedLines += 1;
        return;
      }
      const bookId = findBookIdByName(m[1]);
      if (setVerse(books, bookId, parseInt(m[2], 10), parseInt(m[3], 10), text)) {
        matchedVerses += 1;
      } else {
        skippedLines += 1;
      }
    });
    return { books, matchedVerses, skippedLines, detectedFormat };
  }

  throw new Error('지원하지 않는 JSON 구조입니다.');
}

function parseTxtOrCsvBible(rawText, isCsvHint) {
  const books = createEmptyBibleBooks();
  const lines = rawText.split(/\r?\n/);
  let matchedVerses = 0;
  let skippedLines = 0;
  let currentBookId = -1;
  let currentChapter = 1;
  let formatMode = isCsvHint ? 'CSV' : 'TXT';

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i].trim();
    if (!line) continue;

    // 1. Try CSV: book,chapter,verse,text
    if (isCsvHint || (line.includes(',') && !line.match(/^[가-힣a-zA-Z0-9]+\s*\d+:\d+/))) {
      const cols = parseCSVLine(line);
      if (cols.length >= 4) {
        const maybeCh = parseInt(cols[1], 10);
        const maybeV = parseInt(cols[2], 10);
        if (!isNaN(maybeCh) && !isNaN(maybeV)) {
          const bookId = /^\d+$/.test(cols[0]) ? parseInt(cols[0], 10) - 1 : findBookIdByName(cols[0]);
          const text = cols.slice(3).join(', ');
          if (setVerse(books, bookId, maybeCh, maybeV, text)) {
            matchedVerses += 1;
            formatMode = 'CSV (권,장,절,본문)';
            continue;
          }
        }
      }
    }

    // 2. Standard Korean TXT line: "창1:1 태초에...", "창세기 1:1\t태초에...", "요한1서 1:1 ..."
    const fullMatch = line.match(/^([가-힣a-zA-Z1-3]+?)\s*(\d+)\s*[:.]\s*(\d+)\s*(?:<[^>]+>\s*)?(.+)$/);
    if (fullMatch) {
      const bookId = findBookIdByName(fullMatch[1]);
      if (bookId !== -1) {
        const ch = parseInt(fullMatch[2], 10);
        const v = parseInt(fullMatch[3], 10);
        // Strip optional section heading like <천지 창조> at start of verse if separated
        const text = fullMatch[4].trim();
        if (setVerse(books, bookId, ch, v, text)) {
          currentBookId = bookId;
          currentChapter = ch;
          matchedVerses += 1;
          formatMode = 'TXT (권 장:절 본문)';
          continue;
        }
      }
    }

    // 3. Tab-separated 4 columns: book \t ch \t v \t text
    if (line.includes('\t')) {
      const parts = line.split('\t').map((s) => s.trim());
      if (parts.length >= 4) {
        const bookId = /^\d+$/.test(parts[0]) ? parseInt(parts[0], 10) - 1 : findBookIdByName(parts[0]);
        const ch = parseInt(parts[1], 10);
        const v = parseInt(parts[2], 10);
        if (setVerse(books, bookId, ch, v, parts.slice(3).join(' '))) {
          matchedVerses += 1;
          formatMode = 'TSV (탭 구분)';
          continue;
        }
      }
    }

    // 4. Book/chapter header line (e.g., "[창세기 1장]" or "창세기 1장")
    const headerMatch = line.match(/^[[#*\s]*([가-힣1-3]+)\s*(\d+)?(?:장|편)?[\]\s]*$/);
    if (headerMatch) {
      const bId = findBookIdByName(headerMatch[1]);
      if (bId !== -1) {
        currentBookId = bId;
        if (headerMatch[2]) currentChapter = parseInt(headerMatch[2], 10);
        continue;
      }
    }

    // 5. Verse line under current book/chapter: "1:1 본문" or "1. 본문"
    if (currentBookId !== -1) {
      const chVMatch = line.match(/^(\d+)\s*[:.]\s*(\d+)\s+(.+)$/);
      if (chVMatch) {
        const ch = parseInt(chVMatch[1], 10);
        const v = parseInt(chVMatch[2], 10);
        if (setVerse(books, currentBookId, ch, v, chVMatch[3])) {
          currentChapter = ch;
          matchedVerses += 1;
          continue;
        }
      }
      const vOnlyMatch = line.match(/^(\d+)\s*[.):]?\s+(.+)$/);
      if (vOnlyMatch) {
        const v = parseInt(vOnlyMatch[1], 10);
        if (setVerse(books, currentBookId, currentChapter, v, vOnlyMatch[2])) {
          matchedVerses += 1;
          continue;
        }
      }
    }

    skippedLines += 1;
  }

  return { books, matchedVerses, skippedLines, detectedFormat: formatMode };
}

function parseXmlBible(rawText) {
  const parser = new DOMParser();
  const doc = parser.parseFromString(rawText, 'application/xml');
  if (doc.querySelector('parsererror')) {
    throw new Error('XML 형식을 해석할 수 없습니다.');
  }
  const books = createEmptyBibleBooks();
  let matchedVerses = 0;

  // Support Zefania XML (<BIBLEBOOK bnumber="1"><CHAPTER cnumber="1"><VERS vnumber="1">)
  const zefBooks = doc.querySelectorAll('BIBLEBOOK, biblebook, book, Book');
  if (zefBooks.length > 0) {
    zefBooks.forEach((bEl, idx) => {
      const bNumAttr = bEl.getAttribute('bnumber') || bEl.getAttribute('number') || bEl.getAttribute('id');
      const bNameAttr = bEl.getAttribute('bname') || bEl.getAttribute('name') || bEl.getAttribute('title');
      let bookId = findBookIdByName(bNameAttr);
      if (bookId === -1 && bNumAttr && /^\d+$/.test(bNumAttr)) {
        bookId = parseInt(bNumAttr, 10) - 1;
      }
      if (bookId === -1 && zefBooks.length === 66) bookId = idx;
      if (bookId === -1) return;

      const chEls = bEl.querySelectorAll('CHAPTER, chapter, Chapter');
      chEls.forEach((cEl, cIdx) => {
        const cNum = parseInt(cEl.getAttribute('cnumber') || cEl.getAttribute('number') || String(cIdx + 1), 10);
        const vEls = cEl.querySelectorAll('VERS, vers, VERSE, verse, Verse');
        vEls.forEach((vEl, vIdx) => {
          const vNum = parseInt(vEl.getAttribute('vnumber') || vEl.getAttribute('number') || String(vIdx + 1), 10);
          if (setVerse(books, bookId, cNum, vNum, vEl.textContent || '')) {
            matchedVerses += 1;
          }
        });
      });
    });
    return { books, matchedVerses, skippedLines: 0, detectedFormat: 'XML (성경 구조)' };
  }

  // Fallback: flat <verse book="..." chapter="..." verse="...">text</verse>
  const flatVerses = doc.querySelectorAll('verse, VERS, v');
  flatVerses.forEach((vEl) => {
    const rawBook = vEl.getAttribute('book') || vEl.getAttribute('b');
    const bookId = /^\d+$/.test(rawBook || '') ? parseInt(rawBook, 10) - 1 : findBookIdByName(rawBook);
    const ch = parseInt(vEl.getAttribute('chapter') || vEl.getAttribute('c') || '', 10);
    const v = parseInt(vEl.getAttribute('verse') || vEl.getAttribute('v') || vEl.getAttribute('number') || '', 10);
    if (setVerse(books, bookId, ch, v, vEl.textContent || '')) {
      matchedVerses += 1;
    }
  });

  return { books, matchedVerses, skippedLines: 0, detectedFormat: 'XML (구절 목록)' };
}

export function parseBibleBuffer(buffer, fileName = 'bible.json') {
  const { text, encoding } = decodeFileBuffer(buffer);
  const ext = (fileName.split('.').pop() || '').toLowerCase();

  let result;
  const trimmed = text.trim();
  if (ext === 'json' || trimmed.startsWith('{') || trimmed.startsWith('[')) {
    result = parseJsonBible(trimmed);
  } else if (ext === 'xml' || trimmed.startsWith('<?xml') || trimmed.startsWith('<')) {
    result = parseXmlBible(trimmed);
  } else {
    result = parseTxtOrCsvBible(text, ext === 'csv');
  }

  let matchedBooks = 0;
  const samples = [];
  result.books.forEach((b) => {
    let hasAny = false;
    for (let c = 0; c < b.chapters.length; c += 1) {
      for (let v = 0; v < b.chapters[c].length; v += 1) {
        const verseText = b.chapters[c][v];
        if (verseText) {
          hasAny = true;
          if (samples.length < 3) {
            samples.push({
              ref: `${b.name} ${c + 1}:${v + 1}`,
              text: verseText,
            });
          }
          break;
        }
      }
      if (hasAny) break;
    }
    if (hasAny) matchedBooks += 1;
  });

  if (result.matchedVerses === 0) {
    throw new Error('인식된 성경 구절이 없습니다. 지원 형식(예: 창1:1 본문 또는 JSON/CSV/XML)을 확인해 주세요.');
  }

  return {
    ...result,
    matchedBooks,
    encoding,
    samples,
  };
}

export async function parseBibleFile(file) {
  const buffer = await file.arrayBuffer();
  return parseBibleBuffer(buffer, file.name);
}

export const SAMPLE_TXT_TEMPLATE = `# 지원되는 TXT 형식 예시 (UTF-8 및 EUC-KR 자동 인식)
창1:1 (여기에 보유하신 개역개정 창세기 1장 1절 본문을 넣으세요)
창1:2 (창세기 1장 2절 본문)
시23:1 (시편 23편 1절 본문)
요3:16 (요한복음 3장 16절 본문)
`;

export const SAMPLE_JSON_TEMPLATE = JSON.stringify(
  {
    '창1:1': '(여기에 보유하신 개역개정 창세기 1장 1절 본문을 넣으세요)',
    '창1:2': '(창세기 1장 2절 본문)',
    '시23:1': '(시편 23편 1절 본문)',
    '요3:16': '(요한복음 3장 16절 본문)',
  },
  null,
  2
);
