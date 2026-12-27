import React, { useMemo, useState } from 'react';
import { ArrowRight, FileUp, Search, X } from 'lucide-react';
import {
  BOOKS_META,
  formatChapterLabel,
  formatVerseRef,
  parseVerseReference,
} from '../data/booksMeta';

const SUGGESTED_KEYWORDS = ['사랑', '평안', '믿음', '은혜', '소망', '목자', '감사', '지혜'];
const PAGE_SIZE = 50;

function highlightMatches(text, keyword) {
  if (!keyword) return text;
  const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const parts = text.split(new RegExp(`(${escaped})`, 'gi'));
  return parts.map((part, idx) =>
    part.toLowerCase() === keyword.toLowerCase() ? (
      <mark key={idx}>{part}</mark>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    )
  );
}

export default function SearchView({
  bibleData,
  activeTranslationName,
  currentBookId,
  onJumpToVerse,
  onOpenConnectModal,
}) {
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState('all'); // 'all' | 'OT' | 'NT' | 'current'
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const trimmed = query.trim();
  const parsedRef = useMemo(() => parseVerseReference(trimmed), [trimmed]);
  const hasLocalText = Boolean(bibleData);

  const directRefVerseText = useMemo(() => {
    if (!parsedRef || !bibleData) return '';
    return bibleData[parsedRef.bookId]?.chapters?.[parsedRef.chapter - 1]?.[parsedRef.verse - 1] || '';
  }, [parsedRef, bibleData]);

  const { results, totalMatches } = useMemo(() => {
    if (!bibleData || trimmed.length < 2) {
      return { results: [], totalMatches: 0 };
    }
    const lowerQ = trimmed.toLowerCase();
    const matches = [];
    let count = 0;

    for (let bIdx = 0; bIdx < bibleData.length; bIdx += 1) {
      const meta = BOOKS_META[bIdx];
      if (scope === 'OT' && meta.testament !== 'OT') continue;
      if (scope === 'NT' && meta.testament !== 'NT') continue;
      if (scope === 'current' && bIdx !== currentBookId) continue;

      const chapters = bibleData[bIdx]?.chapters || [];
      for (let cIdx = 0; cIdx < chapters.length; cIdx += 1) {
        const verses = chapters[cIdx] || [];
        for (let vIdx = 0; vIdx < verses.length; vIdx += 1) {
          const text = verses[vIdx];
          if (text && text.toLowerCase().includes(lowerQ)) {
            count += 1;
            if (matches.length < visibleCount) {
              matches.push({
                bookId: bIdx,
                chapter: cIdx + 1,
                verse: vIdx + 1,
                text,
              });
            }
          }
        }
      }
    }

    return { results: matches, totalMatches: count };
  }, [bibleData, trimmed, scope, currentBookId, visibleCount]);

  return (
    <section className="page-container" aria-label="개역개정 구절 검색">
      <h2 className="section-heading">말씀 검색</h2>
      <p className="section-sub">
        {activeTranslationName}에서 구절 주소(예: 요 3:16, 시편 23)로 바로 이동하거나 단어를 검색합니다.
      </p>

      <form
        className="search-input-wrap"
        onSubmit={(e) => {
          e.preventDefault();
          if (parsedRef) {
            onJumpToVerse(parsedRef.bookId, parsedRef.chapter, parsedRef.verse);
          }
        }}
      >
        <Search size={18} />
        <input
          id="bible-search-input"
          type="text"
          className="search-input"
          placeholder="검색어 또는 구절 입력 (예: 사랑, 느헤미야 10장, 요 3:16)"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setVisibleCount(PAGE_SIZE);
          }}
        />
        {query && (
          <button
            type="button"
            className="icon-btn"
            aria-label="검색어 지우기"
            onClick={() => setQuery('')}
            style={{ position: 'absolute', right: 6, width: 32, height: 32 }}
          >
            <X size={16} />
          </button>
        )}
      </form>

      {/* Direct Reference Jump Card */}
      {parsedRef && (
        <button
          type="button"
          className="search-result-item"
          style={{
            marginBottom: 16,
            borderColor: 'var(--accent)',
            backgroundColor: 'var(--accent-soft)',
          }}
          onClick={() => onJumpToVerse(parsedRef.bookId, parsedRef.chapter, parsedRef.verse)}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
            <span className="search-result-ref" style={{ marginBottom: 0 }}>
              구절 바로가기 · {formatChapterLabel(parsedRef.bookId, parsedRef.chapter)}
              {parsedRef.hasExplicitVerse
                ? parsedRef.endVerse
                  ? ` ${parsedRef.verse}-${parsedRef.endVerse}절`
                  : ` ${parsedRef.verse}절`
                : ' 1절'}
            </span>
            <ArrowRight size={16} style={{ color: 'var(--accent)' }} />
          </div>
          {directRefVerseText && (
            <div className="search-result-text font-scripture-serif">{directRefVerseText}</div>
          )}
        </button>
      )}

      {!hasLocalText ? (
        <div
          className="surface-card"
          style={{
            textAlign: 'center',
            padding: '40px 24px',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 12,
          }}
        >
          <FileUp size={26} style={{ color: 'var(--accent)' }} />
          <div style={{ fontSize: 15.5, fontWeight: 700 }}>
            전체 본문 키워드 검색을 위해 개역개정 파일을 불러와 주세요
          </div>
          <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-secondary)', maxWidth: 420 }}>
            구절 주소 입력(예: <code>요 3:16</code>)을 통한 바로가기는 지금도 가능하며, 개역개정
            파일을 불러오면 66권 전체 키워드 검색이 즉시 동작합니다.
          </p>
          <button
            type="button"
            className="btn-primary"
            style={{ marginTop: 4 }}
            onClick={() => onOpenConnectModal('file')}
          >
            <FileUp size={15} />
            개역개정 파일 불러오기
          </button>
        </div>
      ) : (
        <>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 10,
              marginBottom: 18,
            }}
          >
            <div className="segmented-tabs">
              {[
                { id: 'all', label: '전체' },
                { id: 'OT', label: '구약' },
                { id: 'NT', label: '신약' },
                { id: 'current', label: `${BOOKS_META[currentBookId]?.name}` },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`segmented-tab ${scope === opt.id ? 'active' : ''}`}
                  onClick={() => {
                    setScope(opt.id);
                    setVisibleCount(PAGE_SIZE);
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {trimmed.length >= 2 && (
              <span
                style={{
                  fontSize: 13,
                  color: 'var(--text-secondary)',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                검색 결과 <strong style={{ color: 'var(--accent)' }}>{totalMatches.toLocaleString()}</strong>절
              </span>
            )}
          </div>

          {trimmed.length < 2 && !parsedRef ? (
            <div className="surface-card">
              <div
                style={{
                  fontSize: 13,
                  fontWeight: 600,
                  color: 'var(--text-secondary)',
                  marginBottom: 12,
                }}
              >
                자주 찾는 주제어
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {SUGGESTED_KEYWORDS.map((kw) => (
                  <button
                    key={kw}
                    type="button"
                    className="btn-secondary"
                    style={{ padding: '7px 13px', fontSize: 13.5 }}
                    onClick={() => setQuery(kw)}
                  >
                    {kw}
                  </button>
                ))}
              </div>
            </div>
          ) : results.length === 0 && !parsedRef ? (
            <div className="surface-card" style={{ textAlign: 'center', padding: '44px 20px' }}>
              <p style={{ margin: 0, fontSize: 15, color: 'var(--text-secondary)' }}>
                &ldquo;{trimmed}&rdquo;와 일치하는 구절을 찾지 못했습니다.
              </p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {results.map((item) => (
                <button
                  key={`${item.bookId}-${item.chapter}-${item.verse}`}
                  type="button"
                  className="search-result-item"
                  onClick={() => onJumpToVerse(item.bookId, item.chapter, item.verse)}
                >
                  <div className="search-result-ref">
                    {formatVerseRef(item.bookId, item.chapter, item.verse)}
                  </div>
                  <div className="search-result-text font-scripture-serif">
                    {highlightMatches(item.text, trimmed)}
                  </div>
                </button>
              ))}

              {results.length < totalMatches && (
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ marginTop: 8, width: '100%', padding: '12px' }}
                  onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                >
                  더 보기 ({results.length.toLocaleString()} / {totalMatches.toLocaleString()}절)
                </button>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
