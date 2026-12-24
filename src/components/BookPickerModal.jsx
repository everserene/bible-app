import React, { useMemo, useState } from 'react';
import { ArrowLeft, Clock, Search, X } from 'lucide-react';
import {
  BOOKS_META,
  formatChapterLabel,
  makeChapterKey,
  parseVerseReference,
} from '../data/booksMeta';

export default function BookPickerModal({
  currentBookId,
  currentChapter,
  readChapters,
  history,
  onSelect,
  onClose,
}) {
  const [testament, setTestament] = useState(BOOKS_META[currentBookId]?.testament || 'OT');
  const [selectedBookId, setSelectedBookId] = useState(null);
  const [filterText, setFilterText] = useState('');

  const parsedRef = useMemo(() => parseVerseReference(filterText), [filterText]);

  const filteredBooks = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) {
      return BOOKS_META.filter((b) => b.testament === testament);
    }
    return BOOKS_META.filter(
      (b) =>
        b.name.toLowerCase().includes(q) ||
        b.abbr.toLowerCase().includes(q) ||
        b.aliases.some((a) => a.toLowerCase().includes(q))
    );
  }, [testament, filterText]);

  const activeBook = selectedBookId !== null ? BOOKS_META[selectedBookId] : null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-panel"
        role="dialog"
        aria-modal="true"
        aria-label="성경 권과 장 선택"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {activeBook && (
              <button
                type="button"
                className="icon-btn"
                aria-label="책 목록으로"
                onClick={() => setSelectedBookId(null)}
              >
                <ArrowLeft size={18} />
              </button>
            )}
            <h2>{activeBook ? `${activeBook.name} — 장 선택` : '성경 목차 (66권)'}</h2>
          </div>
          <button type="button" className="icon-btn" aria-label="닫기" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          {!activeBook ? (
            <>
              <div className="search-input-wrap">
                <Search size={17} />
                <input
                  id="book-picker-search"
                  type="text"
                  className="search-input"
                  placeholder="책 이름 또는 구절 바로가기 (예: 시편 23, 요 3:16)"
                  value={filterText}
                  onChange={(e) => setFilterText(e.target.value)}
                  autoFocus
                />
              </div>

              {parsedRef && (
                <button
                  type="button"
                  className="surface-card"
                  style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '12px 16px',
                    marginBottom: 16,
                    borderColor: 'var(--accent)',
                    backgroundColor: 'var(--accent-soft)',
                    textAlign: 'left',
                  }}
                  onClick={() => {
                    onSelect(parsedRef.bookId, parsedRef.chapter, parsedRef.verse);
                    onClose();
                  }}
                >
                  <div>
                    <div style={{ fontSize: 12, color: 'var(--accent)', fontWeight: 600 }}>
                      구절 바로 이동
                    </div>
                    <div style={{ fontSize: 15, fontWeight: 700, marginTop: 2 }}>
                      {formatChapterLabel(parsedRef.bookId, parsedRef.chapter)}
                      {parsedRef.hasExplicitVerse ? ` ${parsedRef.verse}절` : ''}
                    </div>
                  </div>
                  <span className="btn-primary" style={{ padding: '6px 12px', fontSize: 12.5 }}>
                    이동
                  </span>
                </button>
              )}

              {history.length > 0 && !filterText.trim() && (
                <div style={{ marginBottom: 18 }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      fontSize: 12,
                      fontWeight: 600,
                      color: 'var(--text-muted)',
                      marginBottom: 8,
                    }}
                  >
                    <Clock size={13} />
                    최근 읽은 곳
                  </div>
                  <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
                    {history.slice(0, 6).map((item) => (
                      <button
                        key={`${item.bookId}-${item.chapter}`}
                        type="button"
                        className="btn-secondary"
                        style={{ padding: '6px 11px', fontSize: 12.5 }}
                        onClick={() => {
                          onSelect(item.bookId, item.chapter, item.verse || 1);
                          onClose();
                        }}
                      >
                        {formatChapterLabel(item.bookId, item.chapter)}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {!filterText.trim() && (
                <div style={{ marginBottom: 14 }}>
                  <div className="segmented-tabs">
                    <button
                      type="button"
                      className={`segmented-tab ${testament === 'OT' ? 'active' : ''}`}
                      onClick={() => setTestament('OT')}
                    >
                      구약성경 (39권)
                    </button>
                    <button
                      type="button"
                      className={`segmented-tab ${testament === 'NT' ? 'active' : ''}`}
                      onClick={() => setTestament('NT')}
                    >
                      신약성경 (27권)
                    </button>
                  </div>
                </div>
              )}

              <div className="book-grid">
                {filteredBooks.map((book) => {
                  let readCount = 0;
                  for (let c = 1; c <= book.chapters; c += 1) {
                    if (readChapters[makeChapterKey(book.id, c)]) readCount += 1;
                  }
                  return (
                    <button
                      key={book.id}
                      type="button"
                      className={`book-chip ${book.id === currentBookId ? 'active' : ''}`}
                      onClick={() => setSelectedBookId(book.id)}
                    >
                      <span className="book-chip-name">{book.name}</span>
                      <span className="book-chip-meta">
                        {book.chapters}
                        {book.id === 18 ? '편' : '장'}
                        {readCount > 0 ? ` · ${readCount}완료` : ''}
                      </span>
                    </button>
                  );
                })}
              </div>
            </>
          ) : (
            <>
              <p style={{ margin: '0 0 14px', fontSize: 13, color: 'var(--text-muted)' }}>
                {activeBook.category} · 총 {activeBook.chapters}
                {activeBook.id === 18 ? '편' : '장'} (녹색 점은 읽기 완료한 장입니다)
              </p>
              <div className="chapter-grid">
                {Array.from({ length: activeBook.chapters }, (_, i) => i + 1).map((ch) => {
                  const isCurrent = activeBook.id === currentBookId && ch === currentChapter;
                  const isRead = Boolean(readChapters[makeChapterKey(activeBook.id, ch)]);
                  return (
                    <button
                      key={ch}
                      type="button"
                      className={`chapter-cell ${isCurrent ? 'active' : ''} ${isRead ? 'read' : ''}`}
                      onClick={() => {
                        onSelect(activeBook.id, ch, 1);
                        onClose();
                      }}
                    >
                      {ch}
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
