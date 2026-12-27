import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
  FileUp,
  FolderGit2,
  Globe,
  Image as ImageIcon,
  Languages,
  Mic,
  NotebookPen,
  PenTool,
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
import ChapterInkLayer, { InkToolbar } from './ChapterInkLayer';
import HandwritingPad from './HandwritingPad';

const HIGHLIGHT_OPTIONS = [
  { id: 'amber', label: '노랑', cssVar: 'var(--swatch-amber)' },
  { id: 'sage', label: '초록', cssVar: 'var(--swatch-sage)' },
  { id: 'sky', label: '하늘', cssVar: 'var(--swatch-sky)' },
  { id: 'rose', label: '분홍', cssVar: 'var(--swatch-rose)' },
  { id: 'stone', label: '회갈', cssVar: 'var(--swatch-stone)' },
];

const MARK_STYLES = [
  { id: 'highlight', label: '형광펜' },
  { id: 'underline', label: '실선 밑줄' },
  { id: 'wavy', label: '물결 밑줄' },
  { id: 'dashed', label: '점선 밑줄' },
  { id: 'bar', label: '강조선' },
];

export default function ReaderView({
  verses,
  secondaryVerses,
  englishVerseMap,
  nextChapterTarget = null,
  nextChapterVerses = [],
  nextSecondaryVerses = null,
  nextEnglishVerseMap = null,
  voiceSeamlessRestore = null,
  onClearVoiceSeamlessRestore,
  englishOverlayLabel = '',
  followLang = 'ko',
  onToggleFollowLang,
  onToggleQuickEnglish,
  onOpenEnglishSettings,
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
  chapterStrokes = [],
  onCommitChapterStrokes,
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
  isFollowReading = false,
  readingSync = null,
  inkToolbarOpen: controlledInkOpen,
  onSetInkToolbarOpen,
  onStartRecording,
  onToggleFollowReading,
  onSelectReadingVerse,
  onRetryChapter,
  onCopySuccess,
}) {
  const [selection, setSelection] = useState(null); // { chapterKey, verse }
  const [editingNote, setEditingNote] = useState(false);
  const [noteTab, setNoteTab] = useState('text'); // 'text' | 'handwriting'
  const [noteDraft, setNoteDraft] = useState('');
  const [sketchDraft, setSketchDraft] = useState('');
  const [lastHighlightColor, setLastHighlightColor] = useState('amber');
  const [lastMarkStyle, setLastMarkStyle] = useState('highlight');

  // Galaxy S-Pen & finger freehand ink layer state (optionally synced with sticky top bar)
  const [localInkToolbarOpen, setLocalInkToolbarOpen] = useState(false);
  const isInkControlled = typeof controlledInkOpen === 'boolean' && typeof onSetInkToolbarOpen === 'function';
  const inkToolbarOpen = isInkControlled ? controlledInkOpen : localInkToolbarOpen;
  const setInkToolbarOpen = useCallback(
    (next) => {
      if (isInkControlled) {
        const resolved = typeof next === 'function' ? next(controlledInkOpen) : Boolean(next);
        onSetInkToolbarOpen(resolved);
      } else {
        setLocalInkToolbarOpen(next);
      }
    },
    [isInkControlled, controlledInkOpen, onSetInkToolbarOpen]
  );
  const [fingerDrawModeRaw, setFingerDrawMode] = useState(false);
  const fingerDrawMode = inkToolbarOpen && fingerDrawModeRaw;
  const [sPenAuto, setSPenAuto] = useState(true);
  const [inkTool, setInkTool] = useState('pen'); // 'pen' | 'line' | 'highlighter' | 'eraser'
  const [inkColor, setInkColor] = useState('red');
  const [inkWidth, setInkWidth] = useState(3);
  const [sPenDiagOpen, setSPenDiagOpen] = useState(false);
  const [sPenDiagText, setSPenDiagText] = useState('');

  useEffect(() => {
    if (inkToolbarOpen) {
      window.getSelection?.()?.removeAllRanges?.();
    }
  }, [inkToolbarOpen]);

  const prevInkToolRef = useRef('pen');
  const stageRef = useRef(null);
  const verseRefs = useRef({});
  const scrollTimerRef = useRef(null);
  const longPressTimerRef = useRef(null);
  const pointerStartRef = useRef(null);
  const longPressTriggeredRef = useRef(false);

  const handleSelectInkTool = (nextTool) => {
    if (nextTool !== 'eraser') {
      prevInkToolRef.current = nextTool;
    }
    setInkTool(nextTool);
  };

  const handleToggleEraserByButton = () => {
    setInkToolbarOpen(true);
    setInkTool((prev) => {
      if (prev === 'eraser') {
        const restore = prevInkToolRef.current || 'pen';
        const label =
          restore === 'line' ? '밑줄' : restore === 'highlighter' ? '형광펜' : '펜';
        onCopySuccess(`S펜 버튼: ${label} 모드로 전환했습니다.`);
        return restore;
      }
      prevInkToolRef.current = prev;
      onCopySuccess('S펜 버튼: 지우개가 선택되었습니다. (다시 누르면 펜으로 복귀)');
      return 'eraser';
    });
  };

  const bookMeta = BOOKS_META[bookId];
  const chapterKey = makeChapterKey(bookId, chapter);
  const isChapterRead = Boolean(readChapters[chapterKey]);
  const selectedVerse = selection?.chapterKey === chapterKey ? selection.verse : null;
  const setSelectedVerse = (v) => setSelection(v ? { chapterKey, verse: v } : null);

  const pendingSeamlessRestoreRef = useRef(null);
  const pendingPrevBottomRestoreRef = useRef(null);
  const skipFocusScrollKeyRef = useRef('');
  const nextChapterFirstVerseRef = useRef(null);
  const seamlessTriggerLockRef = useRef('');
  const prevNavCooldownUntilRef = useRef(0);
  const [prevPullPx, setPrevPullPx] = useState(0);

  const prevTarget = useMemo(() => {
    if (chapter > 1) return { bookId, chapter: chapter - 1 };
    if (bookId > 0) {
      const prevBook = BOOKS_META[bookId - 1];
      return { bookId: bookId - 1, chapter: prevBook.chapters };
    }
    return null;
  }, [bookId, chapter]);

  const nextTarget = useMemo(() => {
    if (bookMeta && chapter < bookMeta.chapters) return { bookId, chapter: chapter + 1 };
    if (bookId < BOOKS_META.length - 1) {
      return { bookId: bookId + 1, chapter: 1 };
    }
    return null;
  }, [bookId, chapter, bookMeta]);

  useEffect(() => {
    seamlessTriggerLockRef.current = '';
    return () => {
      if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
    };
  }, [bookId, chapter]);

  // Pixel-locked zero-jump restoration right after seamlessly promoting next chapter OR landing at bottom of prev chapter
  useLayoutEffect(() => {
    const prevPending = pendingPrevBottomRestoreRef.current;
    if (prevPending && prevPending.targetKey === chapterKey && verses.length > 0) {
      const lastVerseNum = verses.length;
      const lastEl =
        document.getElementById(`verse-${lastVerseNum}`) || verseRefs.current[lastVerseNum];
      if (lastEl) {
        const rect = lastEl.getBoundingClientRect();
        const lastBottomDocY = window.scrollY + rect.bottom;
        // Frame the last verses cleanly above the bottom bar while keeping #next-chapter-continuation safely below viewport
        const targetScrollY = Math.max(0, lastBottomDocY - (window.innerHeight - 135));
        window.scrollTo({ top: targetScrollY, behavior: 'auto' });
      }
      skipFocusScrollKeyRef.current = chapterKey;
      pendingPrevBottomRestoreRef.current = null;
      seamlessTriggerLockRef.current = '';
      prevNavCooldownUntilRef.current = Date.now() + 750;
      return;
    }

    const localPending = pendingSeamlessRestoreRef.current;
    const isLocalMatch = Boolean(localPending && localPending.targetKey === chapterKey);
    const isVoiceMatch = Boolean(
      voiceSeamlessRestore && voiceSeamlessRestore.targetKey === chapterKey
    );
    const pending = isLocalMatch ? localPending : isVoiceMatch ? voiceSeamlessRestore : null;
    if (!pending) return;
    const restoredEl =
      document.getElementById(`verse-${pending.verseNum}`) || verseRefs.current[pending.verseNum];
    if (restoredEl) {
      const currentTop = restoredEl.getBoundingClientRect().top;
      const deltaY = currentTop - pending.targetViewportTop;
      if (Math.abs(deltaY) > 1) {
        window.scrollBy(0, deltaY);
      }
      skipFocusScrollKeyRef.current = chapterKey;
      if (isLocalMatch) pendingSeamlessRestoreRef.current = null;
      if (isVoiceMatch) onClearVoiceSeamlessRestore?.();
      seamlessTriggerLockRef.current = '';
      prevNavCooldownUntilRef.current = Date.now() + 600;
    }
  }, [chapterKey, verses.length, voiceSeamlessRestore, onClearVoiceSeamlessRestore]);

  useEffect(() => {
    if (!focusVerse) return;
    if (skipFocusScrollKeyRef.current === chapterKey) {
      skipFocusScrollKeyRef.current = '';
      return;
    }
    const targetEl = verseRefs.current[focusVerse];
    if (targetEl) {
      requestAnimationFrame(() => {
        targetEl.scrollIntoView({ behavior: focusVerse === 1 ? 'auto' : 'smooth', block: 'center' });
      });
    } else if (focusVerse === 1) {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, [bookId, chapter, chapterKey, focusVerse, pulseNonce, verses.length]);

  const promoteNextChapterSeamlessly = useCallback(
    (verseNum = 1, verseViewportTop = null) => {
      if (!nextChapterTarget) return;
      const nextKey = makeChapterKey(nextChapterTarget.bookId, nextChapterTarget.chapter);
      if (seamlessTriggerLockRef.current === nextKey) return;
      seamlessTriggerLockRef.current = nextKey;

      const fallbackTop =
        nextChapterFirstVerseRef.current?.getBoundingClientRect().top ?? 140;
      pendingSeamlessRestoreRef.current = {
        targetKey: nextKey,
        verseNum: Math.max(1, verseNum || 1),
        targetViewportTop: typeof verseViewportTop === 'number' ? verseViewportTop : fallbackTop,
      };
      onNavigate(nextChapterTarget.bookId, nextChapterTarget.chapter, Math.max(1, verseNum || 1));
    },
    [nextChapterTarget, onNavigate]
  );

  const promotePrevChapterSeamlessly = useCallback(() => {
    if (!prevTarget) return;
    if (Date.now() < prevNavCooldownUntilRef.current) return;
    const prevKey = makeChapterKey(prevTarget.bookId, prevTarget.chapter);
    if (seamlessTriggerLockRef.current === prevKey) return;
    seamlessTriggerLockRef.current = prevKey;
    prevNavCooldownUntilRef.current = Date.now() + 750;
    pendingPrevBottomRestoreRef.current = { targetKey: prevKey };
    setPrevPullPx(0);
    onNavigate(prevTarget.bookId, prevTarget.chapter, 1);
  }, [prevTarget, onNavigate]);

  // Scroll-up at top of chapter (mobile touch pull-down & desktop mouse wheel/trackpad up) -> Previous Chapter
  useEffect(() => {
    if (!hasSource || !prevTarget || inkToolbarOpen || fingerDrawMode) return undefined;

    let touchArmed = false;
    let startX = 0;
    let startY = 0;
    let currentPullPx = 0;
    let wheelUpAccum = 0;
    let wheelDecayTimer = null;

    const isInsideOverlayOrInnerScroll = (target) => {
      if (!(target instanceof Element)) return false;
      if (
        target.closest(
          '.modal-backdrop, .settings-popover, .verse-sheet, .ink-toolbar, .book-picker-modal'
        )
      ) {
        return true;
      }
      let cur = target;
      while (cur && cur !== document.body && cur !== document.documentElement) {
        if (cur.scrollTop > 2) return true;
        cur = cur.parentElement;
      }
      return false;
    };

    const onTouchStart = (e) => {
      if (e.touches.length !== 1) {
        touchArmed = false;
        return;
      }
      if (window.scrollY > 4 || Date.now() < prevNavCooldownUntilRef.current) {
        touchArmed = false;
        return;
      }
      if (isInsideOverlayOrInnerScroll(e.target)) {
        touchArmed = false;
        return;
      }
      touchArmed = true;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      currentPullPx = 0;
    };

    const onTouchMove = (e) => {
      if (!touchArmed || e.touches.length !== 1) return;
      if (window.scrollY > 4) {
        touchArmed = false;
        currentPullPx = 0;
        setPrevPullPx(0);
        return;
      }
      const dy = e.touches[0].clientY - startY;
      const dx = Math.abs(e.touches[0].clientX - startX);
      if (dy <= 0 || dx > dy * 1.15) {
        touchArmed = false;
        if (currentPullPx > 0) {
          currentPullPx = 0;
          setPrevPullPx(0);
        }
        return;
      }
      if (dy > 8) {
        // Prevent Samsung Internet / Android Chrome pull-to-refresh while intentionally pulling to previous chapter
        if (e.cancelable) e.preventDefault();
        const damped = Math.min(92, (dy - 8) * 0.56);
        currentPullPx = damped;
        setPrevPullPx(damped);
      }
    };

    const finishTouch = () => {
      if (!touchArmed) return;
      const shouldNavigate = currentPullPx >= 46;
      touchArmed = false;
      currentPullPx = 0;
      if (shouldNavigate) {
        promotePrevChapterSeamlessly();
      } else {
        setPrevPullPx(0);
      }
    };

    const onWheel = (e) => {
      if (isInsideOverlayOrInnerScroll(e.target)) return;
      if (e.deltaY > 0) {
        if (wheelUpAccum > 0) {
          wheelUpAccum = 0;
          setPrevPullPx(0);
        }
        return;
      }
      if (window.scrollY <= 4 && e.deltaY < -2) {
        if (Date.now() < prevNavCooldownUntilRef.current) return;
        wheelUpAccum = Math.min(180, wheelUpAccum + Math.min(68, Math.abs(e.deltaY)));
        const visualPx = Math.min(68, (wheelUpAccum / 140) * 58);
        setPrevPullPx(visualPx);

        if (wheelDecayTimer) clearTimeout(wheelDecayTimer);
        if (wheelUpAccum >= 140) {
          wheelUpAccum = 0;
          promotePrevChapterSeamlessly();
        } else {
          wheelDecayTimer = setTimeout(() => {
            wheelUpAccum = 0;
            setPrevPullPx(0);
          }, 320);
        }
      }
    };

    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('touchend', finishTouch, { passive: true });
    window.addEventListener('touchcancel', finishTouch, { passive: true });
    window.addEventListener('wheel', onWheel, { passive: true });

    return () => {
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', finishTouch);
      window.removeEventListener('touchcancel', finishTouch);
      window.removeEventListener('wheel', onWheel);
      if (wheelDecayTimer) clearTimeout(wheelDecayTimer);
    };
  }, [hasSource, prevTarget, inkToolbarOpen, fingerDrawMode, promotePrevChapterSeamlessly]);

  useEffect(() => {
    if (!hasSource || verses.length === 0) return undefined;
    const handleScroll = () => {
      // Seamlessly promote the continuous next chapter once its first verse scrolls near top of viewport
      if (
        nextChapterTarget &&
        nextChapterVerses.length > 0 &&
        !inkToolbarOpen &&
        !fingerDrawMode &&
        nextChapterFirstVerseRef.current
      ) {
        const nextTop = nextChapterFirstVerseRef.current.getBoundingClientRect().top;
        if (nextTop <= 175) {
          promoteNextChapterSeamlessly(1, nextTop);
          return;
        }
      }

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
  }, [
    bookId,
    chapter,
    hasSource,
    verses.length,
    onVisibleVerseChange,
    nextChapterTarget,
    nextChapterVerses.length,
    inkToolbarOpen,
    fingerDrawMode,
    promoteNextChapterSeamlessly,
  ]);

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

  function goPrevChapter() {
    if (prevTarget) onNavigate(prevTarget.bookId, prevTarget.chapter, 1);
  }

  function goNextChapter() {
    if (nextTarget) onNavigate(nextTarget.bookId, nextTarget.chapter, 1);
  }

  const selectedKey = selectedVerse ? makeVerseKey(bookId, chapter, selectedVerse) : null;
  const selectedText = selectedVerse ? verses[selectedVerse - 1] || '' : '';
  const selectedMark = selectedKey ? highlights[selectedKey] || null : null;
  const selectedHighlight = selectedMark?.color || null;
  const selectedStyle = selectedMark?.style || lastMarkStyle;
  const selectedBookmarked = selectedKey ? Boolean(bookmarks[selectedKey]) : false;
  const selectedNoteObj = selectedKey ? notes[selectedKey] || null : null;
  const selectedNote = selectedNoteObj?.text || '';
  const selectedSketch = selectedNoteObj?.sketchDataUrl || '';

  const openVerseMenu = (vNum) => {
    setSelectedVerse(vNum);
    setEditingNote(false);
    const key = makeVerseKey(bookId, chapter, vNum);
    setNoteDraft(notes[key]?.text || '');
    setSketchDraft(notes[key]?.sketchDataUrl || '');
    setNoteTab(notes[key]?.sketchDataUrl && !notes[key]?.text ? 'handwriting' : 'text');
  };

  const cancelLongPress = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const handleVersePointerDown = (vNum, e) => {
    // In S-Pen / handwriting mode (toolbar open, finger draw ON, or S-Pen auto), never trigger verse selection
    if (inkToolbarOpen || fingerDrawMode || (e.pointerType === 'pen' && sPenAuto)) return;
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

  const handleVerseShortTap = (vNum, e) => {
    if (inkToolbarOpen || fingerDrawMode) return;
    if (e?.nativeEvent?.pointerType === 'pen' && sPenAuto) return;
    if (longPressTriggeredRef.current) {
      longPressTriggeredRef.current = false;
      return;
    }
    if (isRecording || isFollowReading) {
      onSelectReadingVerse?.(vNum);
      return;
    }
    if (selectedVerse !== null) {
      setSelectedVerse(null);
      setEditingNote(false);
    }
    const key = makeVerseKey(bookId, chapter, vNum);
    const existingColor = highlights[key]?.color;
    onSetHighlight(key, existingColor ? null : lastHighlightColor, lastMarkStyle);
  };

  const handleCopySelected = async () => {
    if (!selectedVerse) return;
    const ref = formatVerseRef(bookId, chapter, selectedVerse);
    const engText =
      settings.englishOverlay &&
      settings.englishOverlay !== 'none' &&
      englishVerseMap?.get(selectedVerse)
        ? String(englishVerseMap.get(selectedVerse) || '').trim()
        : '';
    const secText =
      !engText && settings.parallelMode && secondaryVerses?.[selectedVerse - 1]
        ? String(secondaryVerses[selectedVerse - 1] || '').trim()
        : '';

    let formatted = `"${selectedText}" — ${ref} (${activeTranslationName})`;
    if (engText) {
      const engLabel = englishOverlayLabel || settings.englishOverlay || 'EN';
      formatted = `"${selectedText}"\n"${engText}"\n— ${ref} (${activeTranslationName} / ${engLabel})`;
    } else if (secText) {
      const secLabel = secondaryTranslationName || '병행';
      formatted = `"${selectedText}"\n"${secText}"\n— ${ref} (${activeTranslationName} / ${secLabel})`;
    }

    try {
      await navigator.clipboard.writeText(formatted);
      onCopySuccess(
        engText
          ? `${ref} 한글·영문 구절을 복사했습니다.`
          : secText
            ? `${ref} 병행 구절을 복사했습니다.`
            : `${ref} 구절을 복사했습니다.`
      );
    } catch {
      onCopySuccess('복사 권한이 없어 클립보드에 접근할 수 없습니다.');
    }
    setSelectedVerse(null);
  };

  const handleSaveNoteSubmit = () => {
    if (!selectedKey) return;
    const trimmed = noteDraft.trim();
    onSaveNote(selectedKey, trimmed, sketchDraft);
    setEditingNote(false);
    onCopySuccess(trimmed || sketchDraft ? '묵상 메모를 저장했습니다.' : '묵상 메모를 삭제했습니다.');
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

      {hasSource && prevTarget && (
        <div
          className="prev-chapter-pull-wrap"
          style={{ paddingTop: prevPullPx > 0 ? `${Math.round(prevPullPx * 0.45)}px` : 0 }}
        >
          <button
            id="prev-chapter-pull-btn"
            type="button"
            className={`prev-chapter-pull-btn ${
              prevPullPx >= 46 ? 'ready' : prevPullPx > 0 ? 'pulling' : ''
            }`}
            onClick={promotePrevChapterSeamlessly}
            title="위로 스크롤하거나 탭하여 이전 장 마지막 절로 이동"
          >
            {prevPullPx > 0 && prevPullPx < 46 && (
              <span
                className="prev-chapter-pull-fill"
                style={{ width: `${Math.min(100, Math.round((prevPullPx / 46) * 100))}%` }}
                aria-hidden="true"
              />
            )}
            <ChevronUp size={14} style={{ flexShrink: 0, position: 'relative' }} />
            <span style={{ position: 'relative' }}>
              {prevPullPx >= 46
                ? `놓으면 ${formatChapterLabel(prevTarget.bookId, prevTarget.chapter)}으로 이동`
                : prevPullPx > 0
                  ? `계속 당겨서 ${formatChapterLabel(prevTarget.bookId, prevTarget.chapter)} 열기`
                  : `위로 스크롤 · 이전 장 (${formatChapterLabel(prevTarget.bookId, prevTarget.chapter)})`}
            </span>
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
          {englishOverlayLabel && (
            <>
              <span>+</span>
              <span style={{ color: 'var(--english-parallel-color)', fontWeight: 700 }}>
                {englishOverlayLabel}
              </span>
            </>
          )}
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

        <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {onToggleQuickEnglish && (
            <button
              id="chapter-english-toggle-btn"
              type="button"
              className={`parallel-stack-badge ${englishOverlayLabel ? 'active' : ''}`}
              title={
                englishOverlayLabel
                  ? `${englishOverlayLabel} 영문 병기 끄기 (길게/설정에서 역본 변경)`
                  : '영문 성경 병행 병기 켜기 (BSB / 내 NIV)'
              }
              onClick={onToggleQuickEnglish}
              onContextMenu={(e) => {
                if (onOpenEnglishSettings) {
                  e.preventDefault();
                  onOpenEnglishSettings();
                }
              }}
            >
              <span className="parallel-stack-top">
                {activeTranslationName.length > 6
                  ? activeTranslationName.slice(0, 6)
                  : activeTranslationName}
              </span>
              <span className="parallel-stack-bottom">
                {englishOverlayLabel || '영문 OFF'}
              </span>
            </button>
          )}

          {englishOverlayLabel && onToggleFollowLang && (
            <button
              id="chapter-follow-lang-btn"
              type="button"
              className={`record-chapter-pill ${followLang === 'en' ? 'recording' : ''}`}
              style={
                followLang === 'en'
                  ? {
                      backgroundColor: 'var(--accent-soft)',
                      borderColor: 'var(--english-parallel-color)',
                      color: 'var(--english-parallel-color)',
                    }
                  : undefined
              }
              title="따라읽기 음성 인식 언어 전환 (한글 / 영어)"
              onClick={onToggleFollowLang}
            >
              <span>{followLang === 'en' ? '음성: EN' : '음성: 한/EN'}</span>
            </button>
          )}

          <button
            id="chapter-ink-toggle-btn"
            type="button"
            className={`record-chapter-pill ${inkToolbarOpen || fingerDrawMode ? 'recording' : ''}`}
            style={
              inkToolbarOpen || fingerDrawMode
                ? { backgroundColor: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--accent)' }
                : undefined
            }
            onClick={() => {
              if (inkToolbarOpen) {
                setInkToolbarOpen(false);
                setFingerDrawMode(false);
              } else {
                setInkToolbarOpen(true);
                setSelectedVerse(null);
                setEditingNote(false);
                window.getSelection?.()?.removeAllRanges?.();
              }
            }}
          >
            <PenTool size={14} style={{ color: 'var(--accent)' }} />
            <span>
              {inkToolbarOpen
                ? '필기 도구 닫기'
                : `S펜 · 손필기${chapterStrokes.length ? ` (${chapterStrokes.length})` : ''}`}
            </span>
          </button>

          <button
            id="chapter-follow-read-btn"
            type="button"
            className={`record-chapter-pill ${isFollowReading ? 'recording' : ''}`}
            style={
              isFollowReading
                ? { backgroundColor: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--accent)' }
                : undefined
            }
            onClick={onToggleFollowReading}
            title="녹음 없이 소리 내어 읽는 단어를 실시간 음성 인식해 굵게 따라갑니다"
          >
            <Mic size={14} style={{ color: 'var(--accent)' }} />
            <span>{isFollowReading ? '따라읽기 종료' : '실시간 따라읽기'}</span>
          </button>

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
        </div>
      </header>

      {/* S-Pen & Finger Ink Toolbar */}
      {inkToolbarOpen && hasSource && (
        <InkToolbar
          drawMode={fingerDrawMode}
          sPenAuto={sPenAuto}
          tool={inkTool}
          color={inkColor}
          width={inkWidth}
          strokeCount={chapterStrokes.length}
          diagOpen={sPenDiagOpen}
          diagText={sPenDiagText}
          onToggleDiag={() => setSPenDiagOpen((o) => !o)}
          onToggleDrawMode={() => setFingerDrawMode((m) => !m)}
          onToggleSPenAuto={setSPenAuto}
          onChangeTool={handleSelectInkTool}
          onChangeColor={setInkColor}
          onChangeWidth={setInkWidth}
          onUndo={() => onCommitChapterStrokes(chapterStrokes.slice(0, -1))}
          onClearAll={() => {
            onCommitChapterStrokes([]);
            onCopySuccess('이 장의 손필기를 모두 지웠습니다.');
          }}
          onClose={() => {
            setInkToolbarOpen(false);
            setFingerDrawMode(false);
          }}
        />
      )}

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
            GitHub 저장소·성경 API를 연결하면 모든 기능이 활성화됩니다.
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
        </div>
      ) : isLoadingChapter ? (
        <div className="surface-card" style={{ textAlign: 'center', padding: '48px 20px' }}>
          <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 6 }}>
            {formatChapterLabel(bookId, chapter)} 본문을 불러오는 중...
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
          ref={stageRef}
          className={`verse-list-stage ${fingerDrawMode ? 'drawing-active' : ''} ${
            inkToolbarOpen || fingerDrawMode ? 'spen-mode-no-select' : ''
          }`}
        >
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
                const mark = highlights[vKey];
                const hlColor = mark?.color;
                const markStyle = mark?.style || 'highlight';
                const isBookmarked = Boolean(bookmarks[vKey]);
                const note = notes[vKey];
                const isSelected = selectedVerse === vNum;
                const isPulse = focusVerse === vNum && pulseNonce > 0;
                const secText = secondaryVerses?.[idx];

                const markClasses = [];
                if (hlColor) {
                  if (markStyle === 'highlight' || markStyle === 'bar') {
                    markClasses.push(`hl-${hlColor}`);
                  }
                  if (markStyle !== 'highlight') {
                    markClasses.push(`mark-${markStyle}`, `mark-color-${hlColor}`);
                  }
                }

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
                      if (inkToolbarOpen || fingerDrawMode) return;
                      cancelLongPress();
                      longPressTriggeredRef.current = true;
                      openVerseMenu(vNum);
                    }}
                    onClick={(e) => handleVerseShortTap(vNum, e)}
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
                      ...markClasses,
                      isSelected ? 'selected' : '',
                      isPulse ? 'pulse-target' : '',
                      settings.readingTextHighlight !== false && readingSync?.confirmedVerse === vNum
                        ? 'reading-live-verse'
                        : '',
                      settings.readingTextHighlight !== false &&
                      readingSync &&
                      readingSync.confirmedVerse === 0 &&
                      readingSync.anchorVerse === vNum
                        ? 'reading-anchor-ready'
                        : '',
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
                      <div className="verse-text-main">
                        {(() => {
                          if (!text) return '—';
                          if (
                            settings.readingTextHighlight === false ||
                            !readingSync ||
                            readingSync.confirmedVerse <= 0 ||
                            readingSync.readingLang === 'en'
                          ) {
                            return text;
                          }
                          const anchorV = readingSync.anchorVerse || 1;
                          if (vNum >= anchorV && vNum < readingSync.confirmedVerse) {
                            return <span className="reading-confirmed-bold">{text}</span>;
                          }
                          if (vNum === readingSync.confirmedVerse && readingSync.confirmedCharEnd > 0) {
                            const cut = Math.min(text.length, readingSync.confirmedCharEnd);
                            return (
                              <>
                                <span className="reading-confirmed-bold">{text.slice(0, cut)}</span>
                                {text.slice(cut)}
                              </>
                            );
                          }
                          return text;
                        })()}
                      </div>

                      {settings.englishOverlay &&
                        settings.englishOverlay !== 'none' &&
                        englishVerseMap?.get(vNum) && (
                          <div className="verse-english-line" lang="en">
                            {(() => {
                              const engText = englishVerseMap.get(vNum);
                              if (
                                settings.readingTextHighlight === false ||
                                !readingSync ||
                                readingSync.confirmedVerse <= 0 ||
                                readingSync.readingLang !== 'en'
                              ) {
                                return engText;
                              }
                              const anchorV = readingSync.anchorVerse || 1;
                              if (vNum >= anchorV && vNum < readingSync.confirmedVerse) {
                                return <span className="reading-confirmed-bold">{engText}</span>;
                              }
                              if (
                                vNum === readingSync.confirmedVerse &&
                                readingSync.confirmedCharEnd > 0
                              ) {
                                const cut = Math.min(engText.length, readingSync.confirmedCharEnd);
                                return (
                                  <>
                                    <span className="reading-confirmed-bold">
                                      {engText.slice(0, cut)}
                                    </span>
                                    {engText.slice(cut)}
                                  </>
                                );
                              }
                              return engText;
                            })()}
                          </div>
                        )}

                      {settings.parallelMode && secText && (
                        <div className="verse-parallel-second">
                          <span className="verse-parallel-label">{secondaryTranslationName}</span>
                          <span>
                            {(() => {
                              const useSecHighlight =
                                (!settings.englishOverlay || settings.englishOverlay === 'none') &&
                                settings.readingTextHighlight !== false &&
                                readingSync &&
                                readingSync.confirmedVerse > 0 &&
                                readingSync.readingLang === 'en';
                              if (!useSecHighlight) return secText;
                              const anchorV = readingSync.anchorVerse || 1;
                              if (vNum >= anchorV && vNum < readingSync.confirmedVerse) {
                                return <span className="reading-confirmed-bold">{secText}</span>;
                              }
                              if (
                                vNum === readingSync.confirmedVerse &&
                                readingSync.confirmedCharEnd > 0
                              ) {
                                const cut = Math.min(secText.length, readingSync.confirmedCharEnd);
                                return (
                                  <>
                                    <span className="reading-confirmed-bold">
                                      {secText.slice(0, cut)}
                                    </span>
                                    {secText.slice(cut)}
                                  </>
                                );
                              }
                              return secText;
                            })()}
                          </span>
                        </div>
                      )}

                      {note && (note.text || note.sketchDataUrl) && (
                        <div
                          className="verse-note-preview"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedVerse(vNum);
                            setNoteDraft(note.text || '');
                            setSketchDraft(note.sketchDataUrl || '');
                            setNoteTab(note.sketchDataUrl && !note.text ? 'handwriting' : 'text');
                            setEditingNote(true);
                          }}
                        >
                          <NotebookPen
                            size={14}
                            style={{ color: 'var(--accent)', flexShrink: 0, marginTop: 2 }}
                          />
                          <div style={{ flex: 1, minWidth: 0 }}>
                            {note.text && <div style={{ whiteSpace: 'pre-wrap' }}>{note.text}</div>}
                            {note.sketchDataUrl && (
                              <img
                                src={note.sketchDataUrl}
                                alt={`${formatVerseRef(bookId, chapter, vNum)} 손글씨 메모`}
                                className="verse-sketch-img"
                              />
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Per-chapter S-Pen & finger vector ink overlay */}
          <ChapterInkLayer
            stageRef={stageRef}
            strokes={chapterStrokes}
            theme={settings.theme}
            drawMode={fingerDrawMode}
            inkModeActive={inkToolbarOpen || fingerDrawMode}
            sPenAuto={sPenAuto}
            tool={inkTool}
            color={inkColor}
            width={inkWidth}
            diagOpen={sPenDiagOpen}
            onDiagEvent={setSPenDiagText}
            onToggleEraserByButton={handleToggleEraserByButton}
            onTwoFingerUndo={() => {
              onCommitChapterStrokes(chapterStrokes.slice(0, -1));
              onCopySuccess('두 손가락 탭: 마지막 필기를 취소했습니다.');
            }}
            onCommitStrokes={onCommitChapterStrokes}
            onSPenDetected={() => {
              if (!inkToolbarOpen) setInkToolbarOpen(true);
            }}
          />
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

      {/* Continuous Next Chapter Flow (no need to tap Next Chapter!) */}
      {hasSource && nextChapterTarget && nextChapterVerses.length > 0 && (
        <section
          id="next-chapter-continuation"
          className="next-chapter-continuation"
          aria-label={`${formatChapterLabel(nextChapterTarget.bookId, nextChapterTarget.chapter)} 이어서 읽기`}
        >
          <div className="next-chapter-divider">
            <span className="next-chapter-pill">이어서 읽기</span>
            <h3 className={`next-chapter-heading ${fontClass}`}>
              {formatChapterLabel(nextChapterTarget.bookId, nextChapterTarget.chapter)}
            </h3>
            <div className="reader-chapter-sub">
              <span>{activeTranslationName}</span>
              {englishOverlayLabel && (
                <>
                  <span>+</span>
                  <span style={{ color: 'var(--english-parallel-color)', fontWeight: 700 }}>
                    {englishOverlayLabel}
                  </span>
                </>
              )}
              <span>·</span>
              <span>총 {nextChapterVerses.length}절</span>
            </div>
          </div>

          <div
            className={`verse-list ${fontClass}`}
            style={{
              fontSize: `${settings.fontSize}px`,
              lineHeight: settings.lineHeight,
            }}
          >
            {nextChapterVerses.map((text, idx) => {
              const vNum = idx + 1;
              const vKey = makeVerseKey(nextChapterTarget.bookId, nextChapterTarget.chapter, vNum);
              const hlEntry = highlights[vKey];
              const hlColor = typeof hlEntry === 'string' ? hlEntry : hlEntry?.color || '';
              const hlStyle =
                typeof hlEntry === 'object' && hlEntry?.style ? hlEntry.style : 'highlight';
              const secText = nextSecondaryVerses?.[idx] || '';
              const engText =
                settings.englishOverlay && settings.englishOverlay !== 'none'
                  ? nextEnglishVerseMap?.get(vNum) || ''
                  : '';

              return (
                <div
                  key={vNum}
                  id={`next-chapter-verse-${vNum}`}
                  ref={vNum === 1 ? nextChapterFirstVerseRef : undefined}
                  onClick={(e) => {
                    const top = e.currentTarget.getBoundingClientRect().top;
                    promoteNextChapterSeamlessly(vNum, top);
                  }}
                  className={[
                    'verse-row',
                    hlColor ? `hl-${hlColor}` : '',
                    hlColor && hlStyle !== 'highlight' ? `mark-${hlStyle}` : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                >
                  <div className="verse-num-col">
                    <span className="verse-num">{vNum}</span>
                  </div>
                  <div className="verse-body">
                    <div className="verse-text-main">{text || '—'}</div>
                    {engText && (
                      <div className="verse-english-line" lang="en">
                        {engText}
                      </div>
                    )}
                    {settings.parallelMode && secText && (
                      <div className="verse-parallel-second">
                        <span className="verse-parallel-label">{secondaryTranslationName}</span>
                        <span>{secText}</span>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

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

          {/* Mark Style Selector (Highlight / Solid / Wavy / Dashed / Accent Bar) */}
          <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginBottom: 10 }}>
            {MARK_STYLES.map((st) => (
              <button
                key={st.id}
                type="button"
                className={`ink-tool-btn ${selectedStyle === st.id ? 'active' : ''}`}
                style={{ padding: '4px 9px', fontSize: 11.5 }}
                onClick={() => {
                  setLastMarkStyle(st.id);
                  const targetColor = selectedHighlight || lastHighlightColor;
                  onSetHighlight(selectedKey, targetColor, st.id);
                }}
              >
                {st.label}
              </button>
            ))}
          </div>

          {/* 5 Colors */}
          <div className="highlight-swatches">
            <span style={{ fontSize: 12, color: 'var(--text-muted)', marginRight: 2 }}>색상</span>
            {HIGHLIGHT_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`swatch-btn ${selectedHighlight === opt.id ? 'active' : ''}`}
                style={{ backgroundColor: opt.cssVar }}
                aria-label={`${opt.label} 표시`}
                title={`${opt.label} 표시`}
                onClick={() => {
                  const nextColor = selectedHighlight === opt.id ? null : opt.id;
                  if (nextColor) setLastHighlightColor(nextColor);
                  onSetHighlight(selectedKey, nextColor, selectedStyle);
                }}
              />
            ))}
            {selectedHighlight && (
              <button
                type="button"
                className="swatch-clear"
                aria-label="표시 지우기"
                title="표시 지우기"
                onClick={() => onSetHighlight(selectedKey, null)}
              >
                <X size={13} />
              </button>
            )}
          </div>

          {/* Original Language + English + Gemini AI quick launch */}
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
              className={`action-chip-btn ${selectedNote || selectedSketch || editingNote ? 'active' : ''}`}
              onClick={() => {
                setNoteDraft(selectedNote);
                setSketchDraft(selectedSketch);
                setEditingNote((prev) => !prev);
              }}
            >
              <NotebookPen size={16} />
              <span>메모·손글씨</span>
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

          {/* Dual Text + S-Pen Handwriting Note Editor */}
          {editingNote && (
            <div className="inline-note-editor">
              <div className="segmented-tabs" style={{ width: '100%', marginBottom: 4 }}>
                <button
                  type="button"
                  className={`segmented-tab ${noteTab === 'text' ? 'active' : ''}`}
                  style={{ flex: 1, fontSize: 12.5, padding: '6px' }}
                  onClick={() => setNoteTab('text')}
                >
                  텍스트 메모
                </button>
                <button
                  type="button"
                  className={`segmented-tab ${noteTab === 'handwriting' ? 'active' : ''}`}
                  style={{ flex: 1, fontSize: 12.5, padding: '6px' }}
                  onClick={() => setNoteTab('handwriting')}
                >
                  S펜 · 손글씨 메모
                </button>
              </div>

              {noteTab === 'text' ? (
                <textarea
                  placeholder="이 구절에 대한 묵상이나 메모를 기록해보세요..."
                  value={noteDraft}
                  onChange={(e) => setNoteDraft(e.target.value)}
                />
              ) : (
                <HandwritingPad
                  initialDataUrl={sketchDraft}
                  onChangeDataUrl={setSketchDraft}
                />
              )}

              <div className="inline-note-actions">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setEditingNote(false)}
                >
                  취소
                </button>
                <button type="button" className="btn-primary" onClick={handleSaveNoteSubmit}>
                  메모 저장
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </article>
  );
}
