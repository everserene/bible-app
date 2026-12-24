import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Bookmark,
  CheckSquare,
  ChevronDown,
  FileUp,
  Moon,
  Search,
  SlidersHorizontal,
  Sparkles,
  Sun,
} from 'lucide-react';
import {
  BOOKS_META,
  TOTAL_CHAPTERS,
  formatChapterLabel,
  formatVerseRef,
  makeChapterKey,
} from './data/booksMeta';
import {
  deleteCustomTranslation,
  listCustomTranslations,
  loadApiConfig,
  loadBookmarks,
  loadHighlights,
  loadHistory,
  loadLastPosition,
  loadNotes,
  loadReadChapters,
  loadSettings,
  saveApiConfig,
  saveBookmarks,
  saveCustomTranslation,
  saveHighlights,
  saveHistory,
  saveLastPosition,
  saveNotes,
  saveReadChapters,
  saveSettings,
} from './utils/storage';
import { fetchChapterFromApi } from './utils/bibleApi';
import ReaderView from './components/ReaderView';
import BookPickerModal from './components/BookPickerModal';
import SettingsPopover from './components/SettingsPopover';
import SearchView from './components/SearchView';
import LibraryView from './components/LibraryView';
import ReadingPlanView from './components/ReadingPlanView';
import TodayAndCardView from './components/TodayAndCardView';
import ImportModal from './components/ImportModal';

export default function App() {
  const [activeTab, setActiveTab] = useState('read'); // 'read' | 'search' | 'library' | 'plan' | 'today'
  const [settings, setSettings] = useState(() => loadSettings());

  // Dedicated NKRV data sources: user-imported local files (IndexedDB) + optional Bible API config
  const [translations, setTranslations] = useState([]);
  const [apiConfig, setApiConfig] = useState(() => loadApiConfig());
  const [bootstrapping, setBootstrapping] = useState(true);

  // Live API chapter cache { ["bookId:chapter"]: string[] }
  const [apiChapterCache, setApiChapterCache] = useState({});
  const [apiLoadingKey, setApiLoadingKey] = useState('');
  const [apiError, setApiError] = useState('');
  const [apiRetryNonce, setApiRetryNonce] = useState(0);

  // Resume last reading position on startup
  const initialSavedPos = useMemo(() => loadLastPosition(), []);
  const [bookId, setBookId] = useState(initialSavedPos?.bookId ?? 0);
  const [chapter, setChapter] = useState(initialSavedPos?.chapter ?? 1);
  const [focusVerse, setFocusVerse] = useState(initialSavedPos?.verse ?? 1);
  const [pulseNonce, setPulseNonce] = useState(0);
  const [resumeBanner, setResumeBanner] = useState(() => {
    if (
      initialSavedPos &&
      (initialSavedPos.bookId !== 0 ||
        initialSavedPos.chapter !== 1 ||
        (initialSavedPos.verse && initialSavedPos.verse > 1))
    ) {
      return formatVerseRef(
        initialSavedPos.bookId,
        initialSavedPos.chapter,
        initialSavedPos.verse || 1
      );
    }
    return '';
  });

  // User data states
  const [history, setHistory] = useState(() => loadHistory());
  const [highlights, setHighlights] = useState(() => loadHighlights());
  const [bookmarks, setBookmarks] = useState(() => loadBookmarks());
  const [notes, setNotes] = useState(() => loadNotes());
  const [readChapters, setReadChapters] = useState(() => loadReadChapters());

  // Modals & transient UI
  const [bookPickerOpen, setBookPickerOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [importModalState, setImportModalState] = useState({ open: false, tab: 'github' });
  const [cardVerseDraft, setCardVerseDraft] = useState(null);
  const [toastMsg, setToastMsg] = useState('');

  const showToast = useCallback((msg) => {
    setToastMsg(msg);
  }, []);

  useEffect(() => {
    if (!toastMsg) return undefined;
    const t = setTimeout(() => setToastMsg(''), 2600);
    return () => clearTimeout(t);
  }, [toastMsg]);

  // Apply reading theme to document root
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', settings.theme);
    saveSettings(settings);
  }, [settings]);

  // Load locally saved 개역개정 translations from IndexedDB
  useEffect(() => {
    let cancelled = false;
    async function bootstrap() {
      const saved = await listCustomTranslations();
      if (!cancelled) {
        setTranslations(saved);
        setBootstrapping(false);
      }
    }
    bootstrap();
    return () => {
      cancelled = true;
    };
  }, []);

  // Resolve active source (local file ID or 'api')
  const resolvedSourceId = useMemo(() => {
    if (settings.activeSourceId === 'api' && apiConfig) return 'api';
    if (translations.some((t) => t.id === settings.activeSourceId)) return settings.activeSourceId;
    if (translations.length > 0) return translations[0].id;
    if (apiConfig) return 'api';
    return '';
  }, [settings.activeSourceId, translations, apiConfig]);

  const activeLocalTranslation = useMemo(() => {
    if (!resolvedSourceId || resolvedSourceId === 'api') return null;
    return translations.find((t) => t.id === resolvedSourceId) || null;
  }, [translations, resolvedSourceId]);

  const secondaryLocalTranslation = useMemo(() => {
    if (!activeLocalTranslation || translations.length < 2) return null;
    return translations.find((t) => t.id !== activeLocalTranslation.id) || null;
  }, [translations, activeLocalTranslation]);

  const activeTranslationName =
    resolvedSourceId === 'api'
      ? apiConfig?.name || '개역개정 (API)'
      : activeLocalTranslation?.name || '개역개정';

  const hasSource = Boolean(resolvedSourceId);
  const currentChapterKey = makeChapterKey(bookId, chapter);

  // Fetch current chapter live when in API mode
  useEffect(() => {
    if (resolvedSourceId !== 'api' || !apiConfig) return undefined;
    if (apiChapterCache[currentChapterKey]) return undefined;

    let cancelled = false;
    async function loadApiChapter() {
      setApiLoadingKey(currentChapterKey);
      setApiError('');
      try {
        const fetched = await fetchChapterFromApi(apiConfig, bookId, chapter);
        if (!cancelled) {
          setApiChapterCache((prev) => ({ ...prev, [currentChapterKey]: fetched }));
          setApiLoadingKey('');
        }
      } catch (err) {
        if (!cancelled) {
          setApiError(err?.message || 'API에서 본문을 불러오지 못했습니다.');
          setApiLoadingKey('');
        }
      }
    }
    loadApiChapter();
    return () => {
      cancelled = true;
    };
  }, [resolvedSourceId, apiConfig, bookId, chapter, currentChapterKey, apiChapterCache, apiRetryNonce]);

  const currentVerses = useMemo(() => {
    if (resolvedSourceId === 'api') {
      return apiChapterCache[currentChapterKey] || [];
    }
    return activeLocalTranslation?.books?.[bookId]?.chapters?.[chapter - 1] || [];
  }, [resolvedSourceId, apiChapterCache, currentChapterKey, activeLocalTranslation, bookId, chapter]);

  const secondaryVerses = useMemo(() => {
    if (!settings.parallelMode || !secondaryLocalTranslation) return null;
    return secondaryLocalTranslation.books?.[bookId]?.chapters?.[chapter - 1] || null;
  }, [settings.parallelMode, secondaryLocalTranslation, bookId, chapter]);

  const navigateTo = useCallback((nextBookId, nextChapter, nextVerse = 1, shouldPulse = false) => {
    setBookId(nextBookId);
    setChapter(nextChapter);
    setFocusVerse(nextVerse);
    setActiveTab('read');
    if (shouldPulse) setPulseNonce((n) => n + 1);
    setResumeBanner('');

    saveLastPosition({
      bookId: nextBookId,
      chapter: nextChapter,
      verse: nextVerse,
      scrollY: 0,
    });

    setHistory((prev) => {
      const filtered = prev.filter(
        (h) => !(h.bookId === nextBookId && h.chapter === nextChapter)
      );
      const next = [
        { bookId: nextBookId, chapter: nextChapter, verse: nextVerse, visitedAt: Date.now() },
        ...filtered,
      ].slice(0, 12);
      saveHistory(next);
      return next;
    });
  }, []);

  const handleVisibleVerseChange = useCallback(
    (visibleVerse, scrollY) => {
      saveLastPosition({
        bookId,
        chapter,
        verse: visibleVerse,
        scrollY,
      });
    },
    [bookId, chapter]
  );

  const handleSetHighlight = useCallback((verseKey, color) => {
    setHighlights((prev) => {
      const next = { ...prev };
      if (!color) delete next[verseKey];
      else next[verseKey] = { color, updatedAt: Date.now() };
      saveHighlights(next);
      return next;
    });
  }, []);

  const handleToggleBookmark = useCallback(
    (verseKey) => {
      setBookmarks((prev) => {
        const next = { ...prev };
        if (next[verseKey]) {
          delete next[verseKey];
          showToast('북마크를 해제했습니다.');
        } else {
          next[verseKey] = { createdAt: Date.now() };
          showToast('북마크에 추가했습니다.');
        }
        saveBookmarks(next);
        return next;
      });
    },
    [showToast]
  );

  const handleSaveNote = useCallback((verseKey, text) => {
    setNotes((prev) => {
      const next = { ...prev };
      if (!text) delete next[verseKey];
      else next[verseKey] = { text, updatedAt: Date.now() };
      saveNotes(next);
      return next;
    });
  }, []);

  const handleToggleChapterRead = useCallback(
    (bId, ch) => {
      const key = makeChapterKey(bId, ch);
      setReadChapters((prev) => {
        const next = { ...prev };
        if (next[key]) {
          delete next[key];
          showToast(`${formatChapterLabel(bId, ch)} 완료 표시를 해제했습니다.`);
        } else {
          next[key] = Date.now();
          showToast(`${formatChapterLabel(bId, ch)} 읽기를 완료했습니다!`);
        }
        saveReadChapters(next);
        return next;
      });
    },
    [showToast]
  );

  const handleMarkBookAll = useCallback(
    (bId, markComplete) => {
      const meta = BOOKS_META[bId];
      if (!meta) return;
      setReadChapters((prev) => {
        const next = { ...prev };
        for (let c = 1; c <= meta.chapters; c += 1) {
          const key = makeChapterKey(bId, c);
          if (markComplete) next[key] = Date.now();
          else delete next[key];
        }
        saveReadChapters(next);
        return next;
      });
      showToast(
        markComplete
          ? `${meta.name} 전체(${meta.chapters}장)를 완료 표시했습니다.`
          : `${meta.name} 완료 표시를 해제했습니다.`
      );
    },
    [showToast]
  );

  const handleSaveCustomTranslation = async (record) => {
    await saveCustomTranslation(record);
    setTranslations((prev) => [...prev, record]);
    setSettings((prev) => ({ ...prev, activeSourceId: record.id }));
    setImportModalState({ open: false, tab: 'file' });
    showToast(`${record.name} (${record.verseCount.toLocaleString()}절)을 불러왔습니다.`);
  };

  const handleDeleteCustomTranslation = async (id) => {
    await deleteCustomTranslation(id);
    setTranslations((prev) => prev.filter((t) => t.id !== id));
    setSettings((prev) => ({
      ...prev,
      activeSourceId: prev.activeSourceId === id ? '' : prev.activeSourceId,
      parallelMode: false,
    }));
    showToast('불러온 본문 파일을 삭제했습니다.');
  };

  const handleSaveApiConfig = (cfg) => {
    saveApiConfig(cfg);
    setApiConfig(cfg);
    setApiChapterCache({});
    setApiError('');
    setSettings((prev) => ({ ...prev, activeSourceId: 'api' }));
    setImportModalState({ open: false, tab: 'api' });
    showToast(`${cfg.name} 연결을 저장했습니다.`);
  };

  const handleDisconnectApi = () => {
    saveApiConfig(null);
    setApiConfig(null);
    setApiChapterCache({});
    setSettings((prev) => ({
      ...prev,
      activeSourceId: prev.activeSourceId === 'api' ? '' : prev.activeSourceId,
    }));
    showToast('성경 API 연결을 해제했습니다.');
  };

  const openConnectModal = (tab = 'file') => {
    setSettingsOpen(false);
    setImportModalState({ open: true, tab });
  };

  const totalReadCount = Object.keys(readChapters).length;
  const totalReadPct = ((totalReadCount / TOTAL_CHAPTERS) * 100).toFixed(1);
  const archiveCount =
    Object.keys(highlights).length + Object.keys(bookmarks).length + Object.keys(notes).length;

  const navItems = [
    { id: 'read', label: '성경 읽기', shortLabel: '성경', icon: BookOpen },
    { id: 'search', label: '말씀 검색', shortLabel: '검색', icon: Search },
    { id: 'library', label: '내 보관함', shortLabel: '보관함', icon: Bookmark, badge: archiveCount || null },
    { id: 'plan', label: '성경 통독표', shortLabel: '통독표', icon: CheckSquare, badge: totalReadCount ? `${totalReadPct}%` : null },
    { id: 'today', label: '오늘의 말씀 · 카드', shortLabel: '오늘', icon: Sparkles },
  ];

  const toggleQuickDark = () => {
    setSettings((prev) => ({
      ...prev,
      theme: prev.theme === 'dark' ? 'light' : 'dark',
    }));
  };

  return (
    <div className="app-shell">
      {/* Desktop Sidebar Navigation */}
      <aside className="sidebar" aria-label="주 메뉴">
        <div className="brand-lockup">
          <div className="brand-mark" aria-hidden="true">
            <BookOpen size={18} />
          </div>
          <div className="brand-text">
            <h1>말씀</h1>
            <span>개역개정 성경</span>
          </div>
        </div>

        <nav className="sidebar-nav">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                id={`nav-${item.id}`}
                type="button"
                className={`nav-item ${activeTab === item.id ? 'active' : ''}`}
                onClick={() => {
                  setActiveTab(item.id);
                  setSettingsOpen(false);
                }}
              >
                <Icon size={18} />
                <span>{item.label}</span>
                {item.badge && <span className="nav-badge">{item.badge}</span>}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-progress-mini">
            <div className="sidebar-progress-row">
              <span>성경 통독</span>
              <strong style={{ color: 'var(--sage)' }}>{totalReadPct}%</strong>
            </div>
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${totalReadPct}%` }} />
            </div>
          </div>

          <button
            id="sidebar-import-btn"
            type="button"
            className="sidebar-import-btn"
            onClick={() => openConnectModal('github')}
          >
            <FileUp size={16} style={{ color: 'var(--accent)' }} />
            <span>{hasSource ? '개역개정 본문 관리' : '개역개정 본문 연결'}</span>
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="main-area">
        {/* Sticky Top Bar */}
        <header className="top-bar">
          <div className="top-bar-left">
            <button
              id="open-book-picker-btn"
              type="button"
              className="chapter-selector-btn"
              onClick={() => {
                setBookPickerOpen(true);
                setSettingsOpen(false);
              }}
            >
              <span>{formatChapterLabel(bookId, chapter)}</span>
              <ChevronDown size={16} style={{ color: 'var(--text-muted)' }} />
            </button>

            <button
              id="open-translation-btn"
              type="button"
              className="translation-pill"
              onClick={() => openConnectModal('github')}
              title="개역개정 파일 불러오기 또는 API 연결"
            >
              <span>{hasSource ? activeTranslationName : '개역개정 · 미연결'}</span>
            </button>
          </div>

          <div className="top-bar-right">
            <button
              id="quick-search-btn"
              type="button"
              className={`icon-btn ${activeTab === 'search' ? 'active' : ''}`}
              aria-label="말씀 검색"
              title="말씀 검색"
              onClick={() => {
                setActiveTab('search');
                setSettingsOpen(false);
              }}
            >
              <Search size={18} />
            </button>

            <button
              id="quick-theme-toggle-btn"
              type="button"
              className="icon-btn"
              aria-label={settings.theme === 'dark' ? '밝은 테마로 전환' : '어두운 테마로 전환'}
              title={settings.theme === 'dark' ? '밝은 테마' : '어두운 테마'}
              onClick={toggleQuickDark}
            >
              {settings.theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
            </button>

            <button
              id="open-settings-btn"
              type="button"
              className={`icon-btn ${settingsOpen ? 'active' : ''}`}
              aria-label="글자 크기 및 화면 설정"
              title="글자 크기 및 화면 설정"
              onClick={() => setSettingsOpen((o) => !o)}
            >
              <SlidersHorizontal size={18} />
            </button>
          </div>
        </header>

        {/* Main Content Switcher */}
        <main style={{ flex: 1 }}>
          {bootstrapping ? (
            <div className="reader-container" style={{ textAlign: 'center', paddingTop: 96 }}>
              <div style={{ fontSize: 16, fontWeight: 600 }}>저장된 개역개정 데이터를 확인 중입니다...</div>
            </div>
          ) : (
            <>
              {activeTab === 'read' && (
                <ReaderView
                  verses={currentVerses}
                  secondaryVerses={secondaryVerses}
                  hasSource={hasSource}
                  isLoadingChapter={resolvedSourceId === 'api' && apiLoadingKey === currentChapterKey}
                  chapterError={resolvedSourceId === 'api' ? apiError : ''}
                  activeTranslationName={activeTranslationName}
                  secondaryTranslationName={secondaryLocalTranslation?.name || ''}
                  bookId={bookId}
                  chapter={chapter}
                  focusVerse={focusVerse}
                  pulseNonce={pulseNonce}
                  settings={settings}
                  highlights={highlights}
                  bookmarks={bookmarks}
                  notes={notes}
                  readChapters={readChapters}
                  resumeBanner={resumeBanner}
                  onDismissResumeBanner={() => setResumeBanner('')}
                  onNavigate={(b, c, v) => navigateTo(b, c, v, false)}
                  onVisibleVerseChange={handleVisibleVerseChange}
                  onSetHighlight={handleSetHighlight}
                  onToggleBookmark={handleToggleBookmark}
                  onSaveNote={handleSaveNote}
                  onToggleChapterRead={handleToggleChapterRead}
                  onCreateVerseCard={(versePayload) => {
                    setCardVerseDraft(versePayload);
                    setActiveTab('today');
                  }}
                  onOpenConnectModal={openConnectModal}
                  onRetryChapter={() => {
                    setApiError('');
                    setApiRetryNonce((n) => n + 1);
                  }}
                  onCopySuccess={showToast}
                />
              )}

              {activeTab === 'search' && (
                <SearchView
                  bibleData={activeLocalTranslation?.books || null}
                  activeTranslationName={activeTranslationName}
                  currentBookId={bookId}
                  onJumpToVerse={(b, c, v) => navigateTo(b, c, v, true)}
                  onOpenConnectModal={openConnectModal}
                />
              )}

              {activeTab === 'library' && (
                <LibraryView
                  bibleData={activeLocalTranslation?.books || null}
                  highlights={highlights}
                  bookmarks={bookmarks}
                  notes={notes}
                  onJumpToVerse={(b, c, v) => navigateTo(b, c, v, true)}
                  onRemoveHighlight={(key) => handleSetHighlight(key, null)}
                  onRemoveBookmark={(key) => handleToggleBookmark(key)}
                  onSaveNote={handleSaveNote}
                  onNotify={showToast}
                />
              )}

              {activeTab === 'plan' && (
                <ReadingPlanView
                  readChapters={readChapters}
                  onToggleChapterRead={handleToggleChapterRead}
                  onMarkBookAll={handleMarkBookAll}
                  onOpenChapter={(b, c) => navigateTo(b, c, 1, false)}
                />
              )}

              {activeTab === 'today' && (
                <TodayAndCardView
                  key={
                    cardVerseDraft
                      ? `${cardVerseDraft.bookId}:${cardVerseDraft.chapter}:${cardVerseDraft.verse}`
                      : 'daily'
                  }
                  bibleData={activeLocalTranslation?.books || null}
                  activeTranslationName={activeTranslationName}
                  initialCardVerse={cardVerseDraft}
                  onJumpToVerse={(b, c, v) => navigateTo(b, c, v, true)}
                  onOpenConnectModal={openConnectModal}
                  onNotify={showToast}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Mobile Bottom Tab Navigation */}
      <nav className="mobile-bottom-nav" aria-label="모바일 하단 메뉴">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              className={`mobile-nav-btn ${activeTab === item.id ? 'active' : ''}`}
              onClick={() => {
                setActiveTab(item.id);
                setSettingsOpen(false);
              }}
            >
              <Icon size={19} />
              <span>{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* Modals & Popovers */}
      {bookPickerOpen && (
        <BookPickerModal
          currentBookId={bookId}
          currentChapter={chapter}
          readChapters={readChapters}
          history={history}
          onSelect={(b, c, v) => navigateTo(b, c, v, v > 1)}
          onClose={() => setBookPickerOpen(false)}
        />
      )}

      {settingsOpen && (
        <SettingsPopover
          settings={settings}
          hasMultipleTranslations={translations.length > 1 && resolvedSourceId !== 'api'}
          onChangeSettings={setSettings}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {importModalState.open && (
        <ImportModal
          translations={translations}
          activeSourceId={resolvedSourceId}
          apiConfig={apiConfig}
          parallelMode={settings.parallelMode}
          initialTab={importModalState.tab}
          onSelectSource={(id) => {
            setSettings((prev) => ({ ...prev, activeSourceId: id }));
            showToast('개역개정 본문 소스를 전환했습니다.');
          }}
          onToggleParallel={(enabled) =>
            setSettings((prev) => ({ ...prev, parallelMode: enabled }))
          }
          onSaveTranslation={handleSaveCustomTranslation}
          onDeleteTranslation={handleDeleteCustomTranslation}
          onSaveApiConfig={handleSaveApiConfig}
          onDisconnectApi={handleDisconnectApi}
          onClose={() => setImportModalState((s) => ({ ...s, open: false }))}
        />
      )}

      {toastMsg && (
        <div className="toast" role="status" aria-live="polite">
          {toastMsg}
        </div>
      )}
    </div>
  );
}
