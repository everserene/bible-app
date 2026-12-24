import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Bookmark,
  CheckSquare,
  ChevronDown,
  FileUp,
  Languages,
  Mic,
  Moon,
  Music,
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
import { matchSpokenVersePosition } from './utils/readingTracker';
import ReaderView from './components/ReaderView';
import BookPickerModal from './components/BookPickerModal';
import SettingsPopover from './components/SettingsPopover';
import SearchView from './components/SearchView';
import LibraryView from './components/LibraryView';
import ReadingPlanView from './components/ReadingPlanView';
import TodayAndCardView from './components/TodayAndCardView';
import PraiseView from './components/PraiseView';
import ImportModal from './components/ImportModal';
import VerseStudyModal from './components/VerseStudyModal';
import VoiceJumpModal from './components/VoiceJumpModal';
import ProfileModal, { ProfileAvatar } from './components/ProfileModal';
import { ActiveRecordingBar, SaveRecordingModal } from './components/RecordingBarAndModal';

export default function App() {
  const [activeTab, setActiveTab] = useState('read'); // 'read' | 'search' | 'praise' | 'library' | 'plan' | 'today'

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

  // Bible Reading Voice Recorder state
  const [recState, setRecState] = useState('idle'); // 'idle' | 'recording' | 'paused'
  const [recChapterInfo, setRecChapterInfo] = useState({ bookId: 0, chapter: 1 });
  const [recElapsedSec, setRecElapsedSec] = useState(0);
  const [recLevel, setRecLevel] = useState(0);
  const [trackedVerse, setTrackedVerse] = useState(0);
  const [trackerStatus, setTrackerStatus] = useState('idle'); // 'idle' | 'tracking' | 'fallback'
  const [recordingDraft, setRecordingDraft] = useState(null);
  const [preferredDirHandle, setPreferredDirHandle] = useState(null);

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
  const trackedVerseRef = useRef(1);
  const currentVersesRef = useRef([]);
  const userTouchingScrollRef = useRef(false);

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
    trackedVerseRef.current = 1;
    setRecLevel(0);
    setTrackedVerse(0);
    setTrackerStatus('idle');
  }, []);

  useEffect(() => () => cleanupRecordingHardware(), [cleanupRecordingHardware]);

  const handleStartRecording = useCallback(async () => {
    if (recState !== 'idle') {
      showToast('이미 녹음이 진행 중입니다. 상단 바에서 일시정지하거나 정지·저장하세요.');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      showToast('현재 브라우저에서는 오디오 녹음(MediaRecorder)을 지원하지 않습니다.');
      return;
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

      // Live volume meter via Web Audio API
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
          analyser.fftSize = 256;
          src.connect(analyser);
          const dataArr = new Uint8Array(analyser.frequencyBinCount);
          const tick = () => {
            if (!audioCtxRef.current) return;
            analyser.getByteTimeDomainData(dataArr);
            let peak = 0;
            for (let i = 0; i < dataArr.length; i += 1) {
              const v = Math.abs(dataArr[i] - 128) / 128;
              if (v > peak) peak = v;
            }
            const lv = mediaRecorderRef.current?.state === 'recording' ? Math.min(1, peak * 3.2) : 0;
            recLevelRef.current = lv;
            setRecLevel(lv);
            meterRafRef.current = requestAnimationFrame(tick);
          };
          meterRafRef.current = requestAnimationFrame(tick);
        }
      } catch {
        // Ignore AudioContext restriction; recording itself continues cleanly
      }

      recorder.start(500);
      showToast(`${formatChapterLabel(bookId, chapter)} 낭독 녹음을 시작했습니다.`);
    } catch (err) {
      cleanupRecordingHardware();
      setRecState('idle');
      if (err?.name === 'NotAllowedError') {
        showToast('마이크 권한이 거부되었습니다. 브라우저 설정에서 마이크 권한을 허용해 주세요.');
      } else {
        showToast(`녹음을 시작할 수 없습니다: ${err?.message || '마이크 장치 오류'}`);
      }
    }
  }, [recState, bookId, chapter, cleanupRecordingHardware, showToast]);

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

  const speechRecognitionAvailable =
    typeof window !== 'undefined' &&
    Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
  const effectiveTrackerStatus =
    recState === 'recording' &&
    activeTab === 'read' &&
    settings.recordAutoScroll &&
    settings.recordAutoScrollVoiceSync !== false
      ? !speechRecognitionAvailable
        ? 'fallback'
        : trackerStatus === 'fallback'
          ? 'fallback'
          : 'tracking'
      : 'idle';

  // Layer 1: Optional real-time Korean spoken-verse position correction while recording.
  // NOTE: Many Android devices give exclusive mic focus to MediaRecorder, starving SpeechRecognition.
  // If SpeechRecognition receives no match while MediaRecorder hears voice (or hits no-speech),
  // we quietly fall back so it never beeps into the recording, while Layer 2 continuous scroll keeps moving!
  useEffect(() => {
    if (effectiveTrackerStatus !== 'tracking') {
      return undefined;
    }

    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) return undefined;

    let cancelled = false;
    let restartTimer = null;
    let recognition = null;
    let lastScrollTs = 0;
    let noSpeechCount = 0;
    let matchedOnce = false;
    const startedAt = performance.now();

    const versesList = currentVersesRef.current || [];
    for (let v = 1; v <= versesList.length; v += 1) {
      const el = document.getElementById(`verse-${v}`);
      if (el && el.getBoundingClientRect().bottom > 110) {
        trackedVerseRef.current = v;
        break;
      }
    }

    // Watchdog: if MediaRecorder is actively hearing voice for 4.5s with zero STT results,
    // Android is holding exclusive mic focus -> cleanly disable STT so recording stays clean.
    const starvationCheck = setInterval(() => {
      if (cancelled || matchedOnce) {
        clearInterval(starvationCheck);
        return;
      }
      if (performance.now() - startedAt > 4500 && recLevelRef.current > 0.04) {
        cancelled = true;
        clearInterval(starvationCheck);
        try {
          recognition?.abort?.();
        } catch {
          // Ignore
        }
        setTrackerStatus('fallback');
      }
    }, 1000);

    const startRecognizer = () => {
      if (cancelled) return;
      try {
        recognition = new SpeechRec();
        recognition.lang = 'ko-KR';
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.maxAlternatives = 1;

        recognition.onresult = (event) => {
          if (cancelled) return;
          matchedOnce = true;
          noSpeechCount = 0;
          let transcript = '';
          const startIdx = Math.max(0, event.results.length - 4);
          for (let i = startIdx; i < event.results.length; i += 1) {
            transcript += ` ${event.results[i][0]?.transcript || ''}`;
          }
          const hit = matchSpokenVersePosition(
            transcript,
            currentVersesRef.current,
            trackedVerseRef.current
          );
          if (!hit) return;

          trackedVerseRef.current = hit.verse;
          setTrackedVerse(hit.verse);

          const now = performance.now();
          if (userTouchingScrollRef.current || now - lastScrollTs < 380) return;

          const el = document.getElementById(`verse-${hit.verse}`);
          if (!el) return;

          const rect = el.getBoundingClientRect();
          const elDocTop = rect.top + window.scrollY;
          const progressOffset = Math.max(0, Math.min(1, hit.progressInVerse || 0)) * rect.height;
          const targetY = Math.max(0, elDocTop + progressOffset - window.innerHeight * 0.26);

          if (Math.abs(targetY - window.scrollY) > 28) {
            lastScrollTs = now;
            window.scrollTo({ top: targetY, behavior: 'smooth' });
          }
        };

        recognition.onerror = (ev) => {
          if (cancelled) return;
          const code = ev?.error || '';
          if (code === 'no-speech') {
            noSpeechCount += 1;
            if (noSpeechCount >= 2 || recLevelRef.current > 0.04) {
              setTrackerStatus('fallback');
              cancelled = true;
            }
            return;
          }
          if (
            code === 'audio-capture' ||
            code === 'not-allowed' ||
            code === 'service-not-allowed' ||
            code === 'network'
          ) {
            setTrackerStatus('fallback');
            cancelled = true;
          }
        };

        recognition.onend = () => {
          if (cancelled) return;
          restartTimer = setTimeout(startRecognizer, 350);
        };

        recognition.start();
      } catch {
        setTrackerStatus('fallback');
      }
    };

    startRecognizer();

    return () => {
      cancelled = true;
      clearInterval(starvationCheck);
      if (restartTimer) clearTimeout(restartTimer);
      try {
        recognition?.abort?.();
      } catch {
        // Ignore cleanup abort errors
      }
    };
  }, [effectiveTrackerStatus, bookId, chapter]);

  // Keep live scroll tuning parameters in a ref so changing speed NEVER restarts or stalls scrolling
  const autoScrollCfgRef = useRef({
    speed: 1.0,
    fontSize: 18,
    lineHeight: 1.9,
  });
  useEffect(() => {
    autoScrollCfgRef.current = {
      speed: Math.min(3.0, Math.max(0.5, Number(settings.recordAutoScrollSpeed) || 1.0)),
      fontSize: Number(settings.fontSize) || 18,
      lineHeight: Number(settings.lineHeight) || 1.9,
    };
  }, [settings.recordAutoScrollSpeed, settings.fontSize, settings.lineHeight]);

  // Layer 2: ALWAYS-ON smooth continuous teleprompter scroll whenever auto-scroll is enabled during recording!
  // Never freezes on silence, never stalls on Android single-mic focus, and adjusts speed with 0ms latency.
  const shouldRunSteadyScroll =
    recState === 'recording' && activeTab === 'read' && Boolean(settings.recordAutoScroll);

  useEffect(() => {
    if (!shouldRunSteadyScroll) {
      return undefined;
    }

    let rafId = 0;
    let lastTs = 0;
    let carryPx = 0;
    let userPauseUntil = 0;

    const isControlTouch = (ev) => Boolean(ev?.target?.closest?.('.recording-sticky-bar'));

    const onWheel = () => {
      userPauseUntil = performance.now() + 900;
    };
    const onTouchStart = (ev) => {
      if (isControlTouch(ev)) return;
      userTouchingScrollRef.current = true;
      userPauseUntil = performance.now() + 900;
    };
    const onTouchEnd = (ev) => {
      if (isControlTouch(ev)) return;
      userTouchingScrollRef.current = false;
      userPauseUntil = performance.now() + 700;
    };

    window.addEventListener('wheel', onWheel, { passive: true });
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('touchcancel', onTouchEnd, { passive: true });

    const step = (now) => {
      if (!lastTs) lastTs = now;
      const dtSec = Math.min(0.1, Math.max(0, (now - lastTs) / 1000));
      lastTs = now;

      const cfg = autoScrollCfgRef.current;
      const fontScale = cfg.fontSize / 18;
      const lineScale = cfg.lineHeight / 1.9;
      const readerEl = document.querySelector('.verse-list-stage');
      const colWidth = readerEl ? readerEl.clientWidth : Math.min(window.innerWidth, 720);
      const widthScale = Math.min(1.15, Math.max(0.6, 390 / Math.max(300, colWidth)));
      const basePxPerSec = 16 * cfg.speed * fontScale * lineScale * widthScale;

      if (!userTouchingScrollRef.current && now >= userPauseUntil) {
        const maxScroll = Math.max(
          0,
          document.documentElement.scrollHeight - window.innerHeight
        );
        if (window.scrollY < maxScroll - 1) {
          carryPx += basePxPerSec * dtSec;
          const wholePx = Math.floor(carryPx);
          if (wholePx >= 1) {
            carryPx -= wholePx;
            window.scrollBy({ top: wholePx, left: 0, behavior: 'auto' });
          }
        }
      }

      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);

    return () => {
      cancelAnimationFrame(rafId);
      userTouchingScrollRef.current = false;
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [shouldRunSteadyScroll]);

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

  // Fetch inline English chapter (WEB / KJV) when enabled in settings
  const englishOverlayKey =
    settings.englishOverlay && settings.englishOverlay !== 'none'
      ? `${settings.englishOverlay}:${bookId}:${chapter}`
      : '';

  useEffect(() => {
    if (!englishOverlayKey) return undefined;
    let cancelled = false;
    fetchEnglishChapterMap(settings.englishOverlay, bookId, chapter)
      .then((map) => {
        if (!cancelled) setEnglishOverlayData({ key: englishOverlayKey, map });
      })
      .catch(() => {
        if (!cancelled) setEnglishOverlayData({ key: englishOverlayKey, map: null });
      });
    return () => {
      cancelled = true;
    };
  }, [englishOverlayKey, settings.englishOverlay, bookId, chapter]);

  const englishVerseMap =
    englishOverlayKey && englishOverlayData.key === englishOverlayKey
      ? englishOverlayData.map
      : null;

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

  useEffect(() => {
    currentVersesRef.current = currentVerses;
  }, [currentVerses]);

  const secondaryVerses = useMemo(() => {
    if (!settings.parallelMode || !secondaryLocalTranslation) return null;
    return secondaryLocalTranslation.books?.[bookId]?.chapters?.[chapter - 1] || null;
  }, [settings.parallelMode, secondaryLocalTranslation, bookId, chapter]);

  const navigateTo = useCallback(
    (nextBookId, nextChapter, nextVerse = 1, shouldPulse = false) => {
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
    [activeProfileId]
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
    { id: 'praise', label: '찬양 · 악보', shortLabel: '찬양', icon: Music },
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

  const applyProfileWorkspace = useCallback((targetId) => {
    saveActiveProfileId(targetId);
    setActiveProfileId(targetId);
    setSettingsState({ profileId: targetId, value: loadSettings(targetId) });
    setHistory(loadHistory(targetId));
    setHighlights(loadHighlights(targetId));
    setBookmarks(loadBookmarks(targetId));
    setNotes(loadNotes(targetId));
    setReadChapters(loadReadChapters(targetId));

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
  }, []);

  const handleSwitchProfile = useCallback(
    (nextId) => {
      const target = profiles.find((p) => p.id === nextId);
      if (!target || nextId === activeProfileId) return;
      applyProfileWorkspace(nextId);
      showToast(`"${target.name || '프로필'}"로 전환했습니다.`);
    },
    [profiles, activeProfileId, applyProfileWorkspace, showToast]
  );

  const handleCreateProfile = useCallback(
    (data) => {
      const record = createProfileRecord(data);
      const nextList = [...profiles, record];
      setProfiles(nextList);
      saveProfiles(nextList);
      applyProfileWorkspace(record.id);
      showToast(`"${record.name}" 프로필을 만들고 전환했습니다.`);
    },
    [profiles, applyProfileWorkspace, showToast]
  );

  const handleSaveProfile = useCallback(
    (updated) => {
      const nextList = profiles.map((p) =>
        p.id === activeProfileId
          ? { ...p, ...updated, id: activeProfileId, updatedAt: Date.now() }
          : p
      );
      setProfiles(nextList);
      saveProfiles(nextList);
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
              {profile.church || profile.favoriteVerse || `하루 ${profile.readingGoalPerDay || 3}장 목표`}
            </span>
          </div>
        </button>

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
            trackedVerse={recState === 'recording' ? trackedVerse : 0}
            trackerStatus={effectiveTrackerStatus}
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
              window.scrollBy({
                top: Math.max(120, Math.round(window.innerHeight * 0.35)),
                left: 0,
                behavior: 'smooth',
              });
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
                  trackedVerse={recState === 'recording' ? trackedVerse : 0}
                  onStartRecording={handleStartRecording}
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

              {activeTab === 'praise' && (
                <PraiseView
                  customSheets={customSheets}
                  geminiConfig={geminiConfig}
                  onSaveSheet={handleSaveSheet}
                  onDeleteSheet={handleDeleteSheet}
                  onJumpToVerse={(b, c, v) => navigateTo(b, c, v, true)}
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
