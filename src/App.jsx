import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AudioLines,
  BookOpen,
  Bookmark,
  Building2,
  CheckSquare,
  ChevronDown,
  FileMusic,
  FileUp,
  Languages,
  Mic,
  Moon,
  Music,
  PenTool,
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
  DEFAULT_PROFILE,
  createProfileRecord,
  deleteCustomTranslation,
  deleteProfileData,
  deleteRecording,
  deleteSheet,
  listCustomTranslations,
  listRecordings,
  listSheets,
  loadActiveProfileId,
  loadApiConfig,
  loadBookmarks,
  loadChapterInk,
  loadGeminiConfig,
  loadHighlights,
  loadHistory,
  loadLastPosition,
  loadNotes,
  loadProfiles,
  loadReadChapters,
  loadSettings,
  saveActiveProfileId,
  saveApiConfig,
  saveBookmarks,
  saveChapterInk,
  saveCustomTranslation,
  saveGeminiConfig,
  saveHighlights,
  saveHistory,
  saveLastPosition,
  saveNotes,
  saveProfiles,
  saveReadChapters,
  saveRecording,
  saveSettings,
  saveSheet,
} from './utils/storage';
import { fetchChapterFromApi } from './utils/bibleApi';
import { fetchEnglishChapterMap } from './utils/studyApi';
import { pickSupportedAudioMime } from './utils/audioRecording';
import {
  ChapterReadingTracker,
  isEnglishVerseList,
  snapCompletedWordEnd,
} from './utils/readingTracker';
import {
  BASE_CHARS_PER_SEC,
  INTER_VERSE_PAUSE_SEC,
  computeRecordingScrollStep,
  createPaceTrackerState,
  stepVoicePaceTracker,
} from './utils/recordingScrollMath';
import { OfflineFollowSttSession } from './utils/offlineFollowStt';
import { getRunningVersionId, verifyAndLaunchVersion } from './utils/versionManager';
import {
  countUrgentProgramDeadlines,
  loadChurchHubData,
  resolveProfileChurch,
} from './utils/churchStore';
import ReaderView from './components/ReaderView';
import BookPickerModal from './components/BookPickerModal';
import SettingsPopover from './components/SettingsPopover';
import SearchView from './components/SearchView';
import LibraryView from './components/LibraryView';
import ReadingPlanView from './components/ReadingPlanView';
import TodayAndCardView from './components/TodayAndCardView';
import PraiseView from './components/PraiseView';
import HymnLibraryView from './components/HymnLibraryView';
import ChurchHubView from './components/ChurchHubView';
import ImportModal from './components/ImportModal';
import VerseStudyModal from './components/VerseStudyModal';
import VoiceJumpModal from './components/VoiceJumpModal';
import ProfileModal, { ProfileAvatar } from './components/ProfileModal';
import {
  ActiveRecordingBar,
  SaveRecordingModal,
} from './components/RecordingBarAndModal';

/**
 * Resolve the exact DOM bounding box of the currently-read text block:
 * - When reading parallel English (`readingLang === 'en'`), targets `.verse-english-line`
 *   so auto-scrolling tracks and guards the actual English lines (not the Korean text above!).
 * - Otherwise targets the full `#verse-N` row.
 */
function getReadingTargetRect(verseNum, readingLang = 'ko') {
  const el = document.getElementById(`verse-${verseNum}`);
  if (!el) return null;
  if (readingLang === 'en') {
    const engEl =
      el.querySelector('.verse-english-line') || el.querySelector('.verse-parallel-second');
    if (engEl) return engEl.getBoundingClientRect();
  }
  return el.getBoundingClientRect();
}

function loadSavedFollowLang() {
  try {
    return window.localStorage.getItem('bible_follow_lang_pref_v1') === 'en' ? 'en' : 'ko';
  } catch {
    return 'ko';
  }
}

const VALID_TABS = new Set(['read', 'search', 'hymns', 'praise', 'library', 'plan', 'today', 'church']);
const LAST_TAB_STORAGE_KEY = 'bible_nkrv_last_tab_v1';

function loadSavedActiveTab() {
  try {
    const raw = window.localStorage.getItem(LAST_TAB_STORAGE_KEY);
    if (!raw) return 'read';
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      VALID_TABS.has(parsed.tab) &&
      Date.now() - (Number(parsed.updatedAt) || 0) <= 12 * 3600 * 1000
    ) {
      return parsed.tab;
    }
  } catch {
    // Ignore storage errors
  }
  return 'read';
}

export default function App() {
  const [activeTab, setActiveTab] = useState(() => loadSavedActiveTab()); // 'read' | 'search' | 'hymns' | 'praise' | 'library' | 'plan' | 'today' | 'church'

  // Multi-profile state (existing user data migrates cleanly to 'default' profile)
  const [profiles, setProfiles] = useState(() => loadProfiles());
  const [activeProfileId, setActiveProfileId] = useState(() => {
    const list = loadProfiles();
    const savedId = loadActiveProfileId();
    return list.some((p) => p.id === savedId) ? savedId : list[0].id;
  });
  const profile = useMemo(
    () => profiles.find((p) => p.id === activeProfileId) || profiles[0] || DEFAULT_PROFILE,
    [profiles, activeProfileId]
  );
  const resolvedChurch = useMemo(() => resolveProfileChurch(profile), [profile]);
  const [urgentChurchDeadlines, setUrgentChurchDeadlines] = useState(() => {
    const initialChurch = resolveProfileChurch(profile);
    return countUrgentProgramDeadlines(loadChurchHubData(activeProfileId, initialChurch.id).programs);
  });
  const [profileModalOpen, setProfileModalOpen] = useState(false);

  // Pair settings with their owning profileId so switching profiles never cross-writes settings
  const [settingsState, setSettingsState] = useState(() => ({
    profileId: activeProfileId,
    value: loadSettings(activeProfileId),
  }));
  const settings = settingsState.value;
  const setSettings = useCallback((updater) => {
    setSettingsState((prev) => {
      const nextVal = typeof updater === 'function' ? updater(prev.value) : updater;
      saveSettings(nextVal, prev.profileId);
      return { profileId: prev.profileId, value: nextVal };
    });
  }, []);

  // Dedicated NKRV data sources: user-imported local files (IndexedDB) + optional Bible API config
  const [translations, setTranslations] = useState([]);
  const [recordings, setRecordings] = useState([]);
  const [customSheets, setCustomSheets] = useState([]);
  const [chapterInkState, setChapterInkState] = useState({ key: '', strokes: [] });
  const [apiConfig, setApiConfig] = useState(() => loadApiConfig());
  const [geminiConfig, setGeminiConfig] = useState(() => loadGeminiConfig());
  const [bootstrapping, setBootstrapping] = useState(true);

  // Live API chapter cache { ["bookId:chapter"]: string[] }
  const [apiChapterCache, setApiChapterCache] = useState({});
  const [apiLoadingKey, setApiLoadingKey] = useState('');
  const [apiError, setApiError] = useState('');
  const [apiRetryNonce, setApiRetryNonce] = useState(0);

  // Optional inline English overlay map (WEB / KJV)
  const [englishOverlayData, setEnglishOverlayData] = useState({ key: '', map: null });

  // Bible Reading Voice Recorder + Live Follow-Reading state
  const [recState, setRecState] = useState('idle'); // 'idle' | 'recording' | 'paused'
  const [recChapterInfo, setRecChapterInfo] = useState({ bookId: 0, chapter: 1 });
  const [recElapsedSec, setRecElapsedSec] = useState(0);
  const [recLevel, setRecLevel] = useState(0);
  const [readingSync, setReadingSync] = useState({
    anchorVerse: 0,
    confirmedVerse: 0,
    confirmedCharEnd: 0,
    confidence: 0,
  });
  const [trackerStatus, setTrackerStatus] = useState('idle'); // 'idle' | 'speaking'
  const [recordingDraft, setRecordingDraft] = useState(null);
  const [preferredDirHandle, setPreferredDirHandle] = useState(null);

  // Real-time Speech-to-Text Follow-Reading mode (Korean + optional English parallel)
  const [followReading, setFollowReading] = useState(false);
  const [followLangPref, setFollowLangPref] = useState(() => loadSavedFollowLang()); // 'ko' | 'en'
  const [inkToolbarOpen, setInkToolbarOpen] = useState(false);
  const [meditationActive, setMeditationActive] = useState(false);
  const followLangRef = useRef(loadSavedFollowLang());
  const englishVersesListRef = useRef([]);

  const mediaRecorderRef = useRef(null);
  const mediaStreamRef = useRef(null);
  const audioChunksRef = useRef([]);
  const recMetaRef = useRef({ ext: 'webm', mimeType: 'audio/webm', bookId: 0, chapter: 1 });
  const recElapsedRef = useRef(0);
  const recCancelledRef = useRef(false);
  const recTimerRef = useRef(null);
  const audioCtxRef = useRef(null);
  const meterRafRef = useRef(null);
  const recLevelRef = useRef(0);
  const trackedVerseRef = useRef(0);
  const recCursorRef = useRef({
    chapterKey: '',
    anchorVerse: 1,
    verse: 1,
    charFloat: 0,
    pauseRemainSec: 0,
    hasSpoken: false,
  });
  const currentVersesRef = useRef([]);
  const userTouchingScrollRef = useRef(false);
  const cameraTargetYRef = useRef(null);
  const cameraRafRef = useRef(0);
  const followTeleprompterRef = useRef({
    verse: 0,
    progress: 0,
    lastDocY: null,
    lastSpeechTs: 0,
    lastSttEventTs: 0,
    isSpeakingNow: false,
    speechEndTs: 0,
    liveVelPxSec: 22,
    smoothVelPxSec: 0,
    charsPerSec: 6.4,
    confirmedGlobalChar: 0,
    visualGlobalChar: 0,
    lastEmittedVerse: 0,
    lastEmittedCharEnd: 0,
  });
  const followRecRef = useRef(null);
  const followActiveRef = useRef(false);
  const followRecRunningRef = useRef(false);
  const followRestartTimerRef = useRef(null);
  const followTrackerRef = useRef(null);
  const followTrackerChapterRef = useRef('');
  const followChapterEpochRef = useRef(0);
  const followLauncherRef = useRef(null);
  const followOfflineSttRef = useRef(null);
  const followOfflineModeRef = useRef(false);
  const nextChapterTargetRef = useRef(null);
  const nextChapterVersesRef = useRef([]);
  const nextEnglishVersesListRef = useRef([]);
  const nextChapterTrackerRef = useRef(null);
  const [voiceSeamlessRestore, setVoiceSeamlessRestore] = useState(null);
  const activeProfileIdRef = useRef(activeProfileId);
  useEffect(() => {
    activeProfileIdRef.current = activeProfileId;
  }, [activeProfileId]);

  // Resume active profile's last reading position on startup
  const initialSavedPos = useMemo(() => loadLastPosition(activeProfileId), [activeProfileId]);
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

  // Per-profile user data states
  const [history, setHistory] = useState(() => loadHistory(activeProfileId));
  const [highlights, setHighlights] = useState(() => loadHighlights(activeProfileId));
  const [bookmarks, setBookmarks] = useState(() => loadBookmarks(activeProfileId));
  const [notes, setNotes] = useState(() => loadNotes(activeProfileId));
  const [readChapters, setReadChapters] = useState(() => loadReadChapters(activeProfileId));

  // Modals & transient UI
  const [bookPickerOpen, setBookPickerOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [importModalState, setImportModalState] = useState({ open: false, tab: 'github' });
  const [studyModal, setStudyModal] = useState({ open: false, verse: 1, tab: 'languages' });
  const [voiceModalOpen, setVoiceModalOpen] = useState(false);
  const [cardVerseDraft, setCardVerseDraft] = useState(null);
  const [toastMsg, setToastMsg] = useState('');

  const showToast = useCallback((msg) => {
    setToastMsg(msg);
  }, []);

  useEffect(() => {
    if (!toastMsg) return undefined;
    const t = setTimeout(() => setToastMsg(''), 2800);
    return () => clearTimeout(t);
  }, [toastMsg]);

  // Persist current active tab so returning from Android background resumes right where the user left off
  useEffect(() => {
    try {
      window.localStorage.setItem(
        LAST_TAB_STORAGE_KEY,
        JSON.stringify({ tab: activeTab, updatedAt: Date.now() })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [activeTab]);

  // Centralized Hardware/Gesture Back Button Controller:
  // Walks back through open modals -> meditation fullscreen/steps -> tabs -> main Bible screen.
  // Once at the root screen with nothing left to go back to, does NOT trap history so Android
  // naturally sends the PWA to background while keeping all meditation/reading progress auto-saved!
  const childBackRef = useRef({ handler: null, hasBack: false });
  const [childHasBack, setChildHasBack] = useState(false);
  const [backGuardTick, setBackGuardTick] = useState(0);

  const handleRegisterChildBack = useCallback((handler, hasBack) => {
    childBackRef.current = { handler: handler || null, hasBack: Boolean(hasBack) };
    setChildHasBack(Boolean(hasBack));
  }, []);

  const hasInAppBackTarget = Boolean(
    recordingDraft ||
      studyModal.open ||
      voiceModalOpen ||
      bookPickerOpen ||
      importModalState.open ||
      profileModalOpen ||
      settingsOpen ||
      childHasBack ||
      activeTab !== 'read'
  );

  const backStateRef = useRef({
    recordingDraft: null,
    studyOpen: false,
    voiceOpen: false,
    bookPickerOpen: false,
    importOpen: false,
    profileOpen: false,
    settingsOpen: false,
    activeTab: 'read',
  });
  useEffect(() => {
    backStateRef.current = {
      recordingDraft,
      studyOpen: studyModal.open,
      voiceOpen: voiceModalOpen,
      bookPickerOpen,
      importOpen: importModalState.open,
      profileOpen: profileModalOpen,
      settingsOpen,
      activeTab,
    };
  }, [
    recordingDraft,
    studyModal.open,
    voiceModalOpen,
    bookPickerOpen,
    importModalState.open,
    profileModalOpen,
    settingsOpen,
    activeTab,
  ]);

  // Stamp root history entry on mount
  useEffect(() => {
    try {
      if (!window.history.state?.bibleAppNav) {
        window.history.replaceState(
          { ...(window.history.state || {}), bibleAppNav: 'root' },
          ''
        );
      }
    } catch {
      // Ignore restricted history APIs
    }
  }, []);

  // Maintain a single history guard entry whenever there is an in-app screen/step/modal to go back from
  useEffect(() => {
    if (!hasInAppBackTarget) return;
    try {
      if (window.history.state?.bibleAppNav !== 'guard') {
        window.history.pushState({ bibleAppNav: 'guard', ts: Date.now() }, '');
      }
    } catch {
      // Ignore restricted history APIs
    }
  }, [hasInAppBackTarget, backGuardTick]);

  useEffect(() => {
    const onPopState = () => {
      const s = backStateRef.current;
      let handled = false;
      let landedAtRoot = false;

      if (s.recordingDraft) {
        setRecordingDraft(null);
        handled = true;
      } else if (s.studyOpen) {
        setStudyModal((prev) => ({ ...prev, open: false }));
        handled = true;
      } else if (s.voiceOpen) {
        setVoiceModalOpen(false);
        handled = true;
      } else if (s.bookPickerOpen) {
        setBookPickerOpen(false);
        handled = true;
      } else if (s.importOpen) {
        setImportModalState((prev) => ({ ...prev, open: false }));
        handled = true;
      } else if (s.profileOpen) {
        setProfileModalOpen(false);
        handled = true;
      } else if (s.settingsOpen) {
        setSettingsOpen(false);
        handled = true;
      } else if (childBackRef.current.handler && childBackRef.current.handler()) {
        handled = true;
      } else if (s.activeTab !== 'read') {
        setActiveTab('read');
        handled = true;
        landedAtRoot = true;
      }

      if (handled) {
        // Trigger re-evaluation so guard is re-pushed ONLY if more in-app back steps remain
        setBackGuardTick((n) => n + 1);
        if (landedAtRoot) {
          showToast('메인 화면입니다. 뒤로가기를 한 번 더 누르면 백그라운드로 전환됩니다(묵상 자동 저장됨).');
        }
      } else {
        // Already at root with no more in-app back targets: stay on root so next Back naturally backgrounds the PWA
        showToast('더 이상 이전 화면이 없습니다. 한 번 더 뒤로가기를 누르면 백그라운드로 전환됩니다.');
      }
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [showToast]);

  // Apply active profile's reading theme to document root
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', settings.theme);
  }, [settings.theme]);

  // Load locally saved 개역개정 translations, recordings, and praise sheets from IndexedDB
  useEffect(() => {
    let cancelled = false;
    async function bootstrap() {
      const [savedTranslations, savedRecordings, savedSheets] = await Promise.all([
        listCustomTranslations(),
        listRecordings(),
        listSheets(),
      ]);
      if (!cancelled) {
        setTranslations(savedTranslations);
        setRecordings(savedRecordings);
        setCustomSheets(savedSheets);
        setBootstrapping(false);
      }
    }
    bootstrap();
    return () => {
      cancelled = true;
    };
  }, []);

  // Cleanup active recording resources on unmount
  const cleanupRecordingHardware = useCallback(() => {
    if (recTimerRef.current) {
      clearInterval(recTimerRef.current);
      recTimerRef.current = null;
    }
    if (meterRafRef.current) {
      cancelAnimationFrame(meterRafRef.current);
      meterRafRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    mediaRecorderRef.current = null;
    recLevelRef.current = 0;
    trackedVerseRef.current = 0;
    recCursorRef.current = {
      chapterKey: '',
      anchorVerse: 1,
      verse: 1,
      charFloat: 0,
      pauseRemainSec: 0,
      hasSpoken: false,
    };
    setRecLevel(0);
    setReadingSync({ anchorVerse: 0, confirmedVerse: 0, confirmedCharEnd: 0, confidence: 0 });
    setTrackerStatus('idle');
  }, []);

  const stopFollowReading = useCallback(() => {
    followActiveRef.current = false;
    followRecRunningRef.current = false;
    followOfflineModeRef.current = false;
    followLauncherRef.current = null;
    if (followRestartTimerRef.current) {
      clearTimeout(followRestartTimerRef.current);
      followRestartTimerRef.current = null;
    }
    if (followOfflineSttRef.current) {
      try {
        followOfflineSttRef.current.stop();
      } catch {
        // Ignore stop errors
      }
      followOfflineSttRef.current = null;
    }
    if (followRecRef.current) {
      try {
        followRecRef.current.onstart = null;
        followRecRef.current.onend = null;
        followRecRef.current.onerror = null;
        followRecRef.current.onresult = null;
        followRecRef.current.stop();
      } catch {
        // Ignore stop errors
      }
      followRecRef.current = null;
    }
    followTrackerRef.current = null;
    followTrackerChapterRef.current = '';
    nextChapterTrackerRef.current = null;
    setFollowReading(false);
    if (recState === 'idle') {
      trackedVerseRef.current = 0;
      setReadingSync({ anchorVerse: 0, confirmedVerse: 0, confirmedCharEnd: 0, confidence: 0 });
    }
  }, [recState]);

  useEffect(
    () => () => {
      cleanupRecordingHardware();
      if (followRestartTimerRef.current) clearTimeout(followRestartTimerRef.current);
      if (followOfflineSttRef.current) {
        try {
          followOfflineSttRef.current.stop();
        } catch {
          // Ignore
        }
        followOfflineSttRef.current = null;
      }
      if (followRecRef.current) {
        try {
          followRecRef.current.onend = null;
          followRecRef.current.stop();
        } catch {
          // Ignore
        }
      }
    },
    [cleanupRecordingHardware]
  );

  // Stop Follow-Reading when leaving the Read tab
  useEffect(() => {
    if (activeTab !== 'read' && followActiveRef.current) {
      stopFollowReading();
    }
  }, [activeTab, stopFollowReading]);

  const cancelCameraScroll = useCallback(() => {
    cameraTargetYRef.current = null;
    if (cameraRafRef.current) {
      cancelAnimationFrame(cameraRafRef.current);
      cameraRafRef.current = 0;
    }
  }, []);

  // One-shot smooth scroll used when user manually taps a verse or relocates to a new verse
  const scrollToReadingVerseOnce = useCallback((verseNum, readingLang = 'ko') => {
    const rect = getReadingTargetRect(verseNum, readingLang);
    if (!rect) return;
    const vh = window.innerHeight || 780;
    const desiredTop = Math.max(150, Math.round(vh * 0.30));
    const maxScroll = Math.max(0, document.documentElement.scrollHeight - vh);
    const nextTarget = Math.max(
      0,
      Math.min(maxScroll, Math.round(window.scrollY + rect.top - desiredTop))
    );
    if (Math.abs(nextTarget - window.scrollY) < 12) return;

    cameraTargetYRef.current = nextTarget;
    if (cameraRafRef.current) return;

    let prevTs = 0;
    let carry = 0;
    const glide = (now) => {
      if (cameraTargetYRef.current === null || userTouchingScrollRef.current) {
        cameraRafRef.current = 0;
        return;
      }
      if (!prevTs) prevTs = now;
      const dt = Math.min(0.05, Math.max(0.008, (now - prevTs) / 1000));
      prevTs = now;

      const target = cameraTargetYRef.current;
      const diff = target - window.scrollY;
      if (Math.abs(diff) <= 1.2) {
        window.scrollTo({ top: target, behavior: 'auto' });
        cameraTargetYRef.current = null;
        cameraRafRef.current = 0;
        return;
      }
      const maxStep = 280 * dt;
      const step = Math.max(-maxStep, Math.min(maxStep, diff * Math.min(0.18, dt * 4.8)));
      carry += step;
      const whole = Math.trunc(carry);
      if (whole !== 0) {
        carry -= whole;
        window.scrollBy({ top: whole, left: 0, behavior: 'auto' });
      }
      cameraRafRef.current = requestAnimationFrame(glide);
    };

    cameraRafRef.current = requestAnimationFrame(glide);
  }, []);

  // Continuous 60fps Anti-Surge Teleprompter for Follow-Reading mode:
  // - Keeps scrolling gently little by little while reading so it NEVER pauses-then-surges!
  // - Targets `.verse-english-line` when reading parallel English so the Korean lines above
  //   can scroll past the top bar naturally without ever freezing the English lines!
  useEffect(() => {
    if (!followReading || activeTab !== 'read') return undefined;

    let rafId = 0;
    let lastTs = 0;
    let carryPx = 0;
    let userPauseUntil = 0;

    const isControlTouch = (ev) => Boolean(ev?.target?.closest?.('.recording-sticky-bar'));
    const onTouchStart = (ev) => {
      if (isControlTouch(ev)) return;
      userTouchingScrollRef.current = true;
      userPauseUntil = performance.now() + 900;
      followTeleprompterRef.current.smoothVelPxSec = 0;
      cancelCameraScroll();
    };
    const onTouchEnd = (ev) => {
      if (isControlTouch(ev)) return;
      userTouchingScrollRef.current = false;
      userPauseUntil = performance.now() + 700;
    };
    const onWheel = () => {
      userPauseUntil = performance.now() + 900;
      followTeleprompterRef.current.smoothVelPxSec = 0;
      cancelCameraScroll();
    };

    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('touchcancel', onTouchEnd, { passive: true });
    window.addEventListener('wheel', onWheel, { passive: true });

    const tick = (now) => {
      if (!lastTs) lastTs = now;
      const dtSec = Math.min(0.08, Math.max(0.004, (now - lastTs) / 1000));
      lastTs = now;

      const tp = followTeleprompterRef.current;
      const activeTracker = followTrackerRef.current;
      const isEnText = Boolean(
        activeTracker?.isActiveEnglishText?.() || tp.lastEmittedLang === 'en'
      );

      // Strict Zero-Premature-Bold 60fps Character Sweep:
      // - Sweeps visualGlobalChar smoothly character-by-character RIGHT UP TO STT-confirmed position
      //   (`confirmedGlobalChar`) so unread words or next verses NEVER turn bold before you read them!
      // - Scales sweep pace for English (~17.5–42 chars/sec) vs Korean (~6.4–18 chars/sec).
      if (
        activeTracker &&
        activeTracker.isLockedOn() &&
        tp.confirmedGlobalChar > 0 &&
        tp.visualGlobalChar < tp.confirmedGlobalChar
      ) {
        const cps = isEnText
          ? Math.max(10.0, Math.min(42.0, tp.charsPerSec || 17.5))
          : Math.max(4.5, Math.min(18.0, tp.charsPerSec || 6.4));
        const behind = tp.confirmedGlobalChar - tp.visualGlobalChar;
        const maxSweep = isEnText ? 140 : 54;
        const sweepCps = Math.min(maxSweep, cps * 2.4 + behind * 9.0);
        tp.visualGlobalChar = Math.min(
          tp.confirmedGlobalChar,
          tp.visualGlobalChar + sweepCps * dtSec
        );
        const snap = activeTracker.snapshotAtGlobalChar(Math.round(tp.visualGlobalChar));
        if (
          snap.confirmedVerse > 0 &&
          (snap.confirmedVerse !== tp.lastEmittedVerse ||
            snap.confirmedCharEnd !== tp.lastEmittedCharEnd ||
            snap.readingLang !== tp.lastEmittedLang)
        ) {
          tp.lastEmittedVerse = snap.confirmedVerse;
          tp.lastEmittedCharEnd = snap.confirmedCharEnd;
          tp.lastEmittedLang = snap.readingLang || 'ko';
          tp.verse = snap.confirmedVerse;
          tp.progress = snap.progressInVerse;
          trackedVerseRef.current = snap.confirmedVerse;
          setReadingSync({
            anchorVerse: snap.anchorVerse,
            confirmedVerse: snap.confirmedVerse,
            confirmedCharEnd: snap.confirmedCharEnd,
            confidence: snap.confidence,
            readingLang: snap.readingLang || 'ko',
          });
        }
      }

      if (
        tp.verse > 0 &&
        !userTouchingScrollRef.current &&
        now >= userPauseUntil &&
        cameraTargetYRef.current === null
      ) {
        const rect = getReadingTargetRect(tp.verse, tp.lastEmittedLang);
        if (rect) {
          const vh = window.innerHeight || 780;
          const stickyEl =
            document.querySelector('.recording-sticky-bar') ||
            document.querySelector('.top-bar');
          const safeTopY = (stickyEl ? stickyEl.getBoundingClientRect().bottom : 62) + 14;
          const focalY = Math.max(safeTopY + 48, Math.round(vh * 0.34));
          const clampedProg = Math.max(0, Math.min(1, tp.progress));
          const intraOffset = clampedProg * Math.max(0, rect.height - 24);
          const lineY = rect.top + intraOffset;
          const errorPx = lineY - focalY;

          // Hold scroll before an unfinished verse scrolls off the top of the screen,
          // while allowing tall multi-line English/parallel verses to keep the active line in view!
          const verseUnfinished = clampedProg < (isEnText ? 0.88 : 0.94);
          const guardTop =
            rect.height > vh * 0.25 ? Math.max(rect.top, lineY - 36) : rect.top;
          const headroomPx = guardTop - safeTopY;

          const silenceMs = tp.lastSpeechTs ? now - tp.lastSpeechTs : 9999;
          const stillSpeakingWindow = tp.isSpeakingNow ? (isEnText ? 3400 : 2800) : 2200;
          // Keep scrolling steadily across normal Android STT 1~3s packet gaps while actively reading
          let coastFactor = 1;
          if (silenceMs > stillSpeakingWindow) {
            coastFactor = Math.max(0, 1 - (silenceMs - stillSpeakingWindow) / 850);
          }

          let targetVel = 0;
          if (verseUnfinished && headroomPx <= 2 && errorPx <= 24) {
            // Hard stop: never let an unfinished verse disappear past the top bar
            targetVel = 0;
            tp.smoothVelPxSec = 0;
            carryPx = 0;
          } else if (coastFactor > 0 || errorPx > 56) {
            // Pure speed-synced continuous scrolling while headroom remains
            const effCoast = Math.max(coastFactor, errorPx > 56 ? 0.65 : 0);
            const maxFeed = isEnText ? 86 : 68;
            const maxCap = isEnText ? 116 : 88;
            const baseFeed = Math.max(14, Math.min(maxFeed, tp.liveVelPxSec)) * effCoast;
            const speedSyncAdj = Math.max(
              -baseFeed * 0.42,
              Math.min(isEnText ? 46 : 28, errorPx * (isEnText ? 0.52 : 0.45))
            );
            targetVel = Math.max(8 * effCoast, baseFeed + speedSyncAdj);
            targetVel = Math.min(maxCap, targetVel);
            // Smoothly brake to 0 as unfinished verse approaches safeTopY
            if (verseUnfinished && headroomPx < 56 && errorPx <= 24) {
              targetVel *= Math.max(0, headroomPx / 56);
            }
          }

          // Slew-rate limited velocity change -> pure gradual speed sync, zero sudden lurches!
          const maxUp = (isEnText ? 48 : 36) * dtSec;
          const maxDown =
            verseUnfinished && headroomPx < 56 && errorPx <= 24 ? 140 * dtSec : 48 * dtSec;
          const vDiff = targetVel - tp.smoothVelPxSec;
          if (vDiff > 0) {
            tp.smoothVelPxSec += Math.min(maxUp, vDiff);
          } else {
            tp.smoothVelPxSec += Math.max(-maxDown, vDiff);
          }

          const maxScroll = Math.max(0, document.documentElement.scrollHeight - vh);
          if (tp.smoothVelPxSec > 0.35 && window.scrollY < maxScroll - 0.5) {
            carryPx += tp.smoothVelPxSec * dtSec;
            const wholePx = Math.trunc(carryPx);
            const maxStep =
              verseUnfinished && errorPx <= 24 ? Math.max(0, Math.floor(headroomPx)) : wholePx;
            const stepPx = Math.min(wholePx, maxStep);
            if (stepPx >= 1) {
              carryPx -= stepPx;
              window.scrollBy({ top: stepPx, left: 0, behavior: 'auto' });
            } else if (verseUnfinished && headroomPx <= 2 && errorPx <= 24) {
              carryPx = 0;
            }
          }
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      userTouchingScrollRef.current = false;
      cancelCameraScroll();
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchEnd);
      window.removeEventListener('wheel', onWheel);
    };
  }, [followReading, activeTab, cancelCameraScroll]);

  const handleToggleFollowReading = useCallback(() => {
    if (followActiveRef.current) {
      cancelCameraScroll();
      stopFollowReading();
      showToast('실시간 따라읽기를 종료했습니다.');
      return;
    }
    if (recState !== 'idle') {
      showToast('녹음 중에는 상단 녹음 바에서 음성 연동 추적이 동작합니다. (절을 탭해 위치 맞춤 가능)');
      return;
    }
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    const startOfflineDirectly =
      !SpeechRec || (typeof navigator !== 'undefined' && navigator.onLine === false);

    // Full-chapter zero-bias tracker: user can begin reading from ANY verse (beginning, middle, or end)
    // and it locks onto the exact verse without ever prematurely bolding verse 1!
    const versesList = currentVersesRef.current || [];
    const tracker = new ChapterReadingTracker(versesList, 1);
    if (englishVersesListRef.current.length > 0) {
      tracker.setEnglishVerses(englishVersesListRef.current);
    }
    tracker.setPreferredLang(followLangRef.current);
    followTrackerRef.current = tracker;
    followTrackerChapterRef.current = `${bookId}:${chapter}:${versesList.length}`;
    if (nextChapterVersesRef.current.length > 0) {
      const nextTr = new ChapterReadingTracker(nextChapterVersesRef.current, 1);
      if (nextEnglishVersesListRef.current.length > 0) {
        nextTr.setEnglishVerses(nextEnglishVersesListRef.current);
      }
      nextTr.setPreferredLang(followLangRef.current);
      nextChapterTrackerRef.current = nextTr;
    } else {
      nextChapterTrackerRef.current = null;
    }
    followActiveRef.current = true;
    followOfflineModeRef.current = false;
    const initialIsEn = tracker.isActiveEnglishText() || followLangRef.current === 'en';
    const hasParallelEng = englishVersesListRef.current.length > 0;
    followTeleprompterRef.current = {
      verse: 0,
      progress: 0,
      lastDocY: null,
      lastSpeechTs: 0,
      lastSttEventTs: 0,
      isSpeakingNow: false,
      speechEndTs: 0,
      liveVelPxSec: hasParallelEng ? 34 : 22,
      smoothVelPxSec: 0,
      charsPerSec: initialIsEn ? 17.5 : 6.4,
      confirmedGlobalChar: 0,
      visualGlobalChar: 0,
      lastEmittedVerse: 0,
      lastEmittedCharEnd: 0,
      lastEmittedLang: followLangRef.current === 'en' && hasParallelEng ? 'en' : 'ko',
    };
    trackedVerseRef.current = 0;
    setReadingSync(tracker.getSnapshot());
    setFollowReading(true);

    let cloudNetworkErrors = 0;
    let lastCloudNetworkErrTs = 0;
    let consecutiveEmptyEnSessions = 0;

    function applyFollowSpeechUpdate(newFinalText, interimText, alternatives = []) {
      if (!followActiveRef.current) return;
      const activeTracker = followTrackerRef.current;
      if (!activeTracker) return;

      const now = performance.now();
      const tp = followTeleprompterRef.current;
      tp.lastSttEventTs = now;
      tp.isSpeakingNow = true;
      tp.speechEndTs = 0;

      const trimmedFinal = String(newFinalText || '').trim();
      const trimmedInterim = String(interimText || '').trim();

      const res = activeTracker.processSpeechUpdate({
        newFinalText: trimmedFinal,
        interimText: trimmedInterim,
        alternatives,
      });

      // Voice-triggered seamless transition into the continuous NEXT chapter!
      if (
        !res.changed &&
        nextChapterTrackerRef.current &&
        nextChapterTargetRef.current &&
        nextChapterVersesRef.current.length > 0
      ) {
        const curSnap = activeTracker.getSnapshot();
        const totalVerses = currentVersesRef.current?.length || 0;
        const nearChapterEnd =
          totalVerses === 0 ||
          (curSnap.confirmedVerse > 0 && curSnap.confirmedVerse >= Math.max(1, totalVerses - 2));
        const contEl = document.getElementById('next-chapter-continuation');
        const vh = window.innerHeight || 780;
        const nextVisible = Boolean(contEl && contEl.getBoundingClientRect().top < vh * 0.96);

        if (nearChapterEnd || nextVisible) {
          const nextTracker = nextChapterTrackerRef.current;
          nextTracker.setPreferredLang(followLangRef.current);
          const nextRes = nextTracker.matchSequentialStart(
            { newFinalText: trimmedFinal, interimText: trimmedInterim, alternatives },
            nearChapterEnd
          );
          if (nextRes.changed && nextRes.confirmedVerse > 0) {
            const nextTarget = nextChapterTargetRef.current;
            const nextVerses = nextChapterVersesRef.current;
            const nextKey = makeChapterKey(nextTarget.bookId, nextTarget.chapter);
            const matchedEl =
              document.getElementById(`next-chapter-verse-${nextRes.confirmedVerse}`) ||
              document.getElementById('next-chapter-verse-1');
            const targetViewportTop = matchedEl
              ? matchedEl.getBoundingClientRect().top
              : Math.round(vh * 0.36);

            // Pixel-lock the newly promoted verse to its exact current viewport position (zero jump!)
            setVoiceSeamlessRestore({
              targetKey: nextKey,
              verseNum: nextRes.confirmedVerse,
              targetViewportTop,
            });

            // Adopt nextTracker directly so zero matched words are discarded!
            followTrackerRef.current = nextTracker;
            followTrackerChapterRef.current = `${nextTarget.bookId}:${nextTarget.chapter}:${nextVerses.length}`;
            currentVersesRef.current = nextVerses;
            englishVersesListRef.current = nextEnglishVersesListRef.current;
            nextChapterTrackerRef.current = null;

            const nextGlobalChar = nextTracker.getGlobalCharOffset(
              nextRes.confirmedVerse,
              nextRes.confirmedCharEnd
            );
            const snap = nextTracker.snapshotAtGlobalChar(nextGlobalChar);
            tp.confirmedGlobalChar = nextGlobalChar;
            tp.visualGlobalChar = nextGlobalChar;
            tp.lastEmittedVerse = snap.confirmedVerse;
            tp.lastEmittedCharEnd = snap.confirmedCharEnd;
            tp.lastEmittedLang = snap.readingLang || nextRes.readingLang || 'ko';
            tp.lastDocY = null;
            tp.verse = snap.confirmedVerse;
            tp.progress = snap.progressInVerse;
            tp.lastSpeechTs = now;
            trackedVerseRef.current = snap.confirmedVerse;

            setReadingSync({
              anchorVerse: snap.anchorVerse,
              confirmedVerse: snap.confirmedVerse,
              confirmedCharEnd: snap.confirmedCharEnd,
              confidence: snap.confidence,
              readingLang: snap.readingLang || nextRes.readingLang || 'ko',
            });

            setBookId(nextTarget.bookId);
            setChapter(nextTarget.chapter);
            setFocusVerse(snap.confirmedVerse);
            setResumeBanner('');
            const profId = activeProfileIdRef.current;
            saveLastPosition(
              {
                bookId: nextTarget.bookId,
                chapter: nextTarget.chapter,
                verse: snap.confirmedVerse,
                scrollY: 0,
              },
              profId
            );
            setHistory((prev) => {
              const filtered = prev.filter(
                (h) => !(h.bookId === nextTarget.bookId && h.chapter === nextTarget.chapter)
              );
              const updated = [
                {
                  bookId: nextTarget.bookId,
                  chapter: nextTarget.chapter,
                  verse: snap.confirmedVerse,
                  visitedAt: Date.now(),
                },
                ...filtered,
              ].slice(0, 12);
              saveHistory(updated, profId);
              return updated;
            });
            return;
          }
        }
      }

      if (res.changed && res.confirmedVerse > 0) {
        const resLang = res.readingLang || 'ko';
        const isResEnglish = Boolean(res.isEnglishText || resLang === 'en');

        // If the user started reading English aloud while parallel English is active (even without tapping EN),
        // persist 'en' and upgrade STT to native en-US (or offline Whisper English)!
        if (resLang === 'en' && followLangRef.current !== 'en') {
          followLangRef.current = 'en';
          activeTracker.setPreferredLang('en');
          setFollowLangPref('en');
          try {
            window.localStorage.setItem('bible_follow_lang_pref_v1', 'en');
          } catch {
            // Ignore storage errors
          }
          if (followOfflineModeRef.current && followOfflineSttRef.current) {
            followOfflineSttRef.current.setLanguage('english');
          } else if (
            !followOfflineModeRef.current &&
            consecutiveEmptyEnSessions < 2 &&
            followRecRef.current?.lang !== 'en-US'
          ) {
            launchFollowSession();
          }
        }

        const nextGlobalChar = activeTracker.getGlobalCharOffset(
          res.confirmedVerse,
          res.confirmedCharEnd
        );

        // Auto-calibrate live speaking pace (chars/sec) scaled accurately for English vs Korean
        if (!res.relocated && tp.lastSpeechTs > 0 && nextGlobalChar > tp.confirmedGlobalChar) {
          const dt = (now - tp.lastSpeechTs) / 1000;
          if (dt >= 0.08 && dt <= 3.8) {
            const instCps = isResEnglish
              ? Math.max(8.0, Math.min(42.0, (nextGlobalChar - tp.confirmedGlobalChar) / dt))
              : Math.max(3.8, Math.min(18.0, (nextGlobalChar - tp.confirmedGlobalChar) / dt));
            const fallbackCps = isResEnglish ? 17.5 : 6.4;
            tp.charsPerSec = (tp.charsPerSec || fallbackCps) * 0.65 + instCps * 0.35;
          }
        } else if (res.relocated) {
          // Ensure charsPerSec is in a healthy initial range when switching languages
          if (isResEnglish && (tp.charsPerSec || 0) < 11) tp.charsPerSec = 17.5;
          if (!isResEnglish && (tp.charsPerSec || 0) > 16) tp.charsPerSec = 6.4;
        }

        tp.confirmedGlobalChar = nextGlobalChar;

        if (res.relocated) {
          // Snap strictly to the confirmed word (never ahead into unread characters!)
          tp.visualGlobalChar = nextGlobalChar;
          const snap = activeTracker.snapshotAtGlobalChar(nextGlobalChar);
          const snapLang = snap.readingLang || resLang;
          tp.lastEmittedVerse = snap.confirmedVerse;
          tp.lastEmittedCharEnd = snap.confirmedCharEnd;
          tp.lastEmittedLang = snapLang;
          tp.lastDocY = null;
          tp.verse = snap.confirmedVerse;
          tp.progress = snap.progressInVerse;
          tp.lastSpeechTs = now;
          trackedVerseRef.current = snap.confirmedVerse;
          setReadingSync({
            anchorVerse: snap.anchorVerse,
            confirmedVerse: snap.confirmedVerse,
            confirmedCharEnd: snap.confirmedCharEnd,
            confidence: snap.confidence,
            readingLang: snapLang,
          });
          const r = getReadingTargetRect(snap.confirmedVerse, snapLang);
          if (r) {
            const vh = window.innerHeight || 780;
            if (r.top < 110 || r.bottom > vh - 56) {
              tp.smoothVelPxSec = 0;
              scrollToReadingVerseOnce(snap.confirmedVerse, snapLang);
            }
          }
          return;
        }

        // Measure vertical progression on the exact active text box (`.verse-english-line` for English!)
        const rect = getReadingTargetRect(res.confirmedVerse, resLang);
        if (rect) {
          const intra = Math.max(0, Math.min(1, res.progressInVerse)) * Math.max(0, rect.height - 24);
          const docY = window.scrollY + rect.top + intra;
          if (tp.lastDocY !== null && tp.lastSpeechTs > 0) {
            const dt = (now - tp.lastSpeechTs) / 1000;
            const dy = docY - tp.lastDocY;
            if (dt >= 0.1 && dt <= 4.5 && dy >= 0) {
              const instVel = Math.max(8, Math.min(220, dy / dt));
              tp.liveVelPxSec = tp.liveVelPxSec * 0.58 + instVel * 0.42;
            }
          }
          tp.lastDocY = docY;
        }
        tp.lastSpeechTs = now;
      }
    }

    function startOfflineFollowEngine(readyToastMsg) {
      if (!followActiveRef.current || followOfflineModeRef.current) return;
      followOfflineModeRef.current = true;
      followRecRunningRef.current = true;

      if (followRestartTimerRef.current) {
        clearTimeout(followRestartTimerRef.current);
        followRestartTimerRef.current = null;
      }
      if (followRecRef.current) {
        try {
          followRecRef.current.onstart = null;
          followRecRef.current.onend = null;
          followRecRef.current.onerror = null;
          followRecRef.current.onresult = null;
          followRecRef.current.stop();
        } catch {
          // Ignore stop errors
        }
        followRecRef.current = null;
      }

      const offlineStt = new OfflineFollowSttSession({
        language: followLangRef.current === 'en' ? 'english' : 'korean',
        onVoiceActivity: (speaking) => {
          if (!followActiveRef.current) return;
          const tp = followTeleprompterRef.current;
          if (speaking) {
            tp.isSpeakingNow = true;
            tp.speechEndTs = 0;
            tp.lastSttEventTs = performance.now();
          } else {
            tp.isSpeakingNow = false;
            tp.speechEndTs = performance.now();
          }
        },
        onTranscript: (deltaText) => {
          applyFollowSpeechUpdate(deltaText, '');
        },
        onStatus: (status) => {
          if (!followActiveRef.current) return;
          if (status === 'ready') {
            showToast(
              readyToastMsg || '오프라인 온디바이스 따라읽기 시작! (네트워크 없이 볼드·스크롤 동작)'
            );
          } else if (typeof status === 'string' && status.length > 0) {
            showToast(status);
          }
        },
        onError: () => {
          // Transient single-chunk Whisper hiccup: keep session alive for next speech window
        },
      });

      followOfflineSttRef.current = offlineStt;
      offlineStt.start().catch((err) => {
        if (!followActiveRef.current) return;
        stopFollowReading();
        const msg =
          err?.code === 'OFFLINE_MODEL_NOT_CACHED'
            ? err.message
            : err?.name === 'NotAllowedError'
              ? '마이크 권한이 거부되어 오프라인 따라읽기를 시작할 수 없습니다.'
              : err?.message || '오프라인 온디바이스 따라읽기를 시작하지 못했습니다.';
        showToast(msg);
      });
    }

    function launchFollowSession(delayAfterAbort = true) {
      if (!followActiveRef.current || followOfflineModeRef.current) return;
      if (!SpeechRec || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
        startOfflineFollowEngine(
          '오프라인 감지 · 온디바이스 AI 따라읽기로 자동 전환했습니다.'
        );
        return;
      }
      if (followRestartTimerRef.current) {
        clearTimeout(followRestartTimerRef.current);
        followRestartTimerRef.current = null;
      }
      // On Android / Samsung Internet, calling newRec.start() synchronously 0ms after oldRec.stop()
      // fails because Android's single-instance SpeechRecognizer hasn't released the mic yet!
      // Abort cleanly and wait 240ms before starting the new session.
      if (followRecRef.current) {
        const oldRec = followRecRef.current;
        followRecRef.current = null;
        followRecRunningRef.current = false;
        try {
          oldRec.onstart = null;
          oldRec.onend = null;
          oldRec.onerror = null;
          oldRec.onresult = null;
          oldRec.onspeechstart = null;
          oldRec.onspeechend = null;
          if (typeof oldRec.abort === 'function') {
            oldRec.abort();
          } else {
            oldRec.stop();
          }
        } catch {
          // Ignore already stopped
        }
        if (delayAfterAbort) {
          followRestartTimerRef.current = setTimeout(() => {
            if (followActiveRef.current && !followOfflineModeRef.current) {
              launchFollowSession(false);
            }
          }, 240);
          return;
        }
      }
      try {
        const rec = new SpeechRec();
        const targetLang = followLangRef.current === 'en' ? 'en-US' : 'ko-KR';
        rec.lang = targetLang;
        rec.continuous = true;
        rec.interimResults = true;
        rec.maxAlternatives = 1;

        let lastConsumedFinalIdx = -1;
        let minResultIdx = 0;
        let sessionEpoch = followChapterEpochRef.current;
        let hadSpeechThisSession = false;
        let gotResultThisSession = false;

        rec.onstart = () => {
          if (!followActiveRef.current) return;
          followRecRunningRef.current = true;
        };

        // Instant (~40ms) voice onset & (~150ms) pause gating from the SAME SpeechRecognition mic!
        rec.onspeechstart = () => {
          if (!followActiveRef.current) return;
          hadSpeechThisSession = true;
          const now = performance.now();
          const tp = followTeleprompterRef.current;
          tp.isSpeakingNow = true;
          tp.speechEndTs = 0;
          tp.lastSttEventTs = now;
        };

        rec.onspeechend = () => {
          if (!followActiveRef.current) return;
          const tp = followTeleprompterRef.current;
          tp.isSpeakingNow = false;
          tp.speechEndTs = performance.now();
        };

        rec.onresult = (ev) => {
          if (!followActiveRef.current) return;
          cloudNetworkErrors = 0;

          // When the user moves to the next chapter while this STT session stays live,
          // skip all already-finalized results from the previous chapter without dropping the mic!
          if (sessionEpoch !== followChapterEpochRef.current) {
            sessionEpoch = followChapterEpochRef.current;
            let cut = 0;
            for (let k = 0; k < ev.results.length; k += 1) {
              if (ev.results[k].isFinal) cut = k + 1;
            }
            minResultIdx = cut;
            lastConsumedFinalIdx = cut - 1;
          }

          let newFinalText = '';
          let interimText = '';
          const startIdx = Math.max(minResultIdx, ev.resultIndex);
          for (let i = startIdx; i < ev.results.length; i += 1) {
            const resItem = ev.results[i];
            const txt = resItem?.[0]?.transcript || '';
            if (resItem?.isFinal) {
              if (i > lastConsumedFinalIdx) {
                lastConsumedFinalIdx = i;
                newFinalText += ` ${txt}`;
              }
            } else {
              interimText += ` ${txt}`;
            }
          }

          if (newFinalText.trim() || interimText.trim()) {
            gotResultThisSession = true;
            if (targetLang === 'en-US') {
              consecutiveEmptyEnSessions = 0;
            }
          }

          applyFollowSpeechUpdate(newFinalText, interimText);
        };

        rec.onerror = (ev) => {
          if (!followActiveRef.current) return;
          followRecRunningRef.current = false;
          const errCode = ev?.error || '';
          if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
            stopFollowReading();
            showToast('마이크 권한이 거부되어 따라읽기를 시작할 수 없습니다.');
            return;
          }
          if (errCode === 'language-not-supported') {
            if (targetLang === 'en-US') {
              consecutiveEmptyEnSessions = 99;
              startOfflineFollowEngine(
                '기기의 영문(en-US) 음성 인식이 꺼져 있어 온디바이스 AI 영문 따라읽기로 전환했습니다.'
              );
            }
            return;
          }
          if (errCode === 'network') {
            const now = Date.now();
            if (now - lastCloudNetworkErrTs > 10000) {
              cloudNetworkErrors = 0;
            }
            lastCloudNetworkErrTs = now;
            cloudNetworkErrors += 1;
            const offlineNow = typeof navigator !== 'undefined' && navigator.onLine === false;
            if (offlineNow || cloudNetworkErrors >= 2) {
              startOfflineFollowEngine(
                '네트워크가 끊겨 오프라인 온디바이스 따라읽기로 자동 전환했습니다.'
              );
              return;
            }
          }
          // Guarantee recovery from transient Android errors (aborted / audio-capture / no-speech)
          // even if Samsung Internet skips firing onend after onerror!
          if (!followOfflineModeRef.current) {
            if (followRestartTimerRef.current) clearTimeout(followRestartTimerRef.current);
            followRestartTimerRef.current = setTimeout(() => {
              if (
                followActiveRef.current &&
                !followOfflineModeRef.current &&
                !followRecRunningRef.current
              ) {
                launchFollowSession(false);
              }
            }, 280);
          }
        };

        rec.onend = () => {
          if (!followActiveRef.current || followOfflineModeRef.current) return;
          followRecRunningRef.current = false;
          followTeleprompterRef.current.isSpeakingNow = false;

          // If Samsung/Android en-US SpeechRecognizer hears speech but returns 0 transcripts twice,
          // automatically switch to On-Device Whisper English so English reading ALWAYS works!
          if (targetLang === 'en-US' && hadSpeechThisSession && !gotResultThisSession) {
            consecutiveEmptyEnSessions += 1;
            if (consecutiveEmptyEnSessions >= 2) {
              startOfflineFollowEngine(
                '기기 영문(en-US) 음성 인식이 응답하지 않아 온디바이스 AI 영문 인식으로 자동 전환했습니다.'
              );
              return;
            }
          }

          // Preserve exact last confirmed reading position across safe 160ms Android STT restarts
          followTrackerRef.current?.onRecognitionRestart();
          if (followRestartTimerRef.current) clearTimeout(followRestartTimerRef.current);
          followRestartTimerRef.current = setTimeout(() => {
            if (
              followActiveRef.current &&
              !followOfflineModeRef.current &&
              !followRecRunningRef.current
            ) {
              launchFollowSession(false);
            }
          }, 160);
        };

        followRecRef.current = rec;
        rec.start();
        followRecRunningRef.current = true;
      } catch {
        followRecRunningRef.current = false;
        if (followActiveRef.current && !followOfflineModeRef.current) {
          followRestartTimerRef.current = setTimeout(() => {
            if (
              followActiveRef.current &&
              !followOfflineModeRef.current &&
              !followRecRunningRef.current
            ) {
              launchFollowSession(false);
            }
          }, 260);
        }
      }
    }

    followLauncherRef.current = launchFollowSession;
    if (startOfflineDirectly) {
      startOfflineFollowEngine(
        !SpeechRec
          ? '온디바이스 AI 따라읽기 시작! (오프라인 지원)'
          : '오프라인 온디바이스 따라읽기 시작! (네트워크 없이 볼드·스크롤 동작)'
      );
    } else {
      launchFollowSession();
      showToast(
        followLangRef.current === 'en'
          ? '영문 실시간 따라읽기 시작! (영어로 읽으면 바로 위치 추적·자동 스크롤됩니다)'
          : '실시간 따라읽기 시작! (읽는 절을 바로 탭하면 0.04초 만에 글자 단위로 따라갑니다)'
      );
    }
  }, [bookId, chapter, recState, cancelCameraScroll, stopFollowReading, scrollToReadingVerseOnce, showToast]);

  // 1-tap instant reading anchor reposition while recording or follow-reading
  const handleSelectReadingVerse = useCallback(
    (vNum) => {
      if (!vNum) return;
      recCursorRef.current = {
        chapterKey: `${bookId}:${chapter}`,
        anchorVerse: vNum,
        verse: vNum,
        charFloat: 0,
        pauseRemainSec: 0,
        hasSpoken: false,
      };
      if (followTrackerRef.current) {
        followTrackerRef.current.setPreferredLang(followLangRef.current);
      }
      const targetLang =
        followLangRef.current === 'en' && englishVersesListRef.current.length > 0 ? 'en' : 'ko';
      const isEnText = Boolean(
        followTrackerRef.current?.isActiveEnglishText?.() || followLangRef.current === 'en'
      );
      const startGlobal = followTrackerRef.current
        ? followTrackerRef.current.getGlobalCharOffset(vNum, 0)
        : 0;
      followTeleprompterRef.current = {
        verse: vNum,
        progress: 0,
        lastDocY: null,
        lastSpeechTs: 0,
        lastSttEventTs: 0,
        isSpeakingNow: false,
        speechEndTs: 0,
        liveVelPxSec:
          followTeleprompterRef.current.liveVelPxSec ||
          (englishVersesListRef.current.length > 0 ? 34 : 22),
        smoothVelPxSec: 0,
        charsPerSec: followTeleprompterRef.current.charsPerSec || (isEnText ? 17.5 : 6.4),
        confirmedGlobalChar: startGlobal,
        visualGlobalChar: startGlobal,
        lastEmittedVerse: 0,
        lastEmittedCharEnd: 0,
        lastEmittedLang: targetLang,
      };
      trackedVerseRef.current = vNum;
      if (followTrackerRef.current) {
        followChapterEpochRef.current += 1;
        followOfflineSttRef.current?.resetContext();
        const snap = followTrackerRef.current.setAnchorVerse(vNum);
        setReadingSync(snap);
        if (
          followActiveRef.current &&
          !followOfflineModeRef.current &&
          !followRecRunningRef.current &&
          followLauncherRef.current
        ) {
          followLauncherRef.current();
        }
      } else {
        setReadingSync({
          anchorVerse: vNum,
          confirmedVerse: 0,
          confirmedCharEnd: 0,
          confidence: 0,
          readingLang: targetLang,
        });
      }
      scrollToReadingVerseOnce(vNum, targetLang);
      showToast(`${vNum}절부터 이어서 추적합니다.`);
    },
    [bookId, chapter, scrollToReadingVerseOnce, showToast]
  );

  const handleStartRecording = useCallback(async () => {
    if (recState !== 'idle') {
      showToast('이미 녹음이 진행 중입니다. 상단 바에서 일시정지하거나 정지·저장하세요.');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      showToast('현재 브라우저에서는 오디오 녹음(MediaRecorder)을 지원하지 않습니다.');
      return;
    }

    // Ensure Follow-Reading STT releases the microphone cleanly before MediaRecorder starts
    if (followActiveRef.current) {
      stopFollowReading();
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const { mimeType, ext } = pickSupportedAudioMime();
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);

      mediaStreamRef.current = stream;
      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];
      recCancelledRef.current = false;
      recElapsedRef.current = 0;
      recMetaRef.current = {
        ext,
        mimeType: recorder.mimeType || mimeType || 'audio/webm',
        bookId,
        chapter,
      };

      setRecChapterInfo({ bookId, chapter });
      setRecElapsedSec(0);
      setRecState('recording');

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const wasCancelled = recCancelledRef.current;
        const meta = recMetaRef.current;
        const duration = recElapsedRef.current;
        const chunks = audioChunksRef.current;
        cleanupRecordingHardware();
        setRecState('idle');

        if (wasCancelled || chunks.length === 0) {
          if (wasCancelled) showToast('녹음을 취소했습니다.');
          return;
        }
        const blob = new Blob(chunks, { type: meta.mimeType });
        setRecordingDraft({
          blob,
          ext: meta.ext,
          mimeType: meta.mimeType,
          durationSec: Math.max(1, duration),
          bookId: meta.bookId,
          chapter: meta.chapter,
          createdAt: Date.now(),
        });
      };

      // Live elapsed timer
      recTimerRef.current = setInterval(() => {
        if (mediaRecorderRef.current?.state === 'recording') {
          recElapsedRef.current += 1;
          setRecElapsedSec(recElapsedRef.current);
        }
      }, 1000);

      // Live 300Hz~3400Hz human speech-band meter via Web Audio FFT (ignores AC hum & paper rustle!)
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          if (ctx.state === 'suspended') {
            ctx.resume().catch(() => {});
          }
          audioCtxRef.current = ctx;
          const src = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 512;
          analyser.smoothingTimeConstant = 0.15;
          src.connect(analyser);
          const freqArr = new Uint8Array(analyser.frequencyBinCount);
          const timeArr = new Uint8Array(analyser.fftSize);
          const binHz = (ctx.sampleRate || 48000) / analyser.fftSize;
          const lowBin = Math.max(1, Math.floor(280 / binHz));
          const highBin = Math.min(freqArr.length - 1, Math.ceil(3400 / binHz));
          let lastUiMeterTs = 0;
          let lastUiMeterLv = -1;
          const tick = (nowTs) => {
            if (!audioCtxRef.current) return;
            analyser.getByteFrequencyData(freqArr);
            analyser.getByteTimeDomainData(timeArr);
            let sum = 0;
            let count = 0;
            for (let i = lowBin; i <= highBin; i += 1) {
              sum += freqArr[i] / 255;
              count += 1;
            }
            const voiceEnergy = count > 0 ? sum / count : 0;
            let sq = 0;
            for (let i = 0; i < timeArr.length; i += 1) {
              const d = (timeArr[i] - 128) / 128;
              sq += d * d;
            }
            const rms = Math.sqrt(sq / timeArr.length);
            const combinedEnergy = Math.max(voiceEnergy * 2.8, rms * 2.2);
            const lv =
              mediaRecorderRef.current?.state === 'recording'
                ? Math.min(1, combinedEnergy)
                : 0;
            recLevelRef.current = lv;
            // Throttle React state updates (~12Hz) so full <App /> doesn't re-render at 60fps during recording
            const ts = nowTs || performance.now();
            const elapsed = ts - lastUiMeterTs;
            if (
              elapsed >= 80 ||
              (elapsed >= 45 && Math.abs(lv - lastUiMeterLv) >= 0.06) ||
              (lv === 0 && lastUiMeterLv > 0)
            ) {
              lastUiMeterTs = ts;
              lastUiMeterLv = lv;
              setRecLevel(lv);
            }
            meterRafRef.current = requestAnimationFrame(tick);
          };
          meterRafRef.current = requestAnimationFrame(tick);
        }
      } catch {
        // Ignore AudioContext restriction; recording itself continues cleanly
      }

      recorder.start(500);
      showToast(`${formatChapterLabel(bookId, chapter)} 녹음 시작! 절을 탭하면 읽는 위치를 즉시 맞출 수 있습니다.`);
    } catch (err) {
      cleanupRecordingHardware();
      setRecState('idle');
      if (err?.name === 'NotAllowedError') {
        showToast('마이크 권한이 거부되었습니다. 브라우저 설정에서 마이크 권한을 허용해 주세요.');
      } else {
        showToast(`녹음을 시작할 수 없습니다: ${err?.message || '마이크 장치 오류'}`);
      }
    }
  }, [recState, bookId, chapter, cleanupRecordingHardware, stopFollowReading, showToast]);

  const handleTogglePauseRecording = useCallback(() => {
    const rec = mediaRecorderRef.current;
    if (!rec) return;
    if (rec.state === 'recording') {
      rec.pause();
      setRecState('paused');
    } else if (rec.state === 'paused') {
      rec.resume();
      setRecState('recording');
    }
  }, []);

  const handleStopRecording = useCallback(() => {
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== 'inactive') {
      recCancelledRef.current = false;
      rec.stop();
    }
  }, []);

  const handleCancelRecording = useCallback(() => {
    const rec = mediaRecorderRef.current;
    recCancelledRef.current = true;
    if (rec && rec.state !== 'inactive') {
      rec.stop();
    } else {
      cleanupRecordingHardware();
      setRecState('idle');
    }
  }, [cleanupRecordingHardware]);

  // Keep live scroll tuning parameters in a ref so changing speed/mode NEVER restarts or stalls scrolling
  const autoScrollCfgRef = useRef({
    speed: 1.0,
    voiceSync: true,
    fontSize: 18,
    lineHeight: 1.9,
  });
  useEffect(() => {
    autoScrollCfgRef.current = {
      speed: Math.min(3.0, Math.max(0.5, Number(settings.recordAutoScrollSpeed) || 1.0)),
      voiceSync: settings.recordAutoScrollVoiceSync !== false,
      fontSize: Number(settings.fontSize) || 18,
      lineHeight: Number(settings.lineHeight) || 1.9,
    };
  }, [
    settings.recordAutoScrollSpeed,
    settings.recordAutoScrollVoiceSync,
    settings.fontSize,
    settings.lineHeight,
  ]);

  // Continuous Speed-Synced Teleprompter + Syllable-Onset Pace Tracker while recording!
  // - Measures real-time syllable-onset rate + voice-activity duty cycle from 300~3400Hz voice energy:
  //   steady speech never undercounts/brakes, faster speech accelerates briskly, silence coasts to 0.
  // - Dynamic velocity limits scale with speed (0.5x~3.0x) and verse pixel height (large font / parallel text).
  // - Scrolls continuously at 60fps with sub-pixel carryPx accumulation and auto-resyncs after manual scrolling.
  useEffect(() => {
    if (recState === 'idle' || activeTab !== 'read') {
      return undefined;
    }

    let rafId = 0;
    let lastTs = 0;
    let userPauseUntil = 0;
    let voiceFlag = false;
    let touchStartScrollY = window.scrollY;
    let pendingManualResync = false;

    const paceState = createPaceTrackerState();

    // Continuous smooth teleprompter velocity & sub-pixel accumulator
    let smoothScrollVel = 0;
    let carryPx = 0;

    // Initialize cursor at first visible verse on recording start or chapter change
    const versesInit = currentVersesRef.current || [];
    const curChapKey = `${bookId}:${chapter}`;
    if (
      recCursorRef.current.chapterKey !== curChapKey ||
      recCursorRef.current.verse < 1 ||
      recCursorRef.current.verse > Math.max(1, versesInit.length) ||
      trackedVerseRef.current === 0
    ) {
      let startV = 1;
      for (let v = 1; v <= versesInit.length; v += 1) {
        const el = document.getElementById(`verse-${v}`);
        if (el && el.getBoundingClientRect().bottom > 150) {
          startV = v;
          break;
        }
      }
      recCursorRef.current = {
        chapterKey: curChapKey,
        anchorVerse: startV,
        verse: startV,
        charFloat: 0,
        pauseRemainSec: 0,
        hasSpoken: false,
      };
      trackedVerseRef.current = startV;
      setReadingSync({
        anchorVerse: startV,
        confirmedVerse: 0,
        confirmedCharEnd: 0,
        confidence: 0,
      });
    }

    const isControlTouch = (ev) => Boolean(ev?.target?.closest?.('.recording-sticky-bar'));

    const onWheel = () => {
      cancelCameraScroll();
      smoothScrollVel = 0;
      carryPx = 0;
      pendingManualResync = true;
      userPauseUntil = performance.now() + 850;
    };
    const onTouchStart = (ev) => {
      if (isControlTouch(ev)) return;
      cancelCameraScroll();
      smoothScrollVel = 0;
      carryPx = 0;
      touchStartScrollY = window.scrollY;
      userTouchingScrollRef.current = true;
      userPauseUntil = performance.now() + 850;
    };
    const onTouchEnd = (ev) => {
      if (isControlTouch(ev)) return;
      userTouchingScrollRef.current = false;
      if (Math.abs(window.scrollY - touchStartScrollY) >= 28) {
        pendingManualResync = true;
      }
      userPauseUntil = performance.now() + 650;
    };

    window.addEventListener('wheel', onWheel, { passive: true });
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('touchcancel', onTouchEnd, { passive: true });

    let lastEmittedVerse = 0;
    let lastEmittedCharEnd = 0;

    const findVisibleVerseNearBand = (versesList, safeTopY, focalY) => {
      let firstVisible = 0;
      let bestFocal = 0;
      let bestDist = Infinity;
      for (let v = 1; v <= versesList.length; v += 1) {
        const vEl = document.getElementById(`verse-${v}`);
        if (!vEl) continue;
        const r = vEl.getBoundingClientRect();
        if (r.bottom <= safeTopY + 18) continue;
        if (!firstVisible) firstVisible = v;
        if (r.top <= focalY && r.bottom >= focalY) {
          return v;
        }
        const dist = Math.abs(r.top - focalY);
        if (dist < bestDist) {
          bestDist = dist;
          bestFocal = v;
        }
        if (r.top > focalY + 260) break;
      }
      return bestFocal || firstVisible || 1;
    };

    const step = (now) => {
      if (!lastTs) lastTs = now;
      // Allow up to 150ms dt so brief mobile frame hiccups never drop real speaking time
      const dtSec = Math.min(0.15, Math.max(0.004, (now - lastTs) / 1000));
      lastTs = now;

      const versesList = currentVersesRef.current || [];
      if (recState === 'recording' && versesList.length > 0) {
        const cfg = autoScrollCfgRef.current;
        const lv = recLevelRef.current;

        const { speakingNow, coastFactor, adaptivePaceRatio } = stepVoicePaceTracker(
          paceState,
          lv,
          now,
          dtSec,
          cfg.voiceSync
        );

        if (speakingNow !== voiceFlag) {
          voiceFlag = speakingNow;
          setTrackerStatus(speakingNow ? 'speaking' : 'idle');
        }

        // Advance syllable reading cursor proportional to actual Korean character count & live pace
        const cur = recCursorRef.current;
        const liveCharsPerSec = BASE_CHARS_PER_SEC * cfg.speed * adaptivePaceRatio;
        if (speakingNow) {
          cur.hasSpoken = true;
          if (cur.pauseRemainSec > 0) {
            cur.pauseRemainSec = Math.max(0, cur.pauseRemainSec - dtSec);
          } else {
            const vText = versesList[cur.verse - 1] || '';
            cur.charFloat += liveCharsPerSec * dtSec;
            if (cur.charFloat >= Math.max(5, vText.length)) {
              if (cur.verse < versesList.length) {
                cur.verse += 1;
                cur.charFloat = 0;
                cur.pauseRemainSec =
                  INTER_VERSE_PAUSE_SEC / Math.max(0.7, cfg.speed * adaptivePaceRatio);
              } else {
                cur.charFloat = vText.length;
              }
            }
          }
        }

        // Continuous 60fps Speed-Synced Teleprompter Scroll
        if (
          settings.recordAutoScroll &&
          !userTouchingScrollRef.current &&
          now >= userPauseUntil &&
          cameraTargetYRef.current === null
        ) {
          const vh = window.innerHeight || 780;
          const stickyEl =
            document.querySelector('.recording-sticky-bar') ||
            document.querySelector('.top-bar');
          const safeTopY = (stickyEl ? stickyEl.getBoundingClientRect().bottom : 112) + 14;
          const focalY = Math.max(safeTopY + 44, Math.round(vh * 0.34));

          let el = document.getElementById(`verse-${cur.verse}`);
          const curRect = el ? el.getBoundingClientRect() : null;
          const scrolledOffTop = Boolean(curRect && curRect.bottom < safeTopY + 6);
          const manualMovedAway =
            pendingManualResync &&
            Boolean(curRect && (curRect.top < safeTopY - 6 || curRect.top > vh - 32));

          // If the user manually scrolled away (or cur.verse ended up above the sticky bar),
          // immediately re-sync cur.verse to the visible reading band instead of deadlocking at 0 px/s!
          if (scrolledOffTop || manualMovedAway) {
            const syncedV = findVisibleVerseNearBand(versesList, safeTopY, focalY);
            if (syncedV !== cur.verse) {
              cur.verse = syncedV;
              cur.charFloat = 0;
              cur.pauseRemainSec = 0;
              smoothScrollVel = 0;
              carryPx = 0;
              el = document.getElementById(`verse-${cur.verse}`);
            }
          }
          pendingManualResync = false;

          if (el) {
            const rect = el.getBoundingClientRect();
            const vLen = Math.max(6, (versesList[cur.verse - 1] || '').length);
            const maxScroll = Math.max(0, document.documentElement.scrollHeight - vh);
            const scrollRes = computeRecordingScrollStep({
              rectTop: rect.top,
              rectHeight: rect.height,
              vh,
              safeTopY,
              vLen,
              charFloat: cur.charFloat,
              liveCharsPerSec,
              speed: cfg.speed,
              coastFactor,
              smoothScrollVel,
              carryPx,
              dtSec,
              canScrollMore: window.scrollY < maxScroll - 0.5,
            });
            smoothScrollVel = scrollRes.smoothScrollVel;
            carryPx = scrollRes.carryPx;
            if (scrollRes.stepPx >= 1) {
              window.scrollBy({ top: scrollRes.stepPx, left: 0, behavior: 'auto' });
            }
          }
        }

        // Emit completed-word updates immediately on the exact frame (~16ms) without artificial throttle
        if (cur.hasSpoken) {
          const curText = versesList[cur.verse - 1] || '';
          const completedEnd = snapCompletedWordEnd(curText, cur.charFloat);
          if (cur.verse !== lastEmittedVerse || completedEnd !== lastEmittedCharEnd) {
            lastEmittedVerse = cur.verse;
            lastEmittedCharEnd = completedEnd;
            trackedVerseRef.current = cur.verse;
            setReadingSync({
              anchorVerse: cur.anchorVerse || 1,
              confirmedVerse: cur.verse,
              confirmedCharEnd: completedEnd,
              confidence: 1,
            });
          }
        }
      }

      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);

    return () => {
      cancelAnimationFrame(rafId);
      cancelCameraScroll();
      userTouchingScrollRef.current = false;
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [recState, activeTab, settings.recordAutoScroll, bookId, chapter, cancelCameraScroll]);

  const handleSelectPreferredFolder = useCallback(async () => {
    if (typeof window.showDirectoryPicker !== 'function') return;
    try {
      const handle = await window.showDirectoryPicker({ mode: 'readwrite' });
      setPreferredDirHandle(handle);
      showToast(`저장 폴더를 "${handle.name}"으로 지정했습니다.`);
    } catch (err) {
      if (err?.name !== 'AbortError') {
        showToast('폴더 선택을 취소했거나 접근할 수 없습니다.');
      }
    }
  }, [showToast]);

  const handleSaveRecordingToArchive = useCallback(async (record) => {
    await saveRecording(record);
    setRecordings((prev) => [record, ...prev.filter((r) => r.id !== record.id)]);
  }, []);

  const handleDeleteRecording = useCallback(
    async (id) => {
      await deleteRecording(id);
      setRecordings((prev) => prev.filter((r) => r.id !== id));
      showToast('녹음 파일을 보관함에서 삭제했습니다.');
    },
    [showToast]
  );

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

  // Secondary imported translations that can be displayed inline as English/NIV parallel text
  const customParallelCandidates = useMemo(
    () => translations.filter((t) => t.id !== resolvedSourceId),
    [translations, resolvedSourceId]
  );

  // Resolve active inline English/parallel overlay ('none' | 'BSB' | 'WEB' | 'KJV' | 'local:<id>')
  const activeEnglishSpec = settings.englishOverlay || 'none';
  const localEnglishTranslation = useMemo(() => {
    if (!activeEnglishSpec.startsWith('local:')) return null;
    const targetId = activeEnglishSpec.slice(6);
    return translations.find((t) => t.id === targetId) || null;
  }, [activeEnglishSpec, translations]);

  const englishOverlayLabel = useMemo(() => {
    if (!activeEnglishSpec || activeEnglishSpec === 'none') return '';
    if (localEnglishTranslation) {
      const rawName = String(localEnglishTranslation.name || '').trim();
      if (/\bniv\b/i.test(rawName)) return 'NIV';
      if (/\besv\b/i.test(rawName)) return 'ESV';
      if (/\bnlt\b/i.test(rawName)) return 'NLT';
      if (/\bnasb\b/i.test(rawName)) return 'NASB';
      return rawName.length > 10 ? `${rawName.slice(0, 9)}…` : rawName || '영문';
    }
    return activeEnglishSpec;
  }, [activeEnglishSpec, localEnglishTranslation]);

  const englishOverlayKey =
    activeEnglishSpec && activeEnglishSpec !== 'none' && !activeEnglishSpec.startsWith('local:')
      ? `${activeEnglishSpec}:${bookId}:${chapter}`
      : '';

  useEffect(() => {
    if (!englishOverlayKey) return undefined;
    let cancelled = false;
    fetchEnglishChapterMap(activeEnglishSpec, bookId, chapter)
      .then((map) => {
        if (!cancelled) setEnglishOverlayData({ key: englishOverlayKey, map });
      })
      .catch(() => {
        if (!cancelled) setEnglishOverlayData({ key: englishOverlayKey, map: null });
      });
    return () => {
      cancelled = true;
    };
  }, [englishOverlayKey, activeEnglishSpec, bookId, chapter]);

  const englishVerseMap = useMemo(() => {
    if (!activeEnglishSpec || activeEnglishSpec === 'none') return null;
    if (localEnglishTranslation) {
      const list = localEnglishTranslation.books?.[bookId]?.chapters?.[chapter - 1];
      if (!Array.isArray(list) || list.length === 0) return null;
      const map = new Map();
      list.forEach((txt, idx) => {
        if (txt) map.set(idx + 1, txt);
      });
      return map;
    }
    return englishOverlayKey && englishOverlayData.key === englishOverlayKey
      ? englishOverlayData.map
      : null;
  }, [activeEnglishSpec, localEnglishTranslation, bookId, chapter, englishOverlayKey, englishOverlayData]);

  // 1-tap toggle for screenshot-style Korean+English parallel badge (prefers user's NIV if imported, else BSB)
  const handleToggleQuickEnglish = useCallback(() => {
    setSettings((prev) => {
      if (prev.englishOverlay && prev.englishOverlay !== 'none') {
        return { ...prev, englishOverlay: 'none' };
      }
      const preferredLocal =
        customParallelCandidates.find((t) => /\b(niv|esv|nlt|nasb|english|영문|영어)\b/i.test(t.name || '')) ||
        null;
      return {
        ...prev,
        englishOverlay: preferredLocal ? `local:${preferredLocal.id}` : 'BSB',
      };
    });
  }, [customParallelCandidates, setSettings]);

  // Next chapter continuous-scroll data (seamless reading without tapping Next Chapter!)
  const nextChapterTarget = useMemo(() => {
    const curMeta = BOOKS_META[bookId];
    if (!curMeta) return null;
    if (chapter < curMeta.chapters) return { bookId, chapter: chapter + 1 };
    if (bookId < BOOKS_META.length - 1) return { bookId: bookId + 1, chapter: 1 };
    return null;
  }, [bookId, chapter]);

  const nextChapterVerses = useMemo(() => {
    if (!nextChapterTarget) return [];
    const nextKey = makeChapterKey(nextChapterTarget.bookId, nextChapterTarget.chapter);
    if (resolvedSourceId === 'api') {
      return apiChapterCache[nextKey] || [];
    }
    return (
      activeLocalTranslation?.books?.[nextChapterTarget.bookId]?.chapters?.[
        nextChapterTarget.chapter - 1
      ] || []
    );
  }, [nextChapterTarget, resolvedSourceId, apiChapterCache, activeLocalTranslation]);

  const nextSecondaryVerses = useMemo(() => {
    if (!nextChapterTarget || !settings.parallelMode || !secondaryLocalTranslation) return null;
    return (
      secondaryLocalTranslation.books?.[nextChapterTarget.bookId]?.chapters?.[
        nextChapterTarget.chapter - 1
      ] || null
    );
  }, [nextChapterTarget, settings.parallelMode, secondaryLocalTranslation]);

  const [nextEnglishOverlayData, setNextEnglishOverlayData] = useState({ key: '', map: null });
  const nextEnglishOverlayKey =
    nextChapterTarget &&
    activeEnglishSpec &&
    activeEnglishSpec !== 'none' &&
    !activeEnglishSpec.startsWith('local:')
      ? `${activeEnglishSpec}:${nextChapterTarget.bookId}:${nextChapterTarget.chapter}`
      : '';

  useEffect(() => {
    if (!nextEnglishOverlayKey || !nextChapterTarget) return undefined;
    let cancelled = false;
    fetchEnglishChapterMap(activeEnglishSpec, nextChapterTarget.bookId, nextChapterTarget.chapter)
      .then((map) => {
        if (!cancelled) setNextEnglishOverlayData({ key: nextEnglishOverlayKey, map });
      })
      .catch(() => {
        if (!cancelled) setNextEnglishOverlayData({ key: nextEnglishOverlayKey, map: null });
      });
    return () => {
      cancelled = true;
    };
  }, [nextEnglishOverlayKey, activeEnglishSpec, nextChapterTarget]);

  const nextEnglishVerseMap = useMemo(() => {
    if (!nextChapterTarget || !activeEnglishSpec || activeEnglishSpec === 'none') return null;
    if (localEnglishTranslation) {
      const list =
        localEnglishTranslation.books?.[nextChapterTarget.bookId]?.chapters?.[
          nextChapterTarget.chapter - 1
        ];
      if (!Array.isArray(list) || list.length === 0) return null;
      const map = new Map();
      list.forEach((txt, idx) => {
        if (txt) map.set(idx + 1, txt);
      });
      return map;
    }
    return nextEnglishOverlayKey && nextEnglishOverlayData.key === nextEnglishOverlayKey
      ? nextEnglishOverlayData.map
      : null;
  }, [
    nextChapterTarget,
    activeEnglishSpec,
    localEnglishTranslation,
    nextEnglishOverlayKey,
    nextEnglishOverlayData,
  ]);

  const isPrimaryEnglishBible = useMemo(() => {
    const sample =
      resolvedSourceId === 'api'
        ? apiChapterCache[currentChapterKey] || []
        : activeLocalTranslation?.books?.[bookId]?.chapters?.[chapter - 1] || [];
    return isEnglishVerseList(sample);
  }, [resolvedSourceId, apiChapterCache, currentChapterKey, activeLocalTranslation, bookId, chapter]);

  const secondaryEnglishVerses = useMemo(() => {
    if (!settings.parallelMode || !secondaryLocalTranslation) return [];
    const list = secondaryLocalTranslation.books?.[bookId]?.chapters?.[chapter - 1] || [];
    return isEnglishVerseList(list) ? list : [];
  }, [settings.parallelMode, secondaryLocalTranslation, bookId, chapter]);

  const nextSecondaryEnglishVerses = useMemo(() => {
    if (!nextChapterTarget || !settings.parallelMode || !secondaryLocalTranslation) return [];
    const list =
      secondaryLocalTranslation.books?.[nextChapterTarget.bookId]?.chapters?.[
        nextChapterTarget.chapter - 1
      ] || [];
    return isEnglishVerseList(list) ? list : [];
  }, [nextChapterTarget, settings.parallelMode, secondaryLocalTranslation]);

  const hasParallelEnglish = Boolean(
    (activeEnglishSpec && activeEnglishSpec !== 'none') || secondaryEnglishVerses.length > 0
  );

  const effectiveFollowLang = isPrimaryEnglishBible
    ? 'en'
    : hasParallelEnglish
      ? followLangPref
      : 'ko';

  useEffect(() => {
    followLangRef.current = effectiveFollowLang;
    if (followTrackerRef.current) {
      followTrackerRef.current.setPreferredLang(effectiveFollowLang);
    }
    if (nextChapterTrackerRef.current) {
      nextChapterTrackerRef.current.setPreferredLang(effectiveFollowLang);
    }
  }, [effectiveFollowLang]);

  useEffect(() => {
    const arr = [];
    if (englishVerseMap && englishVerseMap.size > 0) {
      let maxV = currentVersesRef.current?.length || 0;
      englishVerseMap.forEach((_, k) => {
        if (k > maxV) maxV = k;
      });
      for (let v = 1; v <= maxV; v += 1) {
        arr.push(englishVerseMap.get(v) || '');
      }
    } else if (secondaryEnglishVerses.length > 0) {
      secondaryEnglishVerses.forEach((txt) => arr.push(txt || ''));
    }
    englishVersesListRef.current = arr;
    if (followTrackerRef.current) {
      followTrackerRef.current.setEnglishVerses(arr);
      followTrackerRef.current.setPreferredLang(followLangRef.current);
    }
  }, [englishVerseMap, secondaryEnglishVerses]);

  // Keep preloaded next-chapter lookahead tracker in sync so reading seamlessly into Chapter N+1
  // (and N+2, N+3...) automatically detects the spoken position without tapping Next Chapter!
  useEffect(() => {
    nextChapterTargetRef.current = nextChapterTarget;
    nextChapterVersesRef.current = Array.isArray(nextChapterVerses) ? nextChapterVerses : [];
    const nextEngArr = [];
    if (nextEnglishVerseMap && nextEnglishVerseMap.size > 0) {
      let maxV = nextChapterVersesRef.current.length;
      nextEnglishVerseMap.forEach((_, k) => {
        if (k > maxV) maxV = k;
      });
      for (let v = 1; v <= maxV; v += 1) {
        nextEngArr.push(nextEnglishVerseMap.get(v) || '');
      }
    } else if (nextSecondaryEnglishVerses.length > 0) {
      nextSecondaryEnglishVerses.forEach((txt) => nextEngArr.push(txt || ''));
    }
    nextEnglishVersesListRef.current = nextEngArr;

    if (followReading && nextChapterTarget && nextChapterVersesRef.current.length > 0) {
      const nextTr = new ChapterReadingTracker(nextChapterVersesRef.current, 1);
      if (nextEngArr.length > 0) {
        nextTr.setEnglishVerses(nextEngArr);
      }
      nextTr.setPreferredLang(followLangRef.current);
      nextChapterTrackerRef.current = nextTr;
    } else {
      nextChapterTrackerRef.current = null;
    }
  }, [
    followReading,
    nextChapterTarget,
    nextChapterVerses,
    nextEnglishVerseMap,
    nextSecondaryEnglishVerses,
  ]);

  const handleToggleFollowLang = useCallback(() => {
    if (!hasParallelEnglish) return;
    const nextLang = effectiveFollowLang === 'en' ? 'ko' : 'en';
    followLangRef.current = nextLang;
    setFollowLangPref(nextLang);
    try {
      window.localStorage.setItem('bible_follow_lang_pref_v1', nextLang);
    } catch {
      // Ignore storage errors
    }
    if (followTrackerRef.current) {
      followTrackerRef.current.setPreferredLang(nextLang);
    }
    if (nextChapterTrackerRef.current) {
      nextChapterTrackerRef.current.setPreferredLang(nextLang);
    }
    if (nextLang === 'en' && (followTeleprompterRef.current.charsPerSec || 0) < 11) {
      followTeleprompterRef.current.charsPerSec = 17.5;
    } else if (nextLang === 'ko' && (followTeleprompterRef.current.charsPerSec || 0) > 15) {
      followTeleprompterRef.current.charsPerSec = 6.4;
    }

    // If Follow-Reading is already active, seamlessly restart STT with safe 240ms mic handoff!
    if (followActiveRef.current) {
      if (followOfflineModeRef.current && followOfflineSttRef.current) {
        followOfflineSttRef.current.setLanguage(nextLang === 'en' ? 'english' : 'korean');
      } else if (followLauncherRef.current) {
        followLauncherRef.current(true);
      }
    }
    showToast(
      nextLang === 'en'
        ? '영문 따라읽기 모드 (en-US 인식 · 영문 줄 자동 스크롤)'
        : '한글 따라읽기 모드 (한글·영문 자동 추적)'
    );
  }, [hasParallelEnglish, effectiveFollowLang, showToast]);

  // Screen Wake Lock: prevent Android/Samsung Internet from dimming or sleeping while reading,
  // meditating, viewing praise sheet music, follow-reading, or recording aloud.
  const shouldKeepScreenAwake =
    followReading ||
    recState !== 'idle' ||
    meditationActive ||
    ((activeTab === 'read' || activeTab === 'praise' || activeTab === 'hymns') &&
      settings.keepScreenAwake !== false);

  useEffect(() => {
    if (!shouldKeepScreenAwake) return undefined;
    if (typeof navigator === 'undefined' || !('wakeLock' in navigator) || !navigator.wakeLock?.request) {
      return undefined;
    }

    let cancelled = false;
    let sentinel = null;
    let requesting = false;

    const requestLock = async () => {
      if (cancelled || requesting || sentinel || document.visibilityState !== 'visible') return;
      requesting = true;
      try {
        const lock = await navigator.wakeLock.request('screen');
        if (cancelled) {
          lock.release().catch(() => {});
          return;
        }
        sentinel = lock;
        lock.addEventListener('release', () => {
          if (sentinel === lock) sentinel = null;
        });
      } catch {
        // OS power-saver or background tab rejected wake lock; will retry on next visibility/gesture
      } finally {
        requesting = false;
      }
    };

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        requestLock();
      }
    };

    const handleUserGesture = () => {
      if (!sentinel) requestLock();
    };

    requestLock();
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);
    window.addEventListener('pointerdown', handleUserGesture, { passive: true });
    window.addEventListener('touchstart', handleUserGesture, { passive: true });

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      window.removeEventListener('pointerdown', handleUserGesture);
      window.removeEventListener('touchstart', handleUserGesture);
      if (sentinel) {
        const toRelease = sentinel;
        sentinel = null;
        toRelease.release().catch(() => {});
      }
    };
  }, [shouldKeepScreenAwake]);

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
  }, [
    resolvedSourceId,
    apiConfig,
    bookId,
    chapter,
    currentChapterKey,
    apiChapterCache,
    apiRetryNonce,
  ]);

  const currentVerses = useMemo(() => {
    if (resolvedSourceId === 'api') {
      return apiChapterCache[currentChapterKey] || [];
    }
    return activeLocalTranslation?.books?.[bookId]?.chapters?.[chapter - 1] || [];
  }, [
    resolvedSourceId,
    apiChapterCache,
    currentChapterKey,
    activeLocalTranslation,
    bookId,
    chapter,
  ]);

  const resetFollowTrackerForChapter = useCallback(
    (targetBookId, targetChapter, targetVerses, targetEnglishVerses = null) => {
      const list = Array.isArray(targetVerses) ? targetVerses : [];
      const nextKey = `${targetBookId}:${targetChapter}:${list.length}`;
      if (followTrackerChapterRef.current === nextKey && followTrackerRef.current) {
        return;
      }
      followTrackerChapterRef.current = nextKey;
      followChapterEpochRef.current += 1;
      followOfflineSttRef.current?.resetContext();
      const tracker = new ChapterReadingTracker(list, 1);
      const engList = Array.isArray(targetEnglishVerses)
        ? targetEnglishVerses
        : englishVersesListRef.current;
      if (engList.length > 0) {
        tracker.setEnglishVerses(engList);
      }
      tracker.setPreferredLang(followLangRef.current);
      followTrackerRef.current = tracker;
      const isEnText = tracker.isActiveEnglishText() || followLangRef.current === 'en';
      followTeleprompterRef.current = {
        verse: 0,
        progress: 0,
        lastDocY: null,
        lastSpeechTs: 0,
        lastSttEventTs: 0,
        isSpeakingNow: false,
        speechEndTs: 0,
        liveVelPxSec:
          followTeleprompterRef.current.liveVelPxSec || (engList.length > 0 ? 34 : 22),
        smoothVelPxSec: 0,
        charsPerSec: followTeleprompterRef.current.charsPerSec || (isEnText ? 17.5 : 6.4),
        confirmedGlobalChar: 0,
        visualGlobalChar: 0,
        lastEmittedVerse: 0,
        lastEmittedCharEnd: 0,
        lastEmittedLang: followLangRef.current === 'en' && engList.length > 0 ? 'en' : 'ko',
      };
      trackedVerseRef.current = 0;
      setReadingSync(tracker.getSnapshot());
    },
    []
  );

  useEffect(() => {
    currentVersesRef.current = currentVerses;
    if (!followActiveRef.current) return;
    resetFollowTrackerForChapter(bookId, chapter, currentVerses);
  }, [bookId, chapter, currentVerses, resetFollowTrackerForChapter]);

  const secondaryVerses = useMemo(() => {
    if (!settings.parallelMode || !secondaryLocalTranslation) return null;
    return secondaryLocalTranslation.books?.[bookId]?.chapters?.[chapter - 1] || null;
  }, [settings.parallelMode, secondaryLocalTranslation, bookId, chapter]);

  const navigateTo = useCallback(
    (nextBookId, nextChapter, nextVerse = 1, shouldPulse = false) => {
      // While Follow-Reading is ON, transition to the new chapter SYNCHRONOUSLY inside this click gesture:
      // - Keep live SpeechRecognition running uninterrupted (never call rec.stop() which fails on Samsung Internet!)
      // - If Android had stopped STT during a pause, revive it right here inside the valid user tap gesture!
      if (followActiveRef.current) {
        const nextChapKey = makeChapterKey(nextBookId, nextChapter);
        const nextVerses =
          resolvedSourceId === 'api'
            ? apiChapterCache[nextChapKey] || []
            : activeLocalTranslation?.books?.[nextBookId]?.chapters?.[nextChapter - 1] || [];
        const isPreloadedNext =
          nextChapterTargetRef.current &&
          nextChapterTargetRef.current.bookId === nextBookId &&
          nextChapterTargetRef.current.chapter === nextChapter;
        const localEngNext =
          localEnglishTranslation?.books?.[nextBookId]?.chapters?.[nextChapter - 1] || [];
        const targetEngVerses = isPreloadedNext
          ? nextEnglishVersesListRef.current
          : Array.isArray(localEngNext)
            ? localEngNext
            : [];
        currentVersesRef.current = nextVerses;
        englishVersesListRef.current = targetEngVerses;
        resetFollowTrackerForChapter(nextBookId, nextChapter, nextVerses, targetEngVerses);
        if (!followOfflineModeRef.current && !followRecRunningRef.current && followLauncherRef.current) {
          followLauncherRef.current();
        }
      }

      setBookId(nextBookId);
      setChapter(nextChapter);
      setFocusVerse(nextVerse);
      setActiveTab('read');
      if (shouldPulse) setPulseNonce((n) => n + 1);
      setResumeBanner('');

      saveLastPosition(
        {
          bookId: nextBookId,
          chapter: nextChapter,
          verse: nextVerse,
          scrollY: 0,
        },
        activeProfileId
      );

      setHistory((prev) => {
        const filtered = prev.filter(
          (h) => !(h.bookId === nextBookId && h.chapter === nextChapter)
        );
        const next = [
          { bookId: nextBookId, chapter: nextChapter, verse: nextVerse, visitedAt: Date.now() },
          ...filtered,
        ].slice(0, 12);
        saveHistory(next, activeProfileId);
        return next;
      });
    },
    [
      activeProfileId,
      resolvedSourceId,
      apiChapterCache,
      activeLocalTranslation,
      localEnglishTranslation,
      resetFollowTrackerForChapter,
    ]
  );

  const handleVisibleVerseChange = useCallback(
    (visibleVerse, scrollY) => {
      saveLastPosition(
        {
          bookId,
          chapter,
          verse: visibleVerse,
          scrollY,
        },
        activeProfileId
      );
    },
    [bookId, chapter, activeProfileId]
  );

  const handleSetHighlight = useCallback(
    (verseKey, color, style = 'highlight') => {
      setHighlights((prev) => {
        const next = { ...prev };
        if (!color) delete next[verseKey];
        else next[verseKey] = { color, style, updatedAt: Date.now() };
        saveHighlights(next, activeProfileId);
        return next;
      });
    },
    [activeProfileId]
  );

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
        saveBookmarks(next, activeProfileId);
        return next;
      });
    },
    [showToast, activeProfileId]
  );

  const handleSaveNote = useCallback(
    (verseKey, text, sketchDataUrl) => {
      setNotes((prev) => {
        const next = { ...prev };
        const finalSketch =
          sketchDataUrl !== undefined ? sketchDataUrl : prev[verseKey]?.sketchDataUrl || '';
        if (!text && !finalSketch) {
          delete next[verseKey];
        } else {
          next[verseKey] = {
            text: text || '',
            sketchDataUrl: finalSketch,
            updatedAt: Date.now(),
          };
        }
        saveNotes(next, activeProfileId);
        return next;
      });
    },
    [activeProfileId]
  );

  // Load per-profile, per-chapter S-Pen ink strokes from IndexedDB whenever chapter or profile changes
  const scopedInkStateKey = `${activeProfileId}::${currentChapterKey}`;
  useEffect(() => {
    let cancelled = false;
    loadChapterInk(currentChapterKey, activeProfileId).then((strokes) => {
      if (!cancelled) {
        setChapterInkState({ key: scopedInkStateKey, strokes });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [currentChapterKey, activeProfileId, scopedInkStateKey]);

  const chapterStrokes =
    chapterInkState.key === scopedInkStateKey ? chapterInkState.strokes : [];

  const handleCommitChapterStrokes = useCallback(
    (nextStrokes) => {
      setChapterInkState({ key: scopedInkStateKey, strokes: nextStrokes });
      saveChapterInk(currentChapterKey, nextStrokes, activeProfileId);
    },
    [currentChapterKey, activeProfileId, scopedInkStateKey]
  );

  const handleSaveSheet = useCallback(async (sheetRecord) => {
    await saveSheet(sheetRecord);
    setCustomSheets((prev) => [sheetRecord, ...prev.filter((s) => s.id !== sheetRecord.id)]);
  }, []);

  const handleDeleteSheet = useCallback(
    async (id) => {
      await deleteSheet(id);
      setCustomSheets((prev) => prev.filter((s) => s.id !== id));
      showToast('내 악보함에서 악보를 삭제했습니다.');
    },
    [showToast]
  );

  const handleSaveAiToNote = useCallback(
    (verseKey, aiText) => {
      setNotes((prev) => {
        const existing = prev[verseKey]?.text || '';
        const merged = existing
          ? `${existing}\n\n[Gemini AI 해설]\n${aiText}`
          : `[Gemini AI 해설]\n${aiText}`;
        const next = {
          ...prev,
          [verseKey]: {
            text: merged,
            sketchDataUrl: prev[verseKey]?.sketchDataUrl || '',
            updatedAt: Date.now(),
          },
        };
        saveNotes(next, activeProfileId);
        return next;
      });
      showToast('Gemini AI 해설을 묵상 노트에 저장했습니다.');
    },
    [showToast, activeProfileId]
  );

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
        saveReadChapters(next, activeProfileId);
        return next;
      });
    },
    [showToast, activeProfileId]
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
        saveReadChapters(next, activeProfileId);
        return next;
      });
      showToast(
        markComplete
          ? `${meta.name} 전체(${meta.chapters}장)를 완료 표시했습니다.`
          : `${meta.name} 완료 표시를 해제했습니다.`
      );
    },
    [showToast, activeProfileId]
  );

  const handleSaveCustomTranslation = async (record) => {
    await saveCustomTranslation(record);
    setTranslations((prev) => [...prev, record]);
    setSettings((prev) => ({ ...prev, activeSourceId: record.id }));
    setImportModalState({ open: false, tab: 'github' });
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

  const handleSaveGeminiConfig = (cfg) => {
    saveGeminiConfig(cfg);
    setGeminiConfig(cfg);
    showToast(cfg?.apiKey ? 'Gemini AI 연결이 저장되었습니다.' : 'Gemini API 키를 삭제했습니다.');
  };

  const openConnectModal = (tab = 'github') => {
    setSettingsOpen(false);
    setImportModalState({ open: true, tab });
  };

  const openStudyModal = (verseNum = 1, tab = 'languages') => {
    setSettingsOpen(false);
    setStudyModal({ open: true, verse: Math.max(1, verseNum), tab });
  };

  const totalReadCount = Object.keys(readChapters).length;
  const totalReadPct = ((totalReadCount / TOTAL_CHAPTERS) * 100).toFixed(1);
  const archiveCount =
    Object.keys(highlights).length +
    Object.keys(bookmarks).length +
    Object.keys(notes).length +
    recordings.length;

  const navItems = [
    { id: 'read', label: '성경 읽기', shortLabel: '성경', icon: BookOpen },
    { id: 'search', label: '말씀 검색', shortLabel: '검색', icon: Search },
    { id: 'hymns', label: '찬송가 악보', shortLabel: '찬송가', icon: FileMusic },
    { id: 'praise', label: '찬양 · 악보', shortLabel: '찬양', icon: Music },
    { id: 'library', label: '내 보관함', shortLabel: '보관함', icon: Bookmark, badge: archiveCount || null },
    { id: 'plan', label: '성경 통독표', shortLabel: '통독표', icon: CheckSquare, badge: totalReadCount ? `${totalReadPct}%` : null },
    { id: 'today', label: '오늘의 묵상 · 카드', shortLabel: '묵상', icon: Sparkles },
  ];

  const sidebarNavItems = [
    ...navItems,
    {
      id: 'church',
      label: '내 교회',
      shortLabel: '교회',
      icon: Building2,
      badge: urgentChurchDeadlines > 0 ? `임박 ${urgentChurchDeadlines}` : null,
    },
  ];

  const toggleQuickDark = () => {
    setSettings((prev) => ({
      ...prev,
      theme: prev.theme === 'dark' ? 'light' : 'dark',
    }));
  };

  const applyProfileWorkspace = useCallback(
    (targetId, targetProfileObj = null) => {
      saveActiveProfileId(targetId);
      setActiveProfileId(targetId);
      setSettingsState({ profileId: targetId, value: loadSettings(targetId) });
      setHistory(loadHistory(targetId));
      setHighlights(loadHighlights(targetId));
      setBookmarks(loadBookmarks(targetId));
      setNotes(loadNotes(targetId));
      setReadChapters(loadReadChapters(targetId));

      const matchedProfile =
        targetProfileObj || profiles.find((p) => p.id === targetId) || DEFAULT_PROFILE;
      const nextChurch = resolveProfileChurch(matchedProfile);
      setUrgentChurchDeadlines(
        countUrgentProgramDeadlines(loadChurchHubData(targetId, nextChurch.id).programs)
      );

      const nextPos = loadLastPosition(targetId);
      const nextBook = nextPos?.bookId ?? 0;
      const nextChap = nextPos?.chapter ?? 1;
      const nextVerse = nextPos?.verse ?? 1;
      setBookId(nextBook);
      setChapter(nextChap);
      setFocusVerse(nextVerse);
      if (nextPos && (nextBook !== 0 || nextChap !== 1 || nextVerse > 1)) {
        setResumeBanner(formatVerseRef(nextBook, nextChap, nextVerse));
      } else {
        setResumeBanner('');
      }
    },
    [profiles]
  );

  const handleLaunchCodeVersion = useCallback(
    async (targetVersionId, updatedProfileData = null) => {
      const targetVer = targetVersionId || 'latest';
      if (updatedProfileData) {
        const nextList = profiles.map((p) =>
          p.id === activeProfileId
            ? { ...p, ...updatedProfileData, id: activeProfileId, codeVersion: targetVer, updatedAt: Date.now() }
            : p
        );
        setProfiles(nextList);
        saveProfiles(nextList);
      }
      const running = getRunningVersionId();
      if (targetVer === running) {
        showToast('이미 선택한 버전으로 실행 중입니다.');
        return;
      }
      const result = await verifyAndLaunchVersion(targetVer);
      if (!result.ok && result.reason) {
        showToast(result.reason);
      }
    },
    [profiles, activeProfileId, showToast]
  );

  // On root app startup, if active profile is pinned to a specific deployed version, launch it automatically
  const versionAutoCheckedRef = useRef(false);
  useEffect(() => {
    if (versionAutoCheckedRef.current) return;
    versionAutoCheckedRef.current = true;
    const pinned = profile?.codeVersion || 'latest';
    const running = getRunningVersionId();
    const stayLatest =
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('stay') === 'latest';
    if (!stayLatest && running === 'latest' && pinned !== 'latest') {
      verifyAndLaunchVersion(pinned);
    }
  }, [profile]);

  const handleSwitchProfile = useCallback(
    async (nextId) => {
      const target = profiles.find((p) => p.id === nextId);
      if (!target || nextId === activeProfileId) return;
      applyProfileWorkspace(nextId, target);
      const targetVer = target.codeVersion || 'latest';
      const running = getRunningVersionId();
      if (targetVer !== running) {
        showToast(`"${target.name || '프로필'}" (${targetVer}) 버전으로 전환합니다...`);
        const res = await verifyAndLaunchVersion(targetVer);
        if (!res.ok && res.reason) {
          showToast(res.reason);
        }
        return;
      }
      showToast(`"${target.name || '프로필'}"로 전환했습니다.`);
    },
    [profiles, activeProfileId, applyProfileWorkspace, showToast]
  );

  const handleCreateProfile = useCallback(
    async (data) => {
      const record = createProfileRecord(data);
      const nextList = [...profiles, record];
      setProfiles(nextList);
      saveProfiles(nextList);
      applyProfileWorkspace(record.id, record);
      const targetVer = record.codeVersion || 'latest';
      const running = getRunningVersionId();
      if (targetVer !== running) {
        showToast(`"${record.name}" 프로필 생성 · ${targetVer} 버전으로 실행합니다...`);
        const res = await verifyAndLaunchVersion(targetVer);
        if (!res.ok && res.reason) {
          showToast(res.reason);
        }
        return;
      }
      showToast(`"${record.name}" 프로필을 만들고 전환했습니다.`);
    },
    [profiles, applyProfileWorkspace, showToast]
  );

  const handleSaveProfile = useCallback(
    async (updated) => {
      const targetVer = updated.codeVersion || 'latest';
      const nextProfile = {
        ...(profiles.find((p) => p.id === activeProfileId) || DEFAULT_PROFILE),
        ...updated,
        id: activeProfileId,
        codeVersion: targetVer,
        updatedAt: Date.now(),
      };
      const nextList = profiles.map((p) => (p.id === activeProfileId ? nextProfile : p));
      setProfiles(nextList);
      saveProfiles(nextList);
      const nextChurch = resolveProfileChurch(nextProfile);
      setUrgentChurchDeadlines(
        countUrgentProgramDeadlines(loadChurchHubData(activeProfileId, nextChurch.id).programs)
      );
      const running = getRunningVersionId();
      if (targetVer !== running) {
        showToast(`"${updated.name || '프로필'}" 저장 · ${targetVer} 버전으로 전환합니다...`);
        const res = await verifyAndLaunchVersion(targetVer);
        if (!res.ok && res.reason) {
          showToast(res.reason);
        }
        return;
      }
      showToast(`"${updated.name || '프로필'}" 설정을 저장했습니다.`);
    },
    [profiles, activeProfileId, showToast]
  );

  const handleDeleteProfile = useCallback(
    async (idToDelete) => {
      if (profiles.length <= 1) return;
      const target = profiles.find((p) => p.id === idToDelete);
      const remaining = profiles.filter((p) => p.id !== idToDelete);
      setProfiles(remaining);
      saveProfiles(remaining);
      await deleteProfileData(idToDelete);
      const fallbackId = remaining[0].id;
      applyProfileWorkspace(fallbackId);
      showToast(`"${target?.name || '프로필'}"을 삭제하고 "${remaining[0].name}"로 전환했습니다.`);
    },
    [profiles, applyProfileWorkspace, showToast]
  );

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

        <button
          id="sidebar-profile-btn"
          type="button"
          className="sidebar-profile-card"
          onClick={() => {
            setSettingsOpen(false);
            setProfileModalOpen(true);
          }}
          title="사용자 프로필 설정"
        >
          <ProfileAvatar profile={profile} size={34} />
          <div className="sidebar-profile-info">
            <span className="sidebar-profile-name">
              {profile.name || '내 프로필 설정'}
            </span>
            <span className="sidebar-profile-sub">
              {resolvedChurch.name || profile.favoriteVerse || `하루 ${profile.readingGoalPerDay || 3}장 목표`}
            </span>
          </div>
        </button>

        <nav className="sidebar-nav">
          {sidebarNavItems.map((item) => {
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
            id="sidebar-study-btn"
            type="button"
            className="sidebar-import-btn"
            onClick={() => openStudyModal(focusVerse || 1, 'languages')}
          >
            <Languages size={16} style={{ color: 'var(--accent)' }} />
            <span>영어 · 원어 · Gemini AI</span>
          </button>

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
              title="개역개정 본문 연결 및 관리"
            >
              <span>{hasSource ? activeTranslationName : '개역개정 · 미연결'}</span>
            </button>
          </div>

          <div className="top-bar-right">
            {activeTab === 'read' && (
              <>
                <button
                  id="topbar-follow-btn"
                  type="button"
                  className={`icon-btn ${followReading ? 'active' : ''}`}
                  aria-label={followReading ? '실시간 따라읽기 종료' : '실시간 따라읽기 시작'}
                  title={followReading ? '실시간 따라읽기 종료' : '실시간 따라읽기'}
                  onClick={() => {
                    setSettingsOpen(false);
                    handleToggleFollowReading();
                  }}
                >
                  <AudioLines size={17} />
                </button>

                {hasParallelEnglish && !isPrimaryEnglishBible && (
                  <button
                    id="topbar-follow-lang-btn"
                    type="button"
                    className={`icon-btn ${effectiveFollowLang === 'en' ? 'active' : ''}`}
                    style={{
                      width: 'auto',
                      padding: '0 8px',
                      fontSize: 11.5,
                      fontWeight: 800,
                      letterSpacing: '0.02em',
                    }}
                    aria-label={
                      effectiveFollowLang === 'en'
                        ? '따라읽기 언어: 영어 (누르면 한글 전환)'
                        : '따라읽기 언어: 한글 (누르면 영어 전환)'
                    }
                    title={
                      effectiveFollowLang === 'en'
                        ? '현재 영문(EN) 음성 인식 중 · 누르면 한글 전환'
                        : '현재 한글 음성 인식 중 · 누르면 영문(EN) 전환'
                    }
                    onClick={() => {
                      setSettingsOpen(false);
                      handleToggleFollowLang();
                    }}
                  >
                    {effectiveFollowLang === 'en' ? 'EN' : '한'}
                  </button>
                )}

                <button
                  id="topbar-record-btn"
                  type="button"
                  className={`icon-btn ${recState !== 'idle' ? 'recording' : ''}`}
                  aria-label={recState !== 'idle' ? '녹음 정지 및 저장' : '성경 읽기 녹음 시작'}
                  title={recState !== 'idle' ? '녹음 정지·저장' : '성경 읽기 녹음'}
                  onClick={() => {
                    setSettingsOpen(false);
                    if (recState !== 'idle') {
                      handleStopRecording();
                    } else {
                      handleStartRecording();
                    }
                  }}
                >
                  <span className="topbar-rec-dot" aria-hidden="true" />
                </button>

                <button
                  id="topbar-spen-btn"
                  type="button"
                  className={`icon-btn ${inkToolbarOpen ? 'active' : ''}`}
                  aria-label={inkToolbarOpen ? 'S펜 필기 도구 닫기' : 'S펜 필기 도구 열기'}
                  title={inkToolbarOpen ? 'S펜 필기 닫기' : 'S펜 · 손필기'}
                  onClick={() => {
                    setSettingsOpen(false);
                    setInkToolbarOpen((open) => !open);
                  }}
                >
                  <PenTool size={16} />
                </button>

                <span className="topbar-divider" aria-hidden="true" />
              </>
            )}

            <button
              id="quick-voice-btn"
              type="button"
              className={`icon-btn ${voiceModalOpen ? 'active' : ''}`}
              aria-label="음성으로 구절 바로가기"
              title="실시간 음성 · AI 구절 이동"
              onClick={() => {
                setSettingsOpen(false);
                setVoiceModalOpen(true);
              }}
            >
              <Mic size={18} />
            </button>

            <button
              id="quick-study-btn"
              type="button"
              className={`icon-btn ${studyModal.open ? 'active' : ''}`}
              aria-label="영어 · 히브리어 · 헬라어 · Gemini AI 해설"
              title="영어 · 원어 · Gemini AI 해설"
              onClick={() => openStudyModal(focusVerse || 1, 'languages')}
            >
              <Languages size={18} />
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

            <button
              id="topbar-church-btn"
              type="button"
              className={`icon-btn topbar-church-btn ${activeTab === 'church' ? 'active' : ''}`}
              aria-label={`내 교회 (${resolvedChurch.name})`}
              title={
                urgentChurchDeadlines > 0
                  ? `${resolvedChurch.name} · 신청 마감 임박 ${urgentChurchDeadlines}건`
                  : `${resolvedChurch.name} · 설교·소식·프로그램`
              }
              onClick={() => {
                setSettingsOpen(false);
                setActiveTab((tab) => (tab === 'church' ? 'read' : 'church'));
              }}
            >
              <Building2 size={18} />
              {urgentChurchDeadlines > 0 && (
                <span className="topbar-church-dot" aria-hidden="true" />
              )}
            </button>

            <button
              id="topbar-profile-btn"
              type="button"
              className="topbar-profile-btn"
              aria-label="사용자 프로필"
              title={profile.name ? `${profile.name}님의 프로필` : '사용자 프로필 설정'}
              onClick={() => {
                setSettingsOpen(false);
                setProfileModalOpen(true);
              }}
            >
              <ProfileAvatar profile={profile} size={26} />
              <span className="topbar-profile-label">{profile.name || '프로필'}</span>
            </button>
          </div>
        </header>

        {/* Active Recording Bar (non-blocking while reading Scripture aloud) */}
        {recState !== 'idle' && (
          <ActiveRecordingBar
            bookId={recChapterInfo.bookId}
            chapter={recChapterInfo.chapter}
            status={recState}
            elapsedSec={recElapsedSec}
            level={recLevel}
            autoScrollEnabled={Boolean(settings.recordAutoScroll)}
            autoScrollSpeed={settings.recordAutoScrollSpeed || 1}
            autoScrollVoiceSync={settings.recordAutoScrollVoiceSync !== false}
            isVoiceActive={recState === 'recording' && trackerStatus === 'speaking'}
            trackedVerse={
              recState !== 'idle'
                ? readingSync.confirmedVerse || readingSync.anchorVerse || 0
                : 0
            }
            onToggleAutoScroll={() =>
              setSettings((prev) => ({
                ...prev,
                recordAutoScroll: !prev.recordAutoScroll,
              }))
            }
            onChangeAutoScrollSpeed={(nextSpeed) =>
              setSettings((prev) => ({
                ...prev,
                recordAutoScrollSpeed: nextSpeed,
              }))
            }
            onToggleAutoScrollVoiceSync={() => {
              setTrackerStatus('idle');
              setSettings((prev) => ({
                ...prev,
                recordAutoScrollVoiceSync: prev.recordAutoScrollVoiceSync === false,
              }));
            }}
            onNudgeScrollDown={() => {
              const total = currentVersesRef.current?.length || 1;
              const nextV = Math.min(total, (recCursorRef.current.verse || trackedVerseRef.current || 1) + 1);
              handleSelectReadingVerse(nextV);
            }}
            onTogglePause={handleTogglePauseRecording}
            onStop={handleStopRecording}
            onCancel={handleCancelRecording}
          />
        )}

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
                  englishVerseMap={englishVerseMap}
                  nextChapterTarget={nextChapterTarget}
                  nextChapterVerses={nextChapterVerses}
                  nextSecondaryVerses={nextSecondaryVerses}
                  nextEnglishVerseMap={nextEnglishVerseMap}
                  voiceSeamlessRestore={voiceSeamlessRestore}
                  onClearVoiceSeamlessRestore={() => setVoiceSeamlessRestore(null)}
                  englishOverlayLabel={englishOverlayLabel}
                  followLang={effectiveFollowLang}
                  onToggleFollowLang={handleToggleFollowLang}
                  onToggleQuickEnglish={handleToggleQuickEnglish}
                  onOpenEnglishSettings={() => setSettingsOpen(true)}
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
                  onOpenStudy={openStudyModal}
                  onOpenConnectModal={openConnectModal}
                  isRecording={recState !== 'idle'}
                  isFollowReading={followReading}
                  inkToolbarOpen={inkToolbarOpen}
                  onSetInkToolbarOpen={setInkToolbarOpen}
                  readingSync={
                    recState !== 'idle' || followReading
                      ? readingSync
                      : null
                  }
                  onStartRecording={handleStartRecording}
                  onToggleFollowReading={handleToggleFollowReading}
                  onSelectReadingVerse={handleSelectReadingVerse}
                  chapterStrokes={chapterStrokes}
                  onCommitChapterStrokes={handleCommitChapterStrokes}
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

              {activeTab === 'hymns' && (
                <HymnLibraryView
                  key={activeProfileId}
                  activeProfileId={activeProfileId}
                  onNotify={showToast}
                />
              )}

              {activeTab === 'praise' && (
                <PraiseView
                  customSheets={customSheets}
                  geminiConfig={geminiConfig}
                  isRecording={recState !== 'idle'}
                  onSaveSheet={handleSaveSheet}
                  onDeleteSheet={handleDeleteSheet}
                  onJumpToVerse={(b, c, v) => navigateTo(b, c, v, true)}
                  onOpenAiSettings={() => openStudyModal(focusVerse || 1, 'ai')}
                  onNotify={showToast}
                />
              )}

              {activeTab === 'library' && (
                <LibraryView
                  bibleData={activeLocalTranslation?.books || null}
                  highlights={highlights}
                  bookmarks={bookmarks}
                  notes={notes}
                  recordings={recordings}
                  onJumpToVerse={(b, c, v) => navigateTo(b, c, v, true)}
                  onRemoveHighlight={(key) => handleSetHighlight(key, null)}
                  onRemoveBookmark={(key) => handleToggleBookmark(key)}
                  onSaveNote={handleSaveNote}
                  onDeleteRecording={handleDeleteRecording}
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
                      : `daily-${activeProfileId}`
                  }
                  bibleData={activeLocalTranslation?.books || null}
                  activeTranslationName={activeTranslationName}
                  initialCardVerse={cardVerseDraft}
                  geminiConfig={geminiConfig}
                  activeProfileId={activeProfileId}
                  onJumpToVerse={(b, c, v) => navigateTo(b, c, v, true)}
                  onOpenConnectModal={openConnectModal}
                  onNotify={showToast}
                  onMeditationActiveChange={setMeditationActive}
                  onRegisterBackHandler={handleRegisterChildBack}
                />
              )}

              {activeTab === 'church' && (
                <ChurchHubView
                  key={`${activeProfileId}:${resolvedChurch.id}`}
                  profile={profile}
                  activeProfileId={activeProfileId}
                  bibleData={activeLocalTranslation?.books || null}
                  onJumpToVerse={(b, c, v) => navigateTo(b, c, v, true)}
                  onOpenProfile={() => {
                    setSettingsOpen(false);
                    setProfileModalOpen(true);
                  }}
                  onNotify={showToast}
                  onUrgentCountChange={setUrgentChurchDeadlines}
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
          customParallelCandidates={customParallelCandidates}
          onOpenConnectModal={(tab = 'file') => {
            setSettingsOpen(false);
            openConnectModal(tab);
          }}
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

      {studyModal.open && (
        <VerseStudyModal
          key={`${bookId}:${chapter}:${studyModal.verse}`}
          bookId={bookId}
          chapter={chapter}
          verse={studyModal.verse}
          totalVerses={currentVerses.length || 30}
          koreanText={currentVerses[studyModal.verse - 1] || ''}
          activeTranslationName={activeTranslationName}
          initialTab={studyModal.tab}
          geminiConfig={geminiConfig}
          onSaveGeminiConfig={handleSaveGeminiConfig}
          onChangeVerse={(nextV) => setStudyModal((s) => ({ ...s, verse: nextV }))}
          onSaveAiToNote={handleSaveAiToNote}
          onNotify={showToast}
          onClose={() => setStudyModal((s) => ({ ...s, open: false }))}
        />
      )}

      {voiceModalOpen && (
        <VoiceJumpModal
          bibleData={activeLocalTranslation?.books || null}
          geminiConfig={geminiConfig}
          onJumpToVerse={(b, c, v) => navigateTo(b, c, v, true)}
          onOpenGeminiSetup={() => {
            setVoiceModalOpen(false);
            openStudyModal(focusVerse || 1, 'ai');
          }}
          onClose={() => setVoiceModalOpen(false)}
        />
      )}

      {recordingDraft && (
        <SaveRecordingModal
          draft={recordingDraft}
          preferredDirHandle={preferredDirHandle}
          onSelectPreferredFolder={handleSelectPreferredFolder}
          onSaveToArchive={handleSaveRecordingToArchive}
          onNotify={showToast}
          onClose={() => setRecordingDraft(null)}
        />
      )}

      {profileModalOpen && (
        <ProfileModal
          key={activeProfileId}
          profiles={profiles}
          activeProfileId={activeProfileId}
          profile={profile}
          stats={{
            readCount: Object.keys(readChapters).length,
            highlightCount: Object.keys(highlights).length,
            noteCount: Object.keys(notes).length,
            recordingCount: recordings.length,
            sheetCount: customSheets.length,
          }}
          onSwitchProfile={handleSwitchProfile}
          onCreateProfile={handleCreateProfile}
          onSaveProfile={handleSaveProfile}
          onLaunchCodeVersion={handleLaunchCodeVersion}
          onDeleteProfile={handleDeleteProfile}
          onNotify={showToast}
          onClose={() => setProfileModalOpen(false)}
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
