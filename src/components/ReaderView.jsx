import React, { useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  FileUp,
  FolderGit2,
  Globe,
  Image as ImageIcon,
  Languages,
  NotebookPen,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import {
  BOOKS_META,
  formatChapterLabel,
  formatVerseRef,
  makeChapterKey,
  makeVerseKey,
} from '../data/booksMeta';

const HIGHLIGHT_OPTIONS = [
  { id: 'amber', label: '노랑', cssVar: 'var(--swatch-amber)' },
  { id: 'sage', label: '초록', cssVar: 'var(--swatch-sage)' },
  { id: 'sky', label: '하늘', cssVar: 'var(--swatch-sky)' },
  { id: 'rose', label: '분홍', cssVar: 'var(--swatch-rose)' },
  { id: 'stone', label: '회갈', cssVar: 'var(--swatch-stone)' },
];

export default function ReaderView({
  verses,
  secondaryVerses,
  englishVerseMap,
  hasSource,
  isLoadingChapter,
  chapterError,
  activeTranslationName,
  secondaryTranslationName,
  bookId,
  chapter,
  focusVerse,
  pulseNonce,
  settings,
  highlights,
  bookmarks,
  notes,
  readChapters,
  resumeBanner,
  onDismissResumeBanner,
  onNavigate,
  onVisibleVerseChange,
  onSetHighlight,
  onToggleBookmark,
  onSaveNote,
  onToggleChapterRead,
  onCreateVerseCard,
  onOpenStudy,
  onOpenConnectModal,
  isRecording,
  onStartRecording,
  onRetryChapter,
  onCopySuccess,
}) {
  const [selection, setSelection] = useState(null); // { chapterKey, verse }
  const [editingNote, setEditingNote] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');
  const [lastHighlightColor, setLastHighlightColor] = useState('amber');
  const verseRefs = useRef({});
  const scrollTimerRef = useRef(null);
  const longPressTimerRef = useRef(null);
  const pointerStartRef = useRef(null);
  const longPressTriggeredRef = useRef(false);

  const bookMeta = BOOKS_META[bookId];
  const chapterKey = makeChapterKey(bookId, chapter);
  const isChapterRead = Boolean(readChapters[chapterKey]);
  const selectedVerse = selection?.chapterKey === chapterKey ? selection.verse : null;
  const setSelectedVerse = (v) => setSelection(v ? { chapterKey, verse: v } : null);

  // Clean up any pending long-press timer on unmount or chapter change
  useEffect(() => {
    return () => {
      if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
    };
  }, [bookId, chapter]);

  // Scroll to target verse when jumping from search, bookmark, or resume
  useEffect(() => {
    if (!focusVerse) return;
    const targetEl = verseRefs.current[focusVerse];
    if (targetEl) {
      requestAnimationFrame(() => {
        targetEl.scrollIntoView({ behavior: focusVerse === 1 ? 'auto' : 'smooth', block: 'center' });
      });
    } else if (focusVerse === 1) {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, [bookId, chapter, focusVerse, pulseNonce, verses.length]);

  // Track currently visible top verse on scroll to save accurate resume position
  useEffect(() => {
    if (!hasSource || verses.length === 0) return undefined;
    const handleScroll = () => {
      if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
      scrollTimerRef.current = setTimeout(() => {
        let topVisibleVerse = 1;
        for (let v = 1; v <= verses.length; v += 1) {
          const el = verseRefs.current[v];
          if (!el) continue;
          const rect = el.getBoundingClientRect();
          if (rect.bottom > 90) {
            topVisibleVerse = v;
            break;
          }
        }
        onVisibleVerseChange(topVisibleVerse, window.scrollY);
      }, 280);
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', handleScroll);
      if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
    };
  }, [bookId, chapter, hasSource, verses.length, onVisibleVerseChange]);

  // Keyboard shortcuts Left/Right for chapter navigation when not typing
  useEffect(() => {
    const onKeyDown = (e) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName)) return;
      if (e.key === 'ArrowLeft') goPrevChapter();
      if (e.key === 'ArrowRight') goNextChapter();
      if (e.key === 'Escape') {
        setSelectedVerse(null);
        setEditingNote(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  function getPrevChapterTarget() {
    if (chapter > 1) return { bookId, chapter: chapter - 1 };
    if (bookId > 0) {
      const prevBook = BOOKS_META[bookId - 1];
      return { bookId: bookId - 1, chapter: prevBook.chapters };
    }
    return null;
  }

  function getNextChapterTarget() {
    if (chapter < bookMeta.chapters) return { bookId, chapter: chapter + 1 };
    if (bookId < BOOKS_META.length - 1) {
      return { bookId: bookId + 1, chapter: 1 };
    }
    return null;
  }

  const prevTarget = getPrevChapterTarget();
  const nextTarget = getNextChapterTarget();

  function goPrevChapter() {
    if (prevTarget) onNavigate(prevTarget.bookId, prevTarget.chapter, 1);
  }

  function goNextChapter() {
    if (nextTarget) onNavigate(nextTarget.bookId, nextTarget.chapter, 1);
  }

  const selectedKey = selectedVerse ? makeVerseKey(bookId, chapter, selectedVerse) : null;
  const selectedText = selectedVerse ? verses[selectedVerse - 1] || '' : '';
  const selectedHighlight = selectedKey ? highlights[selectedKey]?.color : null;
  const selectedBookmarked = selectedKey ? Boolean(bookmarks[selectedKey]) : false;
  const selectedNote = selectedKey ? notes[selectedKey]?.text || '' : '';

  const openVerseMenu = (vNum) => {
    setSelectedVerse(vNum);
    setEditingNote(false);
    const key = makeVerseKey(bookId, chapter, vNum);
    setNoteDraft(notes[key]?.text || '');
  };

  const cancelLongPress = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const handleVersePointerDown = (vNum, e) => {
    if (e.button && e.button !== 0) return;
    longPressTriggeredRef.current = false;
    pointerStartRef.current = { x: e.clientX, y: e.clientY };
    cancelLongPress();
    longPressTimerRef.current = setTimeout(() => {
      longPressTriggeredRef.current = true;
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(18);
      }
      openVerseMenu(vNum);
    }, 430);
  };

  const handleVersePointerMove = (e) => {
    if (!pointerStartRef.current || !longPressTimerRef.current) return;
    const dx = Math.abs(e.clientX - pointerStartRef.current.x);
    const dy = Math.abs(e.clientY - pointerStartRef.current.y);
    if (dx > 10 || dy > 10) {
      cancelLongPress();
    }
  };

  const handleVersePointerUp = () => {
    cancelLongPress();
    pointerStartRef.current = null;
  };

  const handleVerseShortTap = (vNum) => {
    // Ignore click immediately following a long press that opened the menu
    if (longPressTriggeredRef.current) {
      longPressTriggeredRef.current = false;
      return;
    }
    // If the floating menu is already open, tapping another verse closes it and highlights cleanly
    if (selectedVerse !== null) {
      setSelectedVerse(null);
      setEditingNote(false);
    }
    const key = makeVerseKey(bookId, chapter, vNum);
    const existingColor = highlights[key]?.color;
    onSetHighlight(key, existingColor ? null : lastHighlightColor);
  };

  const handleCopySelected = async () => {
    if (!selectedVerse) return;
    const ref = formatVerseRef(bookId, chapter, selectedVerse);
    const formatted = `"${selectedText}" — ${ref} (${activeTranslationName})`;
    try {
      await navigator.clipboard.writeText(formatted);
      onCopySuccess(`${ref} 구절을 복사했습니다.`);
    } catch {
      onCopySuccess('복사 권한이 없어 클립보드에 접근할 수 없습니다.');
    }
    setSelectedVerse(null);
  };

  const handleSaveNoteSubmit = () => {
    if (!selectedKey) return;
    onSaveNote(selectedKey, noteDraft.trim());
    setEditingNote(false);
    onCopySuccess(noteDraft.trim() ? '묵상 노트를 저장했습니다.' : '묵상 노트를 삭제했습니다.');
  };

  const fontClass = settings.fontFamily === 'serif' ? 'font-scripture-serif' : 'font-scripture-sans';

  return (
    <article className="reader-container" aria-label="개역개정 성경 본문 읽기">
      {resumeBanner && (
        <div className="resume-banner" role="status">
          <div className="resume-banner-info">
            <RotateCcw size={15} style={{ color: 'var(--accent)', flexShrink: 0 }} />
            <span>
              이전 보던 곳에서 이어 읽고 있습니다 · <strong>{resumeBanner}</strong>
            </span>
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label="알림 닫기"
            onClick={onDismissResumeBanner}
            style={{ width: 28, height: 28 }}
          >
            <X size={15} />
          </button>
        </div>
      )}

      <header className="reader-chapter-head">
        <span className="reader-meta-tag">
          {bookMeta.testament === 'OT' ? '구약성경' : '신약성경'} · {bookMeta.category}
        </span>
        <h2 className={`reader-chapter-title ${fontClass}`}>{formatChapterLabel(bookId, chapter)}</h2>
        <div className="reader-chapter-sub">
          <span>{activeTranslationName}</span>
          {settings.parallelMode && secondaryVerses && (
            <>
              <span>·</span>
              <span>대조: {secondaryTranslationName}</span>
            </>
          )}
          {hasSource && verses.length > 0 && (
            <>
              <span>·</span>
              <span>총 {verses.length}절</span>
            </>
          )}
        </div>

        <button
          id="chapter-record-btn"
          type="button"
          className={`record-chapter-pill ${isRecording ? 'recording' : ''}`}
          onClick={onStartRecording}
        >
          <span
            className={`rec-dot ${isRecording ? '' : 'paused'}`}
            style={{ width: 9, height: 9, backgroundColor: isRecording ? 'var(--danger)' : '#c8463b' }}
            aria-hidden="true"
          />
          <span>{isRecording ? '녹음 진행 중 (상단 바에서 정지)' : '성경 읽기 녹음'}</span>
        </button>
      </header>

      {/* State 1: No NKRV source connected yet */}
      {!hasSource ? (
        <div
          id="nkrv-onboarding-card"
          className="surface-card"
          style={{
            padding: '36px 26px',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 14,
          }}
        >
          <div
            style={{
              width: 52,
              height: 52,
              borderRadius: 14,
              backgroundColor: 'var(--accent-soft)',
              color: 'var(--accent)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <FileUp size={24} />
          </div>

          <h3 className={fontClass} style={{ margin: 0, fontSize: 21, fontWeight: 700 }}>
            개역개정 본문을 연결해 주세요
          </h3>

          <p
            style={{
              margin: 0,
              fontSize: 14,
              lineHeight: 1.75,
              color: 'var(--text-secondary)',
              maxWidth: 480,
              wordBreak: 'keep-all',
            }}
          >
            <strong>개역개정판</strong>은 대한성서공회 저작권 보호 대상이므로 본문을 앱에 무단으로
            내장하지 않았습니다. 보유하신 개역개정 파일(JSON · TXT · CSV · XML)을 불러오거나
            정식 성경 API를 연결하면 66권 읽기, 검색, 하이라이트, 묵상 노트, 말씀 카드 기능이 모두
            활성화됩니다.
          </p>

          <div
            style={{
              display: 'flex',
              gap: 10,
              flexWrap: 'wrap',
              justifyContent: 'center',
              marginTop: 6,
            }}
          >
            <button
              id="onboarding-connect-github-btn"
              type="button"
              className="btn-primary"
              style={{ padding: '11px 18px' }}
              onClick={() => onOpenConnectModal('github')}
            >
              <FolderGit2 size={16} />
              GitHub 저장소 연결 (everserene/script)
            </button>

            <button
              id="onboarding-import-file-btn"
              type="button"
              className="btn-secondary"
              style={{ padding: '11px 18px' }}
              onClick={() => onOpenConnectModal('file')}
            >
              <FileUp size={16} />
              로컬 파일 불러오기
            </button>

            <button
              id="onboarding-connect-api-btn"
              type="button"
              className="btn-secondary"
              style={{ padding: '11px 18px' }}
              onClick={() => onOpenConnectModal('api')}
            >
              <Globe size={16} />
              성경 API 연결
            </button>
          </div>

          <div
            style={{
              marginTop: 8,
              padding: '10px 14px',
              borderRadius: 10,
              backgroundColor: 'var(--bg-subtle)',
              fontSize: 12.5,
              color: 'var(--text-muted)',
              maxWidth: 480,
            }}
          >
            한 번 불러온 파일은 브라우저 내부 저장소(IndexedDB)에 안전하게 저장되어 다음 접속 시에도
            오프라인으로 바로 열립니다. 통독표와 화면 설정, 말씀 카드 제작은 지금도 바로 이용하실 수 있습니다.
          </div>
        </div>
      ) : isLoadingChapter ? (
        <div className="surface-card" style={{ textAlign: 'center', padding: '48px 20px' }}>
          <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 6 }}>
            {formatChapterLabel(bookId, chapter)} 본문을 불러오는 중...
          </div>
          <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
            연결된 개역개정 API에서 본문을 가져오고 있습니다.
          </div>
        </div>
      ) : chapterError ? (
        <div className="surface-card" style={{ textAlign: 'center', padding: '40px 20px' }}>
          <p style={{ margin: '0 0 14px', color: 'var(--danger)', fontWeight: 600, fontSize: 14.5 }}>
            {chapterError}
          </p>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
            <button type="button" className="btn-primary" onClick={onRetryChapter}>
              다시 시도
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => onOpenConnectModal('api')}
            >
              API 설정 확인
            </button>
          </div>
        </div>
      ) : (
        <div
          className={`verse-list ${fontClass}`}
          style={{
            fontSize: `${settings.fontSize}px`,
            lineHeight: settings.lineHeight,
          }}
        >
          {verses.length === 0 ? (
            <div className="surface-card" style={{ textAlign: 'center', padding: '42px 20px' }}>
              <p style={{ margin: '0 0 14px', color: 'var(--text-secondary)', fontSize: 15 }}>
                불러온 개역개정 파일에 {formatChapterLabel(bookId, chapter)} 본문이 포함되어 있지 않습니다.
              </p>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => onOpenConnectModal('file')}
              >
                다른 파일 불러오기
              </button>
            </div>
          ) : (
            verses.map((text, idx) => {
              const vNum = idx + 1;
              const vKey = makeVerseKey(bookId, chapter, vNum);
              const hl = highlights[vKey]?.color;
              const isBookmarked = Boolean(bookmarks[vKey]);
              const note = notes[vKey];
              const isSelected = selectedVerse === vNum;
              const isPulse = focusVerse === vNum && pulseNonce > 0;
              const secText = secondaryVerses?.[idx];

              return (
                <div
                  key={vNum}
                  id={`verse-${vNum}`}
                  ref={(el) => {
                    verseRefs.current[vNum] = el;
                  }}
                  role="button"
                  tabIndex={0}
                  onPointerDown={(e) => handleVersePointerDown(vNum, e)}
                  onPointerMove={handleVersePointerMove}
                  onPointerUp={handleVersePointerUp}
                  onPointerCancel={handleVersePointerUp}
                  onPointerLeave={handleVersePointerUp}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    cancelLongPress();
                    longPressTriggeredRef.current = true;
                    openVerseMenu(vNum);
                  }}
                  onClick={() => handleVerseShortTap(vNum)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && e.shiftKey) {
                      e.preventDefault();
                      openVerseMenu(vNum);
                    } else if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleVerseShortTap(vNum);
                    }
                  }}
                  className={[
                    'verse-row',
                    hl ? `hl-${hl}` : '',
                    isSelected ? 'selected' : '',
                    isPulse ? 'pulse-target' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                >
                  <div className="verse-num-col">
                    <span className="verse-num">{vNum}</span>
                    {(isBookmarked || note) && (
                      <span className="verse-markers">
                        {isBookmarked && <Bookmark size={11} fill="currentColor" />}
                        {note && <NotebookPen size={11} />}
                      </span>
                    )}
                  </div>

                  <div className="verse-body">
                    <div>{text || '—'}</div>

                    {settings.englishOverlay &&
                      settings.englishOverlay !== 'none' &&
                      englishVerseMap?.get(vNum) && (
                        <div className="verse-english-line">
                          <span className="verse-parallel-label">{settings.englishOverlay}</span>
                          <span>{englishVerseMap.get(vNum)}</span>
                        </div>
                      )}

                    {settings.parallelMode && secText && (
                      <div className="verse-parallel-second">
                        <span className="verse-parallel-label">{secondaryTranslationName}</span>
                        <span>{secText}</span>
                      </div>
                    )}

                    {note && (
                      <div
                        className="verse-note-preview"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedVerse(vNum);
                          setNoteDraft(note.text);
                          setEditingNote(true);
                        }}
                      >
                        <NotebookPen
                          size={14}
                          style={{ color: 'var(--accent)', flexShrink: 0, marginTop: 2 }}
                        />
                        <span>{note.text}</span>
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Chapter Completion + Prev / Next Controls */}
      <footer className="chapter-footer">
        <button
          id="toggle-chapter-read-btn"
          type="button"
          className={`complete-chapter-btn ${isChapterRead ? 'completed' : ''}`}
          onClick={() => onToggleChapterRead(bookId, chapter)}
        >
          <CheckCircle2 size={18} />
          {isChapterRead
            ? `${formatChapterLabel(bookId, chapter)} 읽기 완료됨 (취소하려면 클릭)`
            : `${formatChapterLabel(bookId, chapter)} 읽기 완료 표시`}
        </button>

        <div className="chapter-nav-pair">
          <button
            id="prev-chapter-btn"
            type="button"
            className="chapter-nav-btn"
            disabled={!prevTarget}
            onClick={goPrevChapter}
          >
            <ChevronLeft size={18} style={{ flexShrink: 0 }} />
            <span className="chapter-nav-label">
              <small>이전 장</small>
              <strong>
                {prevTarget ? formatChapterLabel(prevTarget.bookId, prevTarget.chapter) : '처음'}
              </strong>
            </span>
          </button>

          <button
            id="next-chapter-btn"
            type="button"
            className="chapter-nav-btn next"
            disabled={!nextTarget}
            onClick={goNextChapter}
          >
            <span className="chapter-nav-label">
              <small>다음 장</small>
              <strong>
                {nextTarget ? formatChapterLabel(nextTarget.bookId, nextTarget.chapter) : '마지막'}
              </strong>
            </span>
            <ChevronRight size={18} style={{ flexShrink: 0 }} />
          </button>
        </div>
      </footer>

      {/* Floating Verse Action Sheet (opened via long press) */}
      {selectedVerse && (
        <div className="verse-action-bar" role="dialog" aria-label="구절 도구">
          <div className="verse-action-head">
            <span className="verse-action-ref">
              {formatVerseRef(bookId, chapter, selectedVerse)}
            </span>
            <button
              type="button"
              className="icon-btn"
              style={{ width: 28, height: 28 }}
              aria-label="닫기"
              onClick={() => {
                setSelectedVerse(null);
                setEditingNote(false);
              }}
            >
              <X size={16} />
            </button>
          </div>

          <div className="highlight-swatches">
            <span style={{ fontSize: 12, color: 'var(--text-muted)', marginRight: 2 }}>형광펜</span>
            {HIGHLIGHT_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`swatch-btn ${selectedHighlight === opt.id ? 'active' : ''}`}
                style={{ backgroundColor: opt.cssVar }}
                aria-label={`${opt.label} 하이라이트`}
                title={`${opt.label} 하이라이트`}
                onClick={() => {
                  const nextColor = selectedHighlight === opt.id ? null : opt.id;
                  if (nextColor) setLastHighlightColor(nextColor);
                  onSetHighlight(selectedKey, nextColor);
                }}
              />
            ))}
            {selectedHighlight && (
              <button
                type="button"
                className="swatch-clear"
                aria-label="하이라이트 지우기"
                title="하이라이트 지우기"
                onClick={() => onSetHighlight(selectedKey, null)}
              >
                <X size={13} />
              </button>
            )}
          </div>

          {/* Original Language (Hebrew/Greek) + English + Gemini AI quick launch */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 8 }}>
            <button
              id="verse-action-languages-btn"
              type="button"
              className="btn-secondary"
              style={{ padding: '8px 10px', fontSize: 12.5, width: '100%' }}
              onClick={() => {
                const targetV = selectedVerse;
                setSelectedVerse(null);
                onOpenStudy(targetV, 'languages');
              }}
            >
              <Languages size={15} style={{ color: 'var(--accent)' }} />
              영어 · {bookMeta.testament === 'OT' ? '히브리어' : '헬라어'} 원어
            </button>

            <button
              id="verse-action-ai-btn"
              type="button"
              className="btn-primary"
              style={{ padding: '8px 10px', fontSize: 12.5, width: '100%' }}
              onClick={() => {
                const targetV = selectedVerse;
                setSelectedVerse(null);
                onOpenStudy(targetV, 'ai');
              }}
            >
              <Sparkles size={15} />
              Gemini AI 해설
            </button>
          </div>

          <div className="verse-action-buttons">
            <button
              type="button"
              className={`action-chip-btn ${selectedBookmarked ? 'active' : ''}`}
              onClick={() => onToggleBookmark(selectedKey)}
            >
              <Bookmark size={16} fill={selectedBookmarked ? 'currentColor' : 'none'} />
              <span>{selectedBookmarked ? '북마크됨' : '북마크'}</span>
            </button>

            <button
              type="button"
              className={`action-chip-btn ${selectedNote || editingNote ? 'active' : ''}`}
              onClick={() => {
                setNoteDraft(selectedNote);
                setEditingNote((prev) => !prev);
              }}
            >
              <NotebookPen size={16} />
              <span>묵상 노트</span>
            </button>

            <button type="button" className="action-chip-btn" onClick={handleCopySelected}>
              <Copy size={16} />
              <span>구절 복사</span>
            </button>

            <button
              type="button"
              className="action-chip-btn"
              onClick={() => {
                onCreateVerseCard({
                  bookId,
                  chapter,
                  verse: selectedVerse,
                  text: selectedText,
                });
                setSelectedVerse(null);
              }}
            >
              <ImageIcon size={16} />
              <span>말씀 카드</span>
            </button>
          </div>

          {editingNote && (
            <div className="inline-note-editor">
              <textarea
                placeholder="이 구절에 대한 묵상이나 기도를 기록해보세요..."
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                autoFocus
              />
              <div className="inline-note-actions">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setEditingNote(false)}
                >
                  취소
                </button>
                <button type="button" className="btn-primary" onClick={handleSaveNoteSubmit}>
                  저장
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </article>
  );
}
