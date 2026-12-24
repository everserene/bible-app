import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Bookmark,
  Download,
  Highlighter,
  NotebookPen,
  Trash2,
} from 'lucide-react';
import { formatVerseRef, parseVerseKey } from '../data/booksMeta';
import { exportPersonalBackup } from '../utils/storage';

const COLOR_LABELS = {
  all: '전체',
  amber: '노랑',
  sage: '초록',
  sky: '하늘',
  rose: '분홍',
  stone: '회갈',
};

export default function LibraryView({
  bibleData,
  highlights,
  bookmarks,
  notes,
  onJumpToVerse,
  onRemoveHighlight,
  onRemoveBookmark,
  onSaveNote,
  onNotify,
}) {
  const [tab, setTab] = useState('highlights'); // 'highlights' | 'bookmarks' | 'notes'
  const [colorFilter, setColorFilter] = useState('all');
  const [editingKey, setEditingKey] = useState(null);
  const [editDraft, setEditDraft] = useState('');

  const getVerseText = (key) => {
    const { bookId, chapter, verse } = parseVerseKey(key);
    return bibleData?.[bookId]?.chapters?.[chapter - 1]?.[verse - 1] || '';
  };

  const highlightItems = useMemo(() => {
    return Object.entries(highlights)
      .filter(([, val]) => colorFilter === 'all' || val.color === colorFilter)
      .sort((a, b) => (b[1].updatedAt || 0) - (a[1].updatedAt || 0));
  }, [highlights, colorFilter]);

  const bookmarkItems = useMemo(() => {
    return Object.entries(bookmarks).sort((a, b) => (b[1].createdAt || 0) - (a[1].createdAt || 0));
  }, [bookmarks]);

  const noteItems = useMemo(() => {
    return Object.entries(notes).sort((a, b) => (b[1].updatedAt || 0) - (a[1].updatedAt || 0));
  }, [notes]);

  const handleDownloadBackup = () => {
    const backup = exportPersonalBackup();
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bible-archive-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('하이라이트·북마크·묵상 노트 백업 파일을 저장했습니다.');
  };

  return (
    <section className="page-container" aria-label="내 말씀 보관함">
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: 12,
          flexWrap: 'wrap',
          marginBottom: 18,
        }}
      >
        <div>
          <h2 className="section-heading">내 보관함</h2>
          <p className="section-sub" style={{ marginBottom: 0 }}>
            성경을 읽으며 표시한 하이라이트, 북마크, 묵상 노트가 자동으로 저장됩니다.
          </p>
        </div>
        <button type="button" className="btn-secondary" onClick={handleDownloadBackup}>
          <Download size={15} />
          기록 백업 (JSON)
        </button>
      </div>

      <div style={{ marginBottom: 18 }}>
        <div className="segmented-tabs">
          <button
            type="button"
            className={`segmented-tab ${tab === 'highlights' ? 'active' : ''}`}
            onClick={() => setTab('highlights')}
          >
            하이라이트 ({Object.keys(highlights).length})
          </button>
          <button
            type="button"
            className={`segmented-tab ${tab === 'bookmarks' ? 'active' : ''}`}
            onClick={() => setTab('bookmarks')}
          >
            북마크 ({bookmarkItems.length})
          </button>
          <button
            type="button"
            className={`segmented-tab ${tab === 'notes' ? 'active' : ''}`}
            onClick={() => setTab('notes')}
          >
            묵상 노트 ({noteItems.length})
          </button>
        </div>
      </div>

      {/* Highlights Tab */}
      {tab === 'highlights' && (
        <>
          <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap', marginBottom: 16 }}>
            {Object.entries(COLOR_LABELS).map(([cid, label]) => (
              <button
                key={cid}
                type="button"
                className="btn-secondary"
                style={{
                  padding: '6px 12px',
                  fontSize: 12.5,
                  borderColor: colorFilter === cid ? 'var(--accent)' : undefined,
                  backgroundColor: colorFilter === cid ? 'var(--accent-soft)' : undefined,
                  color: colorFilter === cid ? 'var(--accent)' : undefined,
                }}
                onClick={() => setColorFilter(cid)}
              >
                {cid !== 'all' && (
                  <span
                    style={{
                      width: 10,
                      height: 10,
                      borderRadius: 999,
                      backgroundColor: `var(--swatch-${cid})`,
                      display: 'inline-block',
                    }}
                  />
                )}
                {label}
              </button>
            ))}
          </div>

          {highlightItems.length === 0 ? (
            <EmptyBox
              icon={<Highlighter size={26} />}
              title="저장된 하이라이트가 없습니다"
              desc="성경 본문에서 마음에 남는 구절을 눌러 형광펜 색상을 선택해보세요."
            />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {highlightItems.map(([key, val]) => {
                const { bookId, chapter, verse } = parseVerseKey(key);
                return (
                  <div
                    key={key}
                    className="surface-card"
                    style={{ padding: '16px 18px', borderLeft: `4px solid var(--swatch-${val.color})` }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        marginBottom: 8,
                      }}
                    >
                      <button
                        type="button"
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 5,
                          fontSize: 13.5,
                          fontWeight: 700,
                          color: 'var(--accent)',
                        }}
                        onClick={() => onJumpToVerse(bookId, chapter, verse)}
                      >
                        {formatVerseRef(bookId, chapter, verse)}
                        <ArrowUpRight size={14} />
                      </button>
                      <button
                        type="button"
                        className="btn-ghost-danger"
                        onClick={() => onRemoveHighlight(key)}
                      >
                        <Trash2 size={14} />
                        삭제
                      </button>
                    </div>
                    <p
                      className="font-scripture-serif"
                      style={{ margin: 0, fontSize: 15.5, lineHeight: 1.75 }}
                    >
                      {getVerseText(key)}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Bookmarks Tab */}
      {tab === 'bookmarks' && (
        <>
          {bookmarkItems.length === 0 ? (
            <EmptyBox
              icon={<Bookmark size={26} />}
              title="저장된 북마크가 없습니다"
              desc="다시 찾고 싶은 구절을 누르고 북마크 아이콘을 선택해 보관하세요."
            />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {bookmarkItems.map(([key]) => {
                const { bookId, chapter, verse } = parseVerseKey(key);
                return (
                  <div key={key} className="surface-card" style={{ padding: '16px 18px' }}>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        marginBottom: 8,
                      }}
                    >
                      <button
                        type="button"
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 5,
                          fontSize: 13.5,
                          fontWeight: 700,
                          color: 'var(--accent)',
                        }}
                        onClick={() => onJumpToVerse(bookId, chapter, verse)}
                      >
                        <Bookmark size={14} fill="currentColor" />
                        {formatVerseRef(bookId, chapter, verse)}
                        <ArrowUpRight size={14} />
                      </button>
                      <button
                        type="button"
                        className="btn-ghost-danger"
                        onClick={() => onRemoveBookmark(key)}
                      >
                        <Trash2 size={14} />
                        해제
                      </button>
                    </div>
                    <p
                      className="font-scripture-serif"
                      style={{ margin: 0, fontSize: 15.5, lineHeight: 1.75 }}
                    >
                      {getVerseText(key)}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Meditation Notes Tab */}
      {tab === 'notes' && (
        <>
          {noteItems.length === 0 ? (
            <EmptyBox
              icon={<NotebookPen size={26} />}
              title="작성한 묵상 노트가 없습니다"
              desc="본문 구절을 눌러 나만의 묵상과 기도를 기록해보세요."
            />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {noteItems.map(([key, val]) => {
                const { bookId, chapter, verse } = parseVerseKey(key);
                const isEditing = editingKey === key;
                return (
                  <div key={key} className="surface-card" style={{ padding: '16px 18px' }}>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        marginBottom: 8,
                        gap: 8,
                      }}
                    >
                      <button
                        type="button"
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 5,
                          fontSize: 13.5,
                          fontWeight: 700,
                          color: 'var(--accent)',
                        }}
                        onClick={() => onJumpToVerse(bookId, chapter, verse)}
                      >
                        {formatVerseRef(bookId, chapter, verse)}
                        <ArrowUpRight size={14} />
                      </button>
                      <div style={{ display: 'flex', gap: 6 }}>
                        {!isEditing && (
                          <button
                            type="button"
                            className="btn-secondary"
                            style={{ padding: '5px 10px', fontSize: 12.5 }}
                            onClick={() => {
                              setEditingKey(key);
                              setEditDraft(val.text);
                            }}
                          >
                            수정
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn-ghost-danger"
                          onClick={() => onSaveNote(key, '')}
                        >
                          <Trash2 size={14} />
                          삭제
                        </button>
                      </div>
                    </div>

                    <p
                      className="font-scripture-serif"
                      style={{
                        margin: '0 0 12px',
                        fontSize: 14,
                        lineHeight: 1.65,
                        color: 'var(--text-secondary)',
                        paddingLeft: 10,
                        borderLeft: '2px solid var(--border-strong)',
                      }}
                    >
                      {getVerseText(key)}
                    </p>

                    {isEditing ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        <textarea
                          value={editDraft}
                          onChange={(e) => setEditDraft(e.target.value)}
                          style={{
                            width: '100%',
                            minHeight: 84,
                            padding: '10px 12px',
                            borderRadius: 10,
                            border: '1px solid var(--border-strong)',
                            backgroundColor: 'var(--bg-page)',
                            fontSize: 14,
                            lineHeight: 1.6,
                          }}
                        />
                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                          <button
                            type="button"
                            className="btn-secondary"
                            onClick={() => setEditingKey(null)}
                          >
                            취소
                          </button>
                          <button
                            type="button"
                            className="btn-primary"
                            onClick={() => {
                              onSaveNote(key, editDraft.trim());
                              setEditingKey(null);
                            }}
                          >
                            저장
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div style={{ fontSize: 14.5, lineHeight: 1.7, whiteSpace: 'pre-wrap' }}>
                        {val.text}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </section>
  );
}

function EmptyBox({ icon, title, desc }) {
  return (
    <div
      className="surface-card"
      style={{
        textAlign: 'center',
        padding: '48px 24px',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 10,
      }}
    >
      <div style={{ color: 'var(--text-muted)' }}>{icon}</div>
      <div style={{ fontSize: 15.5, fontWeight: 600 }}>{title}</div>
      <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-secondary)', maxWidth: 360 }}>
        {desc}
      </p>
    </div>
  );
}
