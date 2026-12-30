import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  Copy,
  Eraser,
  FileUp,
  Globe,
  Hand,
  Heart,
  Highlighter,
  History,
  Link2,
  Loader2,
  Maximize2,
  Mic,
  MicOff,
  Music2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Share2,
  Sparkles,
  Trash2,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { BOOKS_META } from '../data/booksMeta';
import {
  loadSavedMeditationBgmId,
  MEDITATION_BGM_TRACKS,
  MeditationAudioEngine,
  saveMeditationBgmId,
} from '../utils/meditationAudio';
import {
  deleteUserBgmTrack,
  listSavedBgmTracks,
  saveUserBgmFile,
} from '../utils/meditationBgmStore';
import {
  buildOfflineGuidanceAndPrayer,
  clearMeditationDraft,
  deleteMeditationJournalEntry,
  formatPassageRef,
  generateMeditationGuidanceAndPrayer,
  generateMeditationInterpretation,
  getTodayMeditationPassage,
  loadMeditationDraft,
  loadMeditationJournal,
  MEDITATION_PASSAGES,
  mergeConfessionText,
  saveMeditationDraft,
  saveMeditationJournalEntry,
} from '../utils/meditationEngine';
import {
  createCustomMeditationPassage,
  getLocalDateKey,
  loadTodayCustomPassage,
  parsePassageRange,
  saveTodayCustomPassage,
} from '../utils/qtSchedule';
import {
  buildGroupMeditationShareUrl,
  buildMeditationShareMessage,
  fetchPublicDomainChapter,
  getSeededPublicDomainChapter,
  parseGroupMeditationUrlParams,
} from '../utils/publicDomainBible';

const HL_COLORS = [
  { id: 'amber', label: '황금빛', bg: 'rgba(246, 198, 78, 0.44)', swatch: '#eab308' },
  { id: 'sage', label: '평안 초록', bg: 'rgba(116, 186, 142, 0.38)', swatch: '#4d8b66' },
  { id: 'sky', label: '새벽 하늘', bg: 'rgba(112, 178, 226, 0.38)', swatch: '#4a8ec2' },
  { id: 'rose', label: '따뜻한 로즈', bg: 'rgba(232, 136, 148, 0.38)', swatch: '#d16b78' },
];

const STEP_LABELS = [
  { step: 1, label: '말씀 읽기' },
  { step: 2, label: '하나님의 뜻' },
  { step: 3, label: '삶의 고백' },
  { step: 4, label: '적용 가이드' },
  { step: 5, label: '기도문' },
];

const ENGLISH_OPTIONS = [
  { id: 'none', label: '한국어만 (개역한글)' },
  { id: 'BSB', label: '+ 영문 BSB (CC0)' },
  { id: 'ENGWEBP', label: '+ 영문 WEB (PD)' },
  { id: 'eng_kjv', label: '+ 영문 KJV (PD)' },
];

function extractHighlightedPhrases(verses, paintedMap) {
  const phrases = [];
  verses.forEach(({ verse, text }) => {
    let run = '';
    for (let i = 0; i < text.length; i += 1) {
      if (paintedMap[`${verse}:${i}`]) {
        run += text[i];
      } else if (run.trim().length >= 2) {
        phrases.push(run.trim());
        run = '';
      } else {
        run = '';
      }
    }
    if (run.trim().length >= 2) {
      phrases.push(run.trim());
    }
  });
  return phrases;
}

function resolveSharedInitialPassage(urlInfo) {
  const p = urlInfo?.passageParams;
  if (!p) return null;
  if (p.pid) {
    const matched = MEDITATION_PASSAGES.find((item) => item.id === p.pid);
    if (matched) return matched;
  }
  if (Number.isInteger(p.bookId) && Number.isInteger(p.chapter)) {
    return createCustomMeditationPassage({
      bookId: p.bookId,
      chapter: p.chapter,
      startVerse: p.startVerse || 1,
      endVerse: p.endVerse || p.startVerse || 1,
      theme: urlInfo.groupName ? `${urlInfo.groupName} 함께 묵상` : '함께 묵상 본문',
      sourceLabel: urlInfo.groupName ? `함께 묵상 · ${urlInfo.groupName}` : '공유된 묵상 본문',
    });
  }
  return null;
}

export default function TodayMeditationFlow({
  onNotify,
  onMeditationActiveChange,
  onRegisterBackHandler,
}) {
  const [todayDateKey] = useState(() => getLocalDateKey());
  const [sharedUrlInit] = useState(() =>
    typeof window !== 'undefined'
      ? parseGroupMeditationUrlParams(window.location.search)
      : { passageParams: null, groupName: '' }
  );
  const [initDraft] = useState(() => loadMeditationDraft('default', todayDateKey));

  const sharedPassageInit = useMemo(
    () => resolveSharedInitialPassage(sharedUrlInit),
    [sharedUrlInit]
  );

  const [passageOffset, setPassageOffset] = useState(() => Number(initDraft?.passageOffset) || 0);
  const [customPassage, setCustomPassage] = useState(() => {
    if (sharedPassageInit) return sharedPassageInit;
    return loadTodayCustomPassage(todayDateKey);
  });
  const [groupName, setGroupName] = useState(() => sharedUrlInit.groupName || initDraft?.groupName || '');
  const [groupPanelOpen, setGroupPanelOpen] = useState(false);

  const [step, setStep] = useState(() => {
    if (sharedPassageInit) return 0;
    const s = Number(initDraft?.step) || 0;
    return s >= 0 && s <= 5 ? s : 0;
  });
  const [lastPausedStep, setLastPausedStep] = useState(() => {
    const s = Number(initDraft?.lastPausedStep || initDraft?.step) || 0;
    return s >= 1 && s <= 5 ? s : 0;
  });

  // Public-Domain Scripture loading (Korean 개역한글 + optional English BSB/WEB/KJV)
  const [englishParallelId, setEnglishParallelId] = useState('none');
  const [fetchedKo, setFetchedKo] = useState({ key: '', map: {}, error: '' });
  const [fetchedEn, setFetchedEn] = useState({ key: '', map: {} });

  // BGM state
  const [bgmTrack, setBgmTrack] = useState(() => loadSavedMeditationBgmId());
  const [bgmVolume, setBgmVolume] = useState(0.32);
  const [bgmPlaying, setBgmPlaying] = useState(false);
  const [bgmLoading, setBgmLoading] = useState(false);
  const [previewTrackId, setPreviewTrackId] = useState('');
  const [savedUserTracks, setSavedUserTracks] = useState([]);
  const customFileInputRef = useRef(null);

  // Custom passage picker (all 66 books of Public-Domain Korean Bible)
  const [passagePanelOpen, setPassagePanelOpen] = useState(false);
  const [quickRangeInput, setQuickRangeInput] = useState('');
  const [pickerBookId, setPickerBookId] = useState(18); // 시편 default
  const [pickerChapter, setPickerChapter] = useState(23);
  const [pickerStartV, setPickerStartV] = useState(1);
  const [pickerEndV, setPickerEndV] = useState(6);

  // Step 1: Highlighter Mode (full-screen window + 2-finger scroll) vs Scroll Mode (1-finger scroll anywhere)
  const [hlModeActive, setHlModeActive] = useState(false);
  const [hlFullscreen, setHlFullscreen] = useState(false);
  const [hlColor, setHlColor] = useState('amber');
  const [eraserMode, setEraserMode] = useState(false);
  const [paintedChars, setPaintedChars] = useState(() =>
    !sharedPassageInit && initDraft?.paintedChars && typeof initDraft.paintedChars === 'object'
      ? initDraft.paintedChars
      : {}
  );
  const dragActiveRef = useRef(false);
  const lastDragPosRef = useRef(null);
  const hlFullscreenScrollRef = useRef(null);
  const activeTouchPointersRef = useRef(new Set());
  const twoFingerScrollRef = useRef({ active: false, lastMidY: 0, cooldownUntil: 0 });
  const strokeUndoRef = useRef({ ts: 0, snapshot: null });

  // Step 2: Interpretation
  const [interpLoading, setInterpLoading] = useState(false);
  const [interpretation, setInterpretation] = useState(() =>
    !sharedPassageInit ? initDraft?.interpretation || null : null
  );
  const interpReqIdRef = useRef(0);
  const interpAbortRef = useRef(null);

  // Step 3: Voice / text confession (refs guarantee zero dropped interim words)
  const [confession, setConfession] = useState(() =>
    !sharedPassageInit ? String(initDraft?.confession || '') : ''
  );
  const [interimVoice, setInterimVoice] = useState('');
  const [voiceListening, setVoiceListening] = useState(false);
  const confessionRef = useRef(!sharedPassageInit ? String(initDraft?.confession || '') : '');
  const interimVoiceRef = useRef('');
  const speechRecRef = useRef(null);
  const voiceWantedRef = useRef(false);

  // Step 4 & 5: Guidance, Prayer & Group Sharing
  const [guideLoading, setGuideLoading] = useState(false);
  const [guidance, setGuidance] = useState(() =>
    !sharedPassageInit ? initDraft?.guidance || null : null
  );
  const guideReqIdRef = useRef(0);
  const guideAbortRef = useRef(null);
  const [savedEntryId, setSavedEntryId] = useState(() =>
    !sharedPassageInit ? String(initDraft?.savedEntryId || '') : ''
  );
  const [copiedPrayer, setCopiedPrayer] = useState(false);
  const [includeConfessionInShare, setIncludeConfessionInShare] = useState(false);

  // Journal history
  const [journal, setJournal] = useState(() => loadMeditationJournal('default'));
  const [journalOpen, setJournalOpen] = useState(false);
  const [expandedJournalId, setExpandedJournalId] = useState('');

  // Audio engine instance
  const audioRef = useRef(null);

  const updateConfessionState = useCallback((nextVal) => {
    const val = typeof nextVal === 'function' ? nextVal(confessionRef.current) : nextVal;
    const str = String(val || '');
    confessionRef.current = str;
    setConfession(str);
    return str;
  }, []);

  const updateInterimState = useCallback((nextVal) => {
    const str = String(nextVal || '');
    interimVoiceRef.current = str;
    setInterimVoice(str);
    return str;
  }, []);

  const flushInterimToConfession = useCallback(() => {
    const pending = interimVoiceRef.current.trim();
    if (!pending) return confessionRef.current;
    const merged = mergeConfessionText(confessionRef.current, pending);
    confessionRef.current = merged;
    interimVoiceRef.current = '';
    setConfession(merged);
    setInterimVoice('');
    return merged;
  }, []);

  // Load persisted local/Pixabay MP3 tracks from IndexedDB
  useEffect(() => {
    let cancelled = false;
    listSavedBgmTracks().then((rows) => {
      if (!cancelled) setSavedUserTracks(rows);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const [todayLabel] = useState(() =>
    new Intl.DateTimeFormat('ko-KR', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      weekday: 'long',
    }).format(new Date())
  );

  const passage = useMemo(() => {
    if (customPassage) return customPassage;
    return getTodayMeditationPassage(passageOffset);
  }, [customPassage, passageOffset]);

  const passageRef = useMemo(() => formatPassageRef(passage), [passage]);

  // Fetch Korean Public-Domain chapter (instant from offline seed or cached/live from bible.helloao.org)
  const koChapterKey = `${passage.bookId}:${passage.chapter}`;
  const seededKoMap = useMemo(
    () => getSeededPublicDomainChapter('kor_old', passage.bookId, passage.chapter),
    [passage.bookId, passage.chapter]
  );
  const chapterVerseMap = useMemo(
    () => seededKoMap || (fetchedKo.key === koChapterKey ? fetchedKo.map : {}),
    [seededKoMap, fetchedKo, koChapterKey]
  );
  const verseLoading = !seededKoMap && fetchedKo.key !== koChapterKey;
  const verseError = !seededKoMap && fetchedKo.key === koChapterKey ? fetchedKo.error : '';

  useEffect(() => {
    if (seededKoMap) return undefined;
    let cancelled = false;
    const ctrl = new AbortController();
    fetchPublicDomainChapter('kor_old', passage.bookId, passage.chapter, ctrl.signal)
      .then((map) => {
        if (!cancelled) {
          setFetchedKo({ key: koChapterKey, map: map || {}, error: '' });
        }
      })
      .catch((err) => {
        if (!cancelled && err?.name !== 'AbortError') {
          setFetchedKo({
            key: koChapterKey,
            map: {},
            error: '본문을 불러오지 못했습니다. 인터넷 연결을 확인하거나 기본 추천 말씀을 선택해 주세요.',
          });
        }
      });

    return () => {
      cancelled = true;
      ctrl.abort();
    };
  }, [seededKoMap, koChapterKey, passage.bookId, passage.chapter]);

  // Optional English Public-Domain parallel fetch (BSB CC0 / WEB / KJV)
  const enChapterKey = `${englishParallelId}:${passage.bookId}:${passage.chapter}`;
  const seededEnMap = useMemo(
    () =>
      englishParallelId === 'none'
        ? null
        : getSeededPublicDomainChapter(englishParallelId, passage.bookId, passage.chapter),
    [englishParallelId, passage.bookId, passage.chapter]
  );
  const englishVerseMap = useMemo(() => {
    if (englishParallelId === 'none') return {};
    return seededEnMap || (fetchedEn.key === enChapterKey ? fetchedEn.map : {});
  }, [englishParallelId, seededEnMap, fetchedEn, enChapterKey]);

  useEffect(() => {
    if (englishParallelId === 'none' || seededEnMap) return undefined;
    let cancelled = false;
    const ctrl = new AbortController();
    fetchPublicDomainChapter(englishParallelId, passage.bookId, passage.chapter, ctrl.signal)
      .then((map) => {
        if (!cancelled) setFetchedEn({ key: enChapterKey, map: map || {} });
      })
      .catch(() => {
        if (!cancelled) setFetchedEn({ key: enChapterKey, map: {} });
      });
    return () => {
      cancelled = true;
      ctrl.abort();
    };
  }, [englishParallelId, seededEnMap, enChapterKey, passage.bookId, passage.chapter]);

  const verses = useMemo(() => {
    const out = [];
    const availableNums = Object.keys(chapterVerseMap)
      .map(Number)
      .filter((n) => !Number.isNaN(n))
      .sort((a, b) => a - b);
    const maxV = availableNums.length > 0 ? availableNums[availableNums.length - 1] : passage.endVerse;
    const startV = Math.max(1, Math.min(maxV, passage.startVerse));
    const endV = Math.max(startV, Math.min(maxV, passage.endVerse));
    for (let v = startV; v <= endV; v += 1) {
      const text = chapterVerseMap[v];
      if (text) {
        out.push({ verse: v, text, english: englishVerseMap[v] || '' });
      }
    }
    return out;
  }, [chapterVerseMap, englishVerseMap, passage.startVerse, passage.endVerse]);

  const passageText = useMemo(
    () => verses.map((v) => `${v.verse}. ${v.text}`).join('\n'),
    [verses]
  );

  const totalChars = useMemo(
    () => verses.reduce((acc, v) => acc + v.text.replace(/\s+/g, '').length, 0),
    [verses]
  );

  const paintedNonSpaceCount = useMemo(() => {
    let count = 0;
    verses.forEach(({ verse, text }) => {
      for (let i = 0; i < text.length; i += 1) {
        if (text[i] !== ' ' && paintedChars[`${verse}:${i}`]) count += 1;
      }
    });
    return count;
  }, [verses, paintedChars]);

  const highlightPct = totalChars > 0 ? Math.min(100, Math.round((paintedNonSpaceCount / totalChars) * 100)) : 0;

  const highlightedPhrases = useMemo(
    () => extractHighlightedPhrases(verses, paintedChars),
    [verses, paintedChars]
  );
  const highlightedText = useMemo(() => highlightedPhrases.join(' / '), [highlightedPhrases]);

  const hasSavedDraftWork = Boolean(
    step > 0 ||
      lastPausedStep > 0 ||
      Object.keys(paintedChars).length > 0 ||
      confession.trim() ||
      interpretation ||
      guidance
  );

  const groupShareUrl = useMemo(
    () => buildGroupMeditationShareUrl({ passage, groupName }),
    [passage, groupName]
  );

  // Auto-save in-progress meditation continuously
  const latestDraftRef = useRef(null);
  useEffect(() => {
    const liveConfession = mergeConfessionText(confession, interimVoice);
    const hasProgress = Boolean(
      step > 0 ||
        lastPausedStep > 0 ||
        Object.keys(paintedChars).length > 0 ||
        liveConfession ||
        interpretation ||
        guidance
    );
    const payload = hasProgress
      ? {
          dateKey: todayDateKey,
          passageOffset,
          groupName,
          step,
          lastPausedStep: step > 0 ? step : lastPausedStep,
          paintedChars,
          interpretation,
          confession: liveConfession,
          guidance,
          savedEntryId,
        }
      : null;
    latestDraftRef.current = payload;
    saveMeditationDraft('default', payload);
  }, [
    todayDateKey,
    passageOffset,
    groupName,
    step,
    lastPausedStep,
    paintedChars,
    interpretation,
    confession,
    interimVoice,
    guidance,
    savedEntryId,
  ]);

  useEffect(() => {
    const flushNow = () => {
      const merged = flushInterimToConfession();
      if (latestDraftRef.current) {
        saveMeditationDraft('default', {
          ...latestDraftRef.current,
          confession: merged || latestDraftRef.current.confession || '',
        });
      }
    };
    const onVisChange = () => {
      if (document.visibilityState === 'hidden') flushNow();
    };
    window.addEventListener('pagehide', flushNow);
    document.addEventListener('visibilitychange', onVisChange);
    return () => {
      window.removeEventListener('pagehide', flushNow);
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, [flushInterimToConfession]);

  useEffect(() => {
    onMeditationActiveChange?.(step > 0);
    return () => {
      onMeditationActiveChange?.(false);
    };
  }, [step, onMeditationActiveChange]);

  const stopVoiceConfession = useCallback(() => {
    const merged = flushInterimToConfession();
    voiceWantedRef.current = false;
    setVoiceListening(false);
    audioRef.current?.setDucked(false);
    if (window.AndroidNativeBridge?.stopVoiceRecognition) {
      try {
        window.AndroidNativeBridge.stopVoiceRecognition();
      } catch {
        // Ignore
      }
    }
    if (speechRecRef.current) {
      try {
        speechRecRef.current.onend = null;
        speechRecRef.current.onerror = null;
        speechRecRef.current.onresult = null;
        speechRecRef.current.stop();
      } catch {
        // Ignore
      }
      speechRecRef.current = null;
    }
    return merged;
  }, [flushInterimToConfession]);

  // Inside Step 1 Highlighter Mode: 1-finger highlight, 2-finger scroll
  useEffect(() => {
    if (step !== 1 || (!hlModeActive && !hlFullscreen)) return undefined;

    const getMidY = (touches) => (touches[0].clientY + touches[1].clientY) / 2;

    const onTouchStart = (e) => {
      if (e.touches && e.touches.length >= 2) {
        twoFingerScrollRef.current.active = true;
        twoFingerScrollRef.current.lastMidY = getMidY(e.touches);
        dragActiveRef.current = false;
        lastDragPosRef.current = null;
        if (
          strokeUndoRef.current.snapshot &&
          performance.now() - strokeUndoRef.current.ts <= 140
        ) {
          const snap = strokeUndoRef.current.snapshot;
          strokeUndoRef.current = { ts: 0, snapshot: null };
          setPaintedChars(snap);
        }
      }
    };

    const onTouchMove = (e) => {
      if (e.touches && e.touches.length >= 2) {
        e.preventDefault();
        const midY = getMidY(e.touches);
        if (!twoFingerScrollRef.current.active) {
          twoFingerScrollRef.current.active = true;
          twoFingerScrollRef.current.lastMidY = midY;
          dragActiveRef.current = false;
          lastDragPosRef.current = null;
          return;
        }
        const dy = midY - twoFingerScrollRef.current.lastMidY;
        twoFingerScrollRef.current.lastMidY = midY;
        if (Math.abs(dy) > 0.25) {
          if (hlFullscreen && hlFullscreenScrollRef.current) {
            hlFullscreenScrollRef.current.scrollTop -= dy;
          } else {
            window.scrollBy({ top: -dy, left: 0, behavior: 'auto' });
          }
        }
        return;
      }
      if (e.target?.closest?.('input[type="range"], button')) return;
      e.preventDefault();
    };

    const onTouchEnd = (e) => {
      if (!e.touches || e.touches.length < 2) {
        if (twoFingerScrollRef.current.active && (!e.touches || e.touches.length === 0)) {
          twoFingerScrollRef.current.active = false;
          twoFingerScrollRef.current.cooldownUntil = performance.now() + 90;
        } else if (twoFingerScrollRef.current.active) {
          dragActiveRef.current = false;
          lastDragPosRef.current = null;
        }
      }
    };

    const onWheel = (e) => {
      if (hlFullscreen && e.target?.closest?.('.med-hl-fs-body')) return;
      e.preventDefault();
    };

    const onKeyDown = (e) => {
      if (e.key === 'Escape' && hlFullscreen) {
        dragActiveRef.current = false;
        lastDragPosRef.current = null;
        setHlFullscreen(false);
        setHlModeActive(false);
      }
    };

    const prevOverscroll = document.body.style.overscrollBehaviorY;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overscrollBehaviorY = 'none';
    if (hlFullscreen) {
      document.body.style.overflow = 'hidden';
    }
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('touchcancel', onTouchEnd, { passive: true });
    window.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overscrollBehaviorY = prevOverscroll;
      document.body.style.overflow = prevOverflow;
      twoFingerScrollRef.current = { active: false, lastMidY: 0, cooldownUntil: 0 };
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchEnd);
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [step, hlModeActive, hlFullscreen]);

  useEffect(
    () => () => {
      stopVoiceConfession();
      interpAbortRef.current?.abort();
      guideAbortRef.current?.abort();
      audioRef.current?.dispose();
      audioRef.current = null;
    },
    [stopVoiceConfession]
  );

  const ensureAudioEngine = useCallback(() => {
    if (!audioRef.current) {
      audioRef.current = new MeditationAudioEngine();
    }
    return audioRef.current;
  }, []);

  const startTrackWithCallbacks = useCallback(
    (trackId, explicitBlob = null) => {
      const eng = ensureAudioEngine();
      if (trackId === 'none') {
        eng.fadeOutAndStop();
        setBgmPlaying(false);
        setBgmLoading(false);
        setPreviewTrackId('');
        return;
      }
      const userRec =
        explicitBlob
          ? { blob: explicitBlob }
          : savedUserTracks.find((t) => t.id === trackId) || null;
      const effectiveTrackId =
        trackId.startsWith('userbgm_') && !userRec?.blob ? 'nearer-my-god-piano-strings' : trackId;
      setBgmPlaying(true);
      eng.start(effectiveTrackId, bgmVolume, {
        blob: userRec?.blob || null,
        onLoading: () => setBgmLoading(true),
        onReady: () => setBgmLoading(false),
        onFallback: (msg) => {
          setBgmLoading(false);
          if (msg) onNotify?.(msg);
        },
        onError: (msg) => {
          setBgmLoading(false);
          setBgmPlaying(false);
          setPreviewTrackId('');
          if (msg) onNotify?.(msg);
        },
      });
    },
    [bgmVolume, ensureAudioEngine, onNotify, savedUserTracks]
  );

  const handleSelectBgmTrack = useCallback(
    (nextTrack) => {
      setBgmTrack(nextTrack);
      saveMeditationBgmId(nextTrack);
      if (step > 0 && bgmPlaying) {
        startTrackWithCallbacks(nextTrack);
      } else if (step === 0 && previewTrackId && previewTrackId !== nextTrack) {
        if (nextTrack === 'none') {
          audioRef.current?.fadeOutAndStop();
          setBgmPlaying(false);
          setPreviewTrackId('');
        } else {
          setPreviewTrackId(nextTrack);
          startTrackWithCallbacks(nextTrack);
        }
      }
    },
    [step, bgmPlaying, previewTrackId, startTrackWithCallbacks]
  );

  const handlePreviewTrack = useCallback(
    (trackId, e) => {
      e?.stopPropagation?.();
      if (trackId === 'none') return;
      setBgmTrack(trackId);
      saveMeditationBgmId(trackId);
      if (previewTrackId === trackId && bgmPlaying) {
        audioRef.current?.fadeOutAndStop();
        setBgmPlaying(false);
        setBgmLoading(false);
        setPreviewTrackId('');
        return;
      }
      setPreviewTrackId(trackId);
      startTrackWithCallbacks(trackId);
    },
    [previewTrackId, bgmPlaying, startTrackWithCallbacks]
  );

  const handlePickCustomAudioFile = useCallback(
    async (ev) => {
      const files = Array.from(ev.target.files || []);
      ev.target.value = '';
      if (files.length === 0) return;
      try {
        let lastSaved = null;
        for (const f of files) {
          lastSaved = await saveUserBgmFile(f, '내 무료 MP3');
        }
        const updated = await listSavedBgmTracks();
        setSavedUserTracks(updated);
        if (lastSaved) {
          setBgmTrack(lastSaved.id);
          saveMeditationBgmId(lastSaved.id);
          setPreviewTrackId(lastSaved.id);
          startTrackWithCallbacks(lastSaved.id, lastSaved.blob);
          onNotify?.(
            files.length > 1
              ? `${files.length}곡을 기기에 영구 저장했습니다 (오프라인 재생 지원).`
              : `"${lastSaved.name}"을 기기에 영구 저장하고 선택했습니다.`
          );
        }
      } catch {
        onNotify?.('오디오 파일 저장에 실패했습니다.');
      }
    },
    [startTrackWithCallbacks, onNotify]
  );

  const handleDeleteUserTrack = useCallback(
    async (trackId, e) => {
      e?.stopPropagation?.();
      await deleteUserBgmTrack(trackId);
      const updated = await listSavedBgmTracks();
      setSavedUserTracks(updated);
      if (bgmTrack === trackId) {
        audioRef.current?.fadeOutAndStop();
        setBgmPlaying(false);
        setPreviewTrackId('');
        setBgmTrack('nearer-my-god-piano-strings');
        saveMeditationBgmId('nearer-my-god-piano-strings');
      }
      onNotify?.('저장된 배경음악을 삭제했습니다.');
    },
    [bgmTrack, onNotify]
  );

  const applyCustomPassageObj = useCallback(
    (nextPassage, notifyMsg) => {
      stopVoiceConfession();
      setCustomPassage(nextPassage);
      saveTodayCustomPassage(nextPassage, todayDateKey);
      setPaintedChars({});
      setInterpretation(null);
      setGuidance(null);
      updateConfessionState('');
      updateInterimState('');
      setSavedEntryId('');
      setLastPausedStep(0);
      setPassagePanelOpen(false);
      if (step > 1) setStep(1);
      if (notifyMsg) onNotify?.(notifyMsg);
    },
    [stopVoiceConfession, todayDateKey, step, onNotify, updateConfessionState, updateInterimState]
  );

  const handleApplyQuickRange = (e) => {
    e?.preventDefault?.();
    const parsed = parsePassageRange(quickRangeInput);
    if (!parsed) {
      onNotify?.('본문 형식을 인식하지 못했습니다. 예: 시 23:1-6, 고후 10:12-18, 요 3:16');
      return;
    }
    const created = createCustomMeditationPassage({
      ...parsed,
      theme: groupName ? `${groupName} 함께 묵상` : '함께 묵상 본문',
      sourceLabel: '오늘 지정 본문',
    });
    applyCustomPassageObj(created, `${formatPassageRef(created)} 본문으로 묵상을 설정했습니다.`);
  };

  const handleApplyDropdownRange = () => {
    const sV = Math.max(1, Math.min(176, Number(pickerStartV) || 1));
    const eV = Math.max(sV, Math.min(176, Number(pickerEndV) || sV));
    const created = createCustomMeditationPassage({
      bookId: pickerBookId,
      chapter: pickerChapter,
      startVerse: sV,
      endVerse: eV,
      theme: groupName ? `${groupName} 함께 묵상` : '함께 묵상 본문',
      sourceLabel: '오늘 지정 본문',
    });
    applyCustomPassageObj(created, `${formatPassageRef(created)} 본문으로 묵상을 설정했습니다.`);
  };

  const handleToggleBgmPlay = useCallback(() => {
    if (bgmTrack === 'none') {
      setBgmTrack('nearer-my-god-piano-strings');
      saveMeditationBgmId('nearer-my-god-piano-strings');
      startTrackWithCallbacks('nearer-my-god-piano-strings');
      return;
    }
    if (bgmPlaying) {
      audioRef.current?.fadeOutAndStop();
      setBgmPlaying(false);
      setBgmLoading(false);
      setPreviewTrackId('');
    } else {
      startTrackWithCallbacks(bgmTrack);
    }
  }, [bgmTrack, bgmPlaying, startTrackWithCallbacks]);

  const handleVolumeChange = useCallback((vol) => {
    setBgmVolume(vol);
    audioRef.current?.setVolume(vol);
  }, []);

  const startBgmForMeditation = () => {
    if (bgmTrack === 'none') {
      audioRef.current?.fadeOutAndStop();
      setBgmPlaying(false);
      setPreviewTrackId('');
      return;
    }
    if (bgmPlaying && previewTrackId === bgmTrack) {
      setPreviewTrackId('');
      return;
    }
    setPreviewTrackId('');
    startTrackWithCallbacks(bgmTrack);
  };

  const handleResumeMeditation = () => {
    const targetStep = lastPausedStep >= 1 && lastPausedStep <= 5 ? lastPausedStep : 1;
    setHlFullscreen(false);
    setHlModeActive(false);
    setStep(targetStep);
    startBgmForMeditation();
  };

  const handleStartMeditation = () => {
    stopVoiceConfession();
    setPaintedChars({});
    setInterpretation(null);
    setGuidance(null);
    updateConfessionState('');
    updateInterimState('');
    setSavedEntryId('');
    setLastPausedStep(1);
    setHlFullscreen(false);
    setHlModeActive(false);
    setStep(1);
    startBgmForMeditation();
  };

  const openHighlighterFullscreen = useCallback(() => {
    setHlModeActive(true);
    setHlFullscreen(true);
  }, []);

  const closeHighlighterFullscreen = useCallback(() => {
    dragActiveRef.current = false;
    lastDragPosRef.current = null;
    activeTouchPointersRef.current.clear();
    setHlFullscreen(false);
    setHlModeActive(false);
  }, []);

  const handleSwitchPassage = () => {
    stopVoiceConfession();
    setCustomPassage(null);
    saveTodayCustomPassage(null, todayDateKey);
    setPassageOffset((o) => o + 1);
    setPaintedChars({});
    setInterpretation(null);
    setGuidance(null);
    updateConfessionState('');
    updateInterimState('');
    setSavedEntryId('');
    setLastPausedStep(0);
    if (step > 1) setStep(1);
  };

  const handleShareGroupLink = async () => {
    const title = groupName
      ? `[${groupName}] 함께 묵상해요 · ${passageRef}`
      : `오늘의 말씀 함께 묵상해요 · ${passageRef}`;
    const text = `${title}\n아래 링크를 열면 같은 본문(${passageRef})으로 바로 함께 묵상할 수 있습니다.`;
    const fullShare = `${text}\n${groupShareUrl}`;
    try {
      if (window.AndroidNativeBridge?.shareText) {
        window.AndroidNativeBridge.shareText(title, fullShare);
        return;
      }
      if (navigator.share) {
        await navigator.share({ title, text, url: groupShareUrl });
        onNotify?.('함께 묵상 초대 링크를 공유했습니다.');
        return;
      }
      await navigator.clipboard.writeText(fullShare);
      onNotify?.('함께 묵상 초대 링크를 복사했습니다! 카톡이나 문자로 붙여넣어 보세요.');
    } catch (err) {
      if (err?.name !== 'AbortError') {
        try {
          await navigator.clipboard.writeText(groupShareUrl);
          onNotify?.('함께 묵상 초대 링크를 복사했습니다!');
        } catch {
          onNotify?.('링크 복사에 실패했습니다.');
        }
      }
    }
  };

  const handleShareGroupReflection = async () => {
    const finalConfession = flushInterimToConfession().trim();
    const shareTitle = groupName
      ? `[${groupName}] 묵상 나눔 · ${passageRef}`
      : `오늘의 묵상 나눔 · ${passageRef}`;
    const message = buildMeditationShareMessage({
      passageRef,
      groupName,
      highlightedText,
      anchorSentence: guidance?.anchorSentence || passage.anchorSentence,
      confession: finalConfession,
      includeConfession: includeConfessionInShare,
      prayer: guidance?.prayer || passage.prayer,
      shareUrl: groupShareUrl,
    });
    try {
      if (window.AndroidNativeBridge?.shareText) {
        window.AndroidNativeBridge.shareText(shareTitle, message);
        return;
      }
      if (navigator.share) {
        await navigator.share({ title: shareTitle, text: message });
        onNotify?.('묵상 나눔을 공유했습니다.');
        return;
      }
      await navigator.clipboard.writeText(message);
      onNotify?.('묵상 나눔 내용을 복사했습니다! 모임방에 바로 붙여넣어 나눠 보세요.');
    } catch (err) {
      if (err?.name !== 'AbortError') {
        try {
          await navigator.clipboard.writeText(message);
          onNotify?.('묵상 나눔 내용을 복사했습니다!');
        } catch {
          onNotify?.('공유/복사가 차단되었습니다.');
        }
      }
    }
  };

  // Finger-drag continuous character highlighter
  const paintAtPoint = useCallback(
    (clientX, clientY) => {
      const el = document.elementFromPoint(clientX, clientY);
      const target = el?.closest?.('[data-med-char]');
      if (!target) return;
      const rawKey = target.getAttribute('data-med-char');
      if (!rawKey) return;
      const [vStr, iStr] = rawKey.split(':');
      const vNum = Number(vStr);
      const cIdx = Number(iStr);
      if (Number.isNaN(vNum) || Number.isNaN(cIdx)) return;

      const prev = lastDragPosRef.current;
      const keysToUpdate = [];
      if (prev && prev.verse === vNum && Math.abs(cIdx - prev.idx) <= 18) {
        const from = Math.min(prev.idx, cIdx);
        const to = Math.max(prev.idx, cIdx);
        for (let k = from; k <= to; k += 1) {
          keysToUpdate.push(`${vNum}:${k}`);
        }
      } else {
        keysToUpdate.push(`${vNum}:${cIdx}`);
      }
      lastDragPosRef.current = { verse: vNum, idx: cIdx };

      setPaintedChars((curr) => {
        let changed = false;
        const next = { ...curr };
        for (const k of keysToUpdate) {
          if (eraserMode) {
            if (next[k]) {
              delete next[k];
              changed = true;
            }
          } else if (next[k] !== hlColor) {
            next[k] = hlColor;
            changed = true;
          }
        }
        return changed ? next : curr;
      });
    },
    [eraserMode, hlColor]
  );

  const handleScripturePointerDown = (e) => {
    if (!hlModeActive && !hlFullscreen) return;
    if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;

    if (e.pointerType === 'touch') {
      activeTouchPointersRef.current.add(e.pointerId);
      if (
        activeTouchPointersRef.current.size >= 2 ||
        twoFingerScrollRef.current.active ||
        performance.now() < twoFingerScrollRef.current.cooldownUntil
      ) {
        dragActiveRef.current = false;
        lastDragPosRef.current = null;
        return;
      }
      strokeUndoRef.current = { ts: performance.now(), snapshot: { ...paintedChars } };
    }

    dragActiveRef.current = true;
    lastDragPosRef.current = null;
    paintAtPoint(e.clientX, e.clientY);
  };

  const handleScripturePointerMove = (e) => {
    if ((!hlModeActive && !hlFullscreen) || !dragActiveRef.current) return;
    if (
      e.pointerType === 'touch' &&
      (activeTouchPointersRef.current.size >= 2 ||
        twoFingerScrollRef.current.active ||
        performance.now() < twoFingerScrollRef.current.cooldownUntil)
    ) {
      dragActiveRef.current = false;
      lastDragPosRef.current = null;
      return;
    }
    paintAtPoint(e.clientX, e.clientY);
  };

  const handleScripturePointerUp = (e) => {
    if (e?.pointerType === 'touch' && e.pointerId !== undefined) {
      activeTouchPointersRef.current.delete(e.pointerId);
    } else if (!e || e.type === 'pointerleave') {
      activeTouchPointersRef.current.clear();
    }
    dragActiveRef.current = false;
    lastDragPosRef.current = null;
  };

  const buildLocalInterpFallback = useCallback(
    () => ({
      source: 'offline',
      context: passage.context,
      godsWill: passage.godsWill,
      highlightInsight: highlightedText
        ? `손가락으로 마음에 새긴 “${highlightedText.slice(0, 70)}${highlightedText.length > 70 ? '…' : ''}” 구절은 오늘 주님께서 특별히 당신의 마음을 어루만지며 건네시는 약속입니다.`
        : '',
      questions: passage.questions,
    }),
    [passage, highlightedText]
  );

  // Step 1 -> Step 2
  const handleProceedToInterpretation = async () => {
    interpAbortRef.current?.abort();
    const ctrl = new AbortController();
    interpAbortRef.current = ctrl;
    const reqId = ++interpReqIdRef.current;

    setStep(2);
    setInterpLoading(true);
    try {
      const result = await generateMeditationInterpretation({
        apiKey: '',
        model: '',
        passage,
        passageText,
        highlightedText,
        signal: ctrl.signal,
      });
      if (interpReqIdRef.current === reqId) {
        setInterpretation(result);
      }
    } catch {
      if (interpReqIdRef.current === reqId) {
        setInterpretation(buildLocalInterpFallback());
      }
    } finally {
      if (interpReqIdRef.current === reqId) {
        setInterpLoading(false);
      }
    }
  };

  // Register global callbacks for native Android SpeechRecognizer when running inside the Play Store app
  useEffect(() => {
    window.__onAndroidVoicePartial = (text) => {
      if (!voiceWantedRef.current) return;
      updateInterimState(String(text || '').trim());
    };
    window.__onAndroidVoiceFinal = (text) => {
      if (!voiceWantedRef.current) return;
      const clean = String(text || '').trim();
      updateInterimState('');
      if (clean) {
        updateConfessionState((prev) => mergeConfessionText(prev, clean));
      }
    };
    window.__onAndroidVoiceEnd = () => {
      flushInterimToConfession();
      if (voiceWantedRef.current && window.AndroidNativeBridge?.startVoiceRecognition) {
        setTimeout(() => {
          if (voiceWantedRef.current) {
            try {
              window.AndroidNativeBridge.startVoiceRecognition();
            } catch {
              stopVoiceConfession();
            }
          }
        }, 160);
      } else {
        setVoiceListening(false);
        audioRef.current?.setDucked(false);
      }
    };
    window.__onAndroidVoiceError = (msg) => {
      stopVoiceConfession();
      if (msg) onNotify?.(String(msg));
    };
    return () => {
      delete window.__onAndroidVoicePartial;
      delete window.__onAndroidVoiceFinal;
      delete window.__onAndroidVoiceEnd;
      delete window.__onAndroidVoiceError;
    };
  }, [flushInterimToConfession, onNotify, stopVoiceConfession, updateConfessionState, updateInterimState]);

  // Step 3: Voice confession (Native Android SpeechRecognizer in Play Store app, or Web SpeechRecognition on web)
  const handleStartVoiceConfession = () => {
    if (voiceListening) {
      stopVoiceConfession();
      return;
    }

    if (window.AndroidNativeBridge?.startVoiceRecognition) {
      voiceWantedRef.current = true;
      setVoiceListening(true);
      updateInterimState('');
      audioRef.current?.setDucked(true);
      try {
        window.AndroidNativeBridge.startVoiceRecognition();
      } catch {
        stopVoiceConfession();
        onNotify?.('음성 인식을 시작하지 못했습니다. 아래 입력창에 글로 나눠 주세요.');
      }
      return;
    }

    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      onNotify?.('현재 브라우저에서 음성 인식을 지원하지 않습니다. 아래 입력창에 글로 나눠 주세요.');
      return;
    }

    voiceWantedRef.current = true;
    setVoiceListening(true);
    updateInterimState('');
    audioRef.current?.setDucked(true);

    const launchCloudRec = () => {
      if (!voiceWantedRef.current) return;
      try {
        const rec = new SpeechRec();
        rec.lang = 'ko-KR';
        rec.continuous = true;
        rec.interimResults = true;
        let lastFinalIdx = -1;

        rec.onresult = (ev) => {
          if (!voiceWantedRef.current) return;
          let finals = '';
          let interim = '';
          for (let i = ev.resultIndex; i < ev.results.length; i += 1) {
            const t = ev.results[i]?.[0]?.transcript || '';
            if (ev.results[i].isFinal) {
              if (i > lastFinalIdx) {
                lastFinalIdx = i;
                finals += ` ${t}`;
              }
            } else {
              interim += ` ${t}`;
            }
          }
          if (finals.trim()) {
            const add = finals.trim();
            updateConfessionState((prev) => mergeConfessionText(prev, add));
          }
          updateInterimState(interim.trim());
        };

        rec.onerror = (ev) => {
          if (!voiceWantedRef.current) return;
          if (ev?.error === 'not-allowed' || ev?.error === 'service-not-allowed') {
            stopVoiceConfession();
            onNotify?.('마이크 권한이 필요합니다. 브라우저 권한을 허용해 주세요.');
          } else if (ev?.error === 'network') {
            stopVoiceConfession();
            onNotify?.('네트워크 음성 인식이 일시 불안정합니다. 직접 글로 입력해 주세요.');
          }
        };

        rec.onend = () => {
          flushInterimToConfession();
          if (voiceWantedRef.current) {
            setTimeout(() => {
              if (voiceWantedRef.current) {
                launchCloudRec();
              }
            }, 140);
          }
        };

        speechRecRef.current = rec;
        rec.start();
      } catch {
        stopVoiceConfession();
        onNotify?.('음성 인식을 시작하지 못했습니다. 직접 글로 입력해 주셔도 좋습니다.');
      }
    };

    launchCloudRec();
  };

  // Step 3 -> Step 4
  const handleProceedToGuidance = async () => {
    const mergedConfession = stopVoiceConfession();
    guideAbortRef.current?.abort();
    const ctrl = new AbortController();
    guideAbortRef.current = ctrl;
    const reqId = ++guideReqIdRef.current;

    const cleanConfession = String(mergedConfession || confessionRef.current || '').trim();
    setStep(4);
    setGuideLoading(true);
    try {
      const result = await generateMeditationGuidanceAndPrayer({
        apiKey: '',
        model: '',
        passage,
        passageText,
        highlightedText,
        questions: interpretation?.questions || passage.questions,
        confession: cleanConfession,
        signal: ctrl.signal,
      });
      if (guideReqIdRef.current === reqId) {
        setGuidance(result);
      }
    } catch {
      if (guideReqIdRef.current === reqId) {
        setGuidance(
          buildOfflineGuidanceAndPrayer({
            passage,
            highlightedText,
            confession: cleanConfession,
          })
        );
      }
    } finally {
      if (guideReqIdRef.current === reqId) {
        setGuideLoading(false);
      }
    }
  };

  const handleSaveToJournal = () => {
    const finalConfession = flushInterimToConfession().trim();
    const entryId = savedEntryId || `med_${Date.now()}`;
    const entry = {
      id: entryId,
      dateLabel: todayLabel,
      createdAt: Date.now(),
      passageRef,
      theme: groupName ? `${groupName} · ${passage.theme}` : passage.theme,
      highlightedText,
      confession: finalConfession,
      empathy: guidance?.empathy || '',
      actionSteps: guidance?.actionSteps || passage.actionSteps,
      anchorSentence: guidance?.anchorSentence || passage.anchorSentence,
      prayer: guidance?.prayer || passage.prayer,
    };
    const updated = saveMeditationJournalEntry('default', entry);
    setJournal(updated);
    setSavedEntryId(entryId);
    onNotify?.('오늘의 묵상과 기도문을 내 묵상 노트에 저장했습니다.');
  };

  const handleCopyPrayer = async () => {
    const prayerText = guidance?.prayer || passage.prayer;
    try {
      await navigator.clipboard.writeText(`[오늘의 묵상 기도 · ${passageRef}]\n\n${prayerText}`);
      setCopiedPrayer(true);
      setTimeout(() => setCopiedPrayer(false), 2000);
      onNotify?.('오늘의 기도문을 복사했습니다.');
    } catch {
      onNotify?.('클립보드 복사가 차단되었습니다.');
    }
  };

  const handleReturnToPrepScreen = useCallback(() => {
    stopVoiceConfession();
    setHlFullscreen(false);
    setHlModeActive(false);
    setLastPausedStep((prev) => (step > 0 ? step : prev));
    setStep(0);
  }, [step, stopVoiceConfession]);

  const handleFinishMeditation = () => {
    stopVoiceConfession();
    audioRef.current?.fadeOutAndStop();
    setBgmPlaying(false);
    setHlFullscreen(false);
    setHlModeActive(false);
    setPaintedChars({});
    setInterpretation(null);
    setGuidance(null);
    updateConfessionState('');
    updateInterimState('');
    setSavedEntryId('');
    setLastPausedStep(0);
    setStep(0);
    clearMeditationDraft('default');
    onNotify?.('오늘의 묵상을 마쳤습니다. 주님의 평안이 하루 종일 함께하시길 축복합니다.');
  };

  // Register hardware/gesture Back handler
  useEffect(() => {
    if (!onRegisterBackHandler) return undefined;
    const handler = () => {
      if (hlFullscreen) {
        closeHighlighterFullscreen();
        return true;
      }
      if (passagePanelOpen) {
        setPassagePanelOpen(false);
        return true;
      }
      if (groupPanelOpen) {
        setGroupPanelOpen(false);
        return true;
      }
      if (step > 1) {
        stopVoiceConfession();
        setStep(step - 1);
        return true;
      }
      if (step === 1) {
        handleReturnToPrepScreen();
        return true;
      }
      return false;
    };
    const hasBack = Boolean(hlFullscreen || passagePanelOpen || groupPanelOpen || step > 0);
    onRegisterBackHandler(handler, hasBack);
    return () => onRegisterBackHandler(null, false);
  }, [
    onRegisterBackHandler,
    hlFullscreen,
    passagePanelOpen,
    groupPanelOpen,
    step,
    closeHighlighterFullscreen,
    stopVoiceConfession,
    handleReturnToPrepScreen,
  ]);

  const effectiveConfession = mergeConfessionText(confession, interimVoice);
  const appliedConfessionText = String(guidance?.appliedConfession || confession || '').trim();
  const activeColorBg = (HL_COLORS.find((c) => c.id === hlColor) || HL_COLORS[0]).bg;

  return (
    <div className="meditation-root">
      {/* Shared Group Banner when opened via a Together Meditation link */}
      {groupName && (
        <div
          className="med-captured-box"
          style={{
            marginBottom: 14,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Users size={15} style={{ color: 'var(--accent)' }} />
            <span style={{ fontSize: 13.5, fontWeight: 700 }}>
              「{groupName}」 함께 묵상 중 · {passageRef}
            </span>
          </div>
          <button
            type="button"
            className="btn-ghost"
            style={{ fontSize: 12, padding: '3px 8px' }}
            onClick={handleShareGroupLink}
          >
            <Share2 size={12} /> 초대 링크 공유
          </button>
        </div>
      )}

      {/* Persistent serene BGM control bar during active meditation */}
      {step > 0 && (
        <div className="meditation-bgm-bar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flex: 1 }}>
            <button
              id="med-bgm-toggle-btn"
              type="button"
              className={`med-bgm-play-btn ${bgmPlaying ? 'playing' : ''}`}
              onClick={handleToggleBgmPlay}
              aria-label={bgmPlaying ? '배경음악 일시정지' : '배경음악 재생'}
            >
              {bgmLoading ? (
                <Loader2 size={14} className="spin" />
              ) : bgmPlaying ? (
                <Pause size={14} />
              ) : (
                <Play size={14} />
              )}
            </button>
            <select
              id="med-bgm-select"
              className="med-bgm-select"
              value={bgmTrack}
              onChange={(e) => handleSelectBgmTrack(e.target.value)}
              aria-label="묵상 배경음악 선택"
            >
              {savedUserTracks.map((ut) => (
                <option key={ut.id} value={ut.id}>
                  🎵 {ut.name}
                </option>
              ))}
              {MEDITATION_BGM_TRACKS.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.icon} {t.name}
                </option>
              ))}
            </select>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {bgmVolume <= 0.02 || !bgmPlaying ? (
              <VolumeX size={15} style={{ color: 'var(--text-muted)' }} />
            ) : (
              <Volume2 size={15} style={{ color: 'var(--accent)' }} />
            )}
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={bgmVolume}
              onChange={(e) => handleVolumeChange(Number(e.target.value))}
              aria-label="배경음악 음량"
              style={{ width: 68, accentColor: 'var(--accent)' }}
            />
          </div>
        </div>
      )}

      {/* Stepper indicator during active meditation */}
      {step > 0 && (
        <div className="meditation-stepper" aria-label="묵상 단계">
          {STEP_LABELS.map((item) => {
            const done = step > item.step;
            const active = step === item.step;
            return (
              <button
                key={item.step}
                type="button"
                className={`med-step-pill ${active ? 'active' : ''} ${done ? 'done' : ''}`}
                disabled={item.step > step && !(item.step === 2 && interpretation) && !(item.step >= 4 && guidance)}
                onClick={() => {
                  if (item.step === step) return;
                  stopVoiceConfession();
                  if (item.step <= step || (item.step === 2 && interpretation) || (item.step >= 4 && guidance)) {
                    setStep(item.step);
                  }
                }}
              >
                <span className="med-step-num">{done ? '✓' : item.step}</span>
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* STEP 0: Welcome + Group Invite Link + Public-Domain Passage Picker + Free BGM */}
      {step === 0 && (
        <section className="meditation-hero-card">
          <div className="meditation-hero-top">
            <span className="daily-badge">
              <Sparkles size={13} />
              오늘의 묵상 · {passage.sourceLabel || passage.theme}
            </span>
            <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>{todayLabel}</span>
          </div>

          <h2 className="meditation-hero-title">{passage.title}</h2>
          <div className="meditation-hero-ref">
            <span>{passageRef}</span>
            <span style={{ opacity: 0.55 }}>·</span>
            <span>개역한글 (퍼블릭 도메인)</span>
            <button
              type="button"
              className="btn-ghost"
              style={{ fontSize: 12, padding: '3px 8px', marginLeft: 4 }}
              onClick={handleSwitchPassage}
            >
              <RefreshCw size={12} /> 다른 말씀
            </button>
          </div>

          {/* Public-Domain Toolbar: Group Invite + Custom Passage Selection */}
          <div className="med-qt-toolbar">
            <button
              id="med-group-together-btn"
              type="button"
              className={`med-qt-chip accent ${groupPanelOpen ? 'active' : ''}`}
              onClick={() => {
                setGroupPanelOpen((o) => !o);
                setPassagePanelOpen(false);
              }}
            >
              <Users size={13} />
              함께 묵상하기 (초대 링크)
            </button>
            <button
              id="med-custom-range-toggle"
              type="button"
              className={`med-qt-chip ${passagePanelOpen ? 'active' : ''}`}
              onClick={() => {
                setPassagePanelOpen((o) => !o);
                setGroupPanelOpen(false);
              }}
            >
              <BookOpen size={13} />
              성경 본문 직접 고르기
            </button>
          </div>

          {/* Group Meditation Invite Panel */}
          {groupPanelOpen && (
            <div className="med-qt-panel">
              <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.55, marginBottom: 10 }}>
                모임 이름(선택)을 적고 링크를 보내면, 가족·목장·소그룹 누구나 별도 로그인이나 성경 파일 없이 <strong>{passageRef}</strong> 본문으로 바로 함께 묵상하고 기도문을 나눌 수 있습니다.
              </div>
              <div className="med-qt-quick-row">
                <input
                  id="med-group-name-input"
                  type="text"
                  className="med-qt-input"
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  placeholder="모임 이름 (선택 · 예: 사랑목장, 가족묵상)"
                  maxLength={32}
                />
                <button
                  type="button"
                  className="btn-primary"
                  style={{ padding: '8px 13px', fontSize: 13 }}
                  onClick={handleShareGroupLink}
                >
                  <Link2 size={14} /> 링크 공유·복사
                </button>
              </div>
            </div>
          )}

          {/* Custom Bible Passage Range Picker (66 Books Public-Domain Korean Bible) */}
          {passagePanelOpen && (
            <div className="med-qt-panel">
              <form onSubmit={handleApplyQuickRange} className="med-qt-quick-row">
                <input
                  id="med-quick-range-input"
                  type="text"
                  className="med-qt-input"
                  value={quickRangeInput}
                  onChange={(e) => setQuickRangeInput(e.target.value)}
                  placeholder="예: 시 23:1-6 · 고후 10:12-18 · 요 3:16-21"
                />
                <button type="submit" className="btn-primary" style={{ padding: '8px 13px', fontSize: 13 }}>
                  적용
                </button>
              </form>

              <div className="med-qt-dropdown-row">
                <select
                  className="med-qt-select"
                  value={pickerBookId}
                  onChange={(e) => {
                    const bId = Number(e.target.value);
                    setPickerBookId(bId);
                    setPickerChapter(1);
                    setPickerStartV(1);
                    setPickerEndV(8);
                  }}
                  aria-label="성경 책 선택"
                >
                  {BOOKS_META.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  max={BOOKS_META[pickerBookId]?.chapters || 150}
                  className="med-qt-num"
                  value={pickerChapter}
                  onChange={(e) => setPickerChapter(Math.max(1, Number(e.target.value) || 1))}
                  aria-label="장"
                />
                <span className="med-qt-unit">장</span>
                <input
                  type="number"
                  min={1}
                  max={176}
                  className="med-qt-num"
                  value={pickerStartV}
                  onChange={(e) => setPickerStartV(Math.max(1, Number(e.target.value) || 1))}
                  aria-label="시작 절"
                />
                <span className="med-qt-unit">~</span>
                <input
                  type="number"
                  min={1}
                  max={176}
                  className="med-qt-num"
                  value={pickerEndV}
                  onChange={(e) => setPickerEndV(Math.max(1, Number(e.target.value) || 1))}
                  aria-label="끝 절"
                />
                <span className="med-qt-unit">절</span>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ padding: '6px 11px', fontSize: 12.5 }}
                  onClick={handleApplyDropdownRange}
                >
                  선택 적용
                </button>
              </div>
              {customPassage && (
                <div style={{ marginTop: 8, display: 'flex', justifyContent: 'flex-end' }}>
                  <button
                    type="button"
                    className="btn-ghost"
                    style={{ fontSize: 12 }}
                    onClick={() => {
                      setCustomPassage(null);
                      saveTodayCustomPassage(null, todayDateKey);
                      setPassagePanelOpen(false);
                    }}
                  >
                    <RotateCcw size={12} /> 기본 추천 말씀으로 돌아가기
                  </button>
                </div>
              )}
            </div>
          )}

          {verseLoading ? (
            <div className="med-loading-box" style={{ marginTop: 14 }}>
              <Loader2 size={22} className="spin" style={{ color: 'var(--accent)' }} />
              <span>퍼블릭 도메인 성경 본문(개역한글)을 불러오고 있습니다...</span>
            </div>
          ) : verseError ? (
            <div className="meditation-empty-box" style={{ marginTop: 14 }}>
              <p style={{ marginBottom: 10 }}>{verseError}</p>
              <button type="button" className="btn-secondary" onClick={handleSwitchPassage}>
                <RefreshCw size={14} /> 오프라인 추천 말씀 열기
              </button>
            </div>
          ) : (
            <>
              {/* Free & Public-Domain BGM Selector */}
              <div className="meditation-bgm-picker">
                <div className="meditation-bgm-picker-head">
                  <div className="meditation-section-label" style={{ marginBottom: 0 }}>
                    <Music2 size={14} style={{ color: 'var(--accent)' }} />
                    <span>저작권 없는 무료 묵상 배경음악 (▶ 미리듣기)</span>
                  </div>
                  <button
                    id="med-custom-audio-btn"
                    type="button"
                    className="btn-ghost"
                    style={{
                      fontSize: 12,
                      padding: '4px 9px',
                      border: '1px solid var(--border-strong)',
                      borderRadius: 8,
                    }}
                    onClick={() => customFileInputRef.current?.click()}
                  >
                    <FileUp size={12} /> + 내 MP3 추가
                  </button>
                  <input
                    ref={customFileInputRef}
                    type="file"
                    accept="audio/*"
                    multiple
                    style={{ display: 'none' }}
                    onChange={handlePickCustomAudioFile}
                  />
                </div>

                {savedUserTracks.length > 0 && (
                  <div className="med-saved-bgm-list">
                    {savedUserTracks.map((ut) => {
                      const selected = bgmTrack === ut.id;
                      const isPreviewing = previewTrackId === ut.id && bgmPlaying;
                      return (
                        <div
                          key={ut.id}
                          role="button"
                          tabIndex={0}
                          className={`med-bgm-card med-bgm-custom-row ${selected ? 'selected' : ''}`}
                          onClick={() => handleSelectBgmTrack(ut.id)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') handleSelectBgmTrack(ut.id);
                          }}
                        >
                          <div className="med-bgm-card-top" style={{ marginBottom: 0 }}>
                            <span className="med-bgm-icon">🎵</span>
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div className="med-bgm-name" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {ut.name}
                              </div>
                              <div className="med-bgm-desc">
                                기기 저장됨 (오프라인 · {(ut.sizeBytes / 1024 / 1024).toFixed(1)}MB)
                              </div>
                            </div>
                            <button
                              type="button"
                              className={`med-bgm-preview-btn ${isPreviewing ? 'playing' : ''}`}
                              aria-label={`${ut.name} 미리듣기`}
                              onClick={(e) => handlePreviewTrack(ut.id, e)}
                            >
                              {isPreviewing ? <Pause size={12} /> : <Play size={12} />}
                            </button>
                            <button
                              type="button"
                              className="icon-btn"
                              style={{ width: 24, height: 24 }}
                              aria-label={`${ut.name} 삭제`}
                              onClick={(e) => handleDeleteUserTrack(ut.id, e)}
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="meditation-bgm-grid">
                  {MEDITATION_BGM_TRACKS.map((track) => {
                    const selected = bgmTrack === track.id;
                    const isPreviewing = previewTrackId === track.id && bgmPlaying;
                    return (
                      <div
                        key={track.id}
                        id={`med-bgm-card-${track.id}`}
                        role="button"
                        tabIndex={0}
                        className={`med-bgm-card ${selected ? 'selected' : ''}`}
                        onClick={() => handleSelectBgmTrack(track.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            handleSelectBgmTrack(track.id);
                          }
                        }}
                      >
                        <div className="med-bgm-card-top">
                          <span className="med-bgm-icon">{track.icon}</span>
                          {track.duration && <span className="med-bgm-dur">{track.duration}</span>}
                          {track.type !== 'none' && (
                            <button
                              type="button"
                              className={`med-bgm-preview-btn ${isPreviewing ? 'playing' : ''}`}
                              title={isPreviewing ? '미리듣기 멈춤' : '미리듣기'}
                              aria-label={`${track.name} ${isPreviewing ? '멈춤' : '미리듣기'}`}
                              onClick={(e) => handlePreviewTrack(track.id, e)}
                            >
                              {isPreviewing && bgmLoading ? (
                                <Loader2 size={11} className="spin" />
                              ) : isPreviewing ? (
                                <Pause size={11} />
                              ) : (
                                <Play size={11} />
                              )}
                            </button>
                          )}
                        </div>
                        <span className="med-bgm-name">{track.name}</span>
                        <span className="med-bgm-desc">{track.desc}</span>
                      </div>
                    );
                  })}
                </div>
                <div className="med-bgm-credit">
                  100% 오프라인 내장 음원: 퍼블릭 도메인 전통 찬송 원곡 · CC0/MIT 샘플 자체 기악 렌더링 및 내장 Web Audio 빗소리·패드
                </div>
              </div>

              <div className="meditation-flow-preview">
                <span>1. 형광펜 말씀 읽기</span>
                <span>→</span>
                <span>2. 하나님의 뜻</span>
                <span>→</span>
                <span>3. 질문 &amp; 음성 고백</span>
                <span>→</span>
                <span>4. 삶 적용 가이드</span>
                <span>→</span>
                <span>5. 기도문 &amp; 함께 나눔</span>
              </div>

              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 18 }}>
                {hasSavedDraftWork ? (
                  <>
                    <button
                      id="resume-meditation-btn"
                      type="button"
                      className="btn-primary meditation-start-cta"
                      onClick={handleResumeMeditation}
                    >
                      <Play size={17} />
                      진행 중인 묵상 이어서 하기 (STEP {lastPausedStep || 1})
                    </button>
                    <button
                      id="start-meditation-btn"
                      type="button"
                      className="btn-secondary"
                      onClick={handleStartMeditation}
                    >
                      <RotateCcw size={14} /> 처음부터 새로 시작
                    </button>
                  </>
                ) : (
                  <button
                    id="start-meditation-btn"
                    type="button"
                    className="btn-primary meditation-start-cta"
                    onClick={handleStartMeditation}
                  >
                    <Play size={17} />
                    오늘의 묵상 시작하기
                  </button>
                )}
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={handleShareGroupLink}
                >
                  <Share2 size={15} /> 함께 묵상 초대하기
                </button>
              </div>
            </>
          )}
        </section>
      )}

      {/* STEP 1: Scripture Reading with Finger-Drag Continuous Highlighter */}
      {step === 1 && (
        <section className="meditation-stage-card">
          <div className="meditation-stage-head">
            <div>
              <div className="meditation-kicker">STEP 1 · 말씀 따라 읽기 (개역한글)</div>
              <h3 className="meditation-stage-title">{passageRef}</h3>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12 }}>
                <Globe size={13} style={{ color: 'var(--accent)' }} />
                <select
                  aria-label="영문 퍼블릭 도메인 병기"
                  value={englishParallelId}
                  onChange={(e) => setEnglishParallelId(e.target.value)}
                  className="med-qt-select"
                  style={{ fontSize: 12, padding: '4px 7px' }}
                >
                  {ENGLISH_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          <p className="meditation-hint">
            {hlModeActive ? (
              <Highlighter size={14} style={{ color: 'var(--accent)', flexShrink: 0 }} />
            ) : (
              <Hand size={14} style={{ color: 'var(--accent)', flexShrink: 0 }} />
            )}
            <span>
              {hlModeActive
                ? '형광펜 모드: 한 손가락·S펜으로 칠하고, 두 손가락으로 위/아래 스크롤할 수 있습니다.'
                : '스크롤 모드: 한 손가락으로 자유롭게 스크롤하세요. [형광펜 모드]를 누르면 전체 화면에서 마음에 와닿는 구절을 칠할 수 있습니다.'}
            </span>
          </p>

          <div className="med-hl-toolbar sticky-mode-bar">
            <div className="med-mode-switch" role="group" aria-label="형광펜 / 스크롤 모드 선택">
              <button
                id="med-mode-highlighter-btn"
                type="button"
                className={`med-mode-btn ${hlModeActive ? 'active' : ''}`}
                onClick={openHighlighterFullscreen}
              >
                <Highlighter size={13} />
                형광펜 모드
                <Maximize2 size={11} style={{ opacity: 0.85 }} />
              </button>
              <button
                id="med-mode-scroll-btn"
                type="button"
                className={`med-mode-btn ${!hlModeActive ? 'active' : ''}`}
                onClick={closeHighlighterFullscreen}
              >
                <Hand size={13} />
                스크롤 모드
              </button>
            </div>

            <div className="med-hl-tools-row">
              <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                {HL_COLORS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className={`med-hl-swatch ${hlModeActive && !eraserMode && hlColor === c.id ? 'active' : ''}`}
                    style={{ backgroundColor: c.swatch }}
                    title={`${c.label} 형광펜 (전체 화면)`}
                    aria-label={`${c.label} 형광펜`}
                    onClick={() => {
                      setEraserMode(false);
                      setHlColor(c.id);
                      openHighlighterFullscreen();
                    }}
                  />
                ))}
                <button
                  type="button"
                  className={`pill-btn ${hlModeActive && eraserMode ? 'active' : ''}`}
                  style={{ padding: '4px 10px', fontSize: 12 }}
                  onClick={() => {
                    setEraserMode(true);
                    openHighlighterFullscreen();
                  }}
                >
                  <Eraser size={13} /> 지우개
                </button>
              </div>
              <button
                type="button"
                className="btn-ghost"
                style={{ fontSize: 12, padding: '4px 8px' }}
                onClick={() => setPaintedChars({})}
              >
                <RotateCcw size={12} /> 초기화
              </button>
            </div>
          </div>

          <div
            id="meditation-scripture-surface"
            className={`med-scripture-surface font-serif ${hlModeActive ? 'hl-mode' : 'scroll-mode'}`}
            onPointerDown={handleScripturePointerDown}
            onPointerMove={handleScripturePointerMove}
            onPointerUp={handleScripturePointerUp}
            onPointerCancel={handleScripturePointerUp}
            onPointerLeave={handleScripturePointerUp}
          >
            {verses.map(({ verse, text, english }) => (
              <div key={verse} style={{ marginBottom: english ? 14 : 0 }}>
                <p className="med-scripture-verse">
                  <span className="med-verse-num">{verse}</span>
                  <span className="med-verse-chars">
                    {Array.from(text).map((ch, idx) => {
                      const colorId = paintedChars[`${verse}:${idx}`];
                      const colorObj = colorId ? HL_COLORS.find((c) => c.id === colorId) : null;
                      return (
                        <span
                          key={idx}
                          data-med-char={`${verse}:${idx}`}
                          className={`med-char ${colorObj ? 'painted' : ''}`}
                          style={
                            colorObj
                              ? { backgroundColor: colorObj.bg || activeColorBg }
                              : undefined
                          }
                        >
                          {ch}
                        </span>
                      );
                    })}
                  </span>
                </p>
                {english && (
                  <p
                    style={{
                      fontSize: '0.84em',
                      color: 'var(--text-secondary)',
                      margin: '4px 0 0 26px',
                      lineHeight: 1.55,
                      fontFamily: 'Georgia, serif',
                    }}
                  >
                    {english}
                  </p>
                )}
              </div>
            ))}
          </div>

          <div className="med-progress-row">
            <div className="med-progress-track">
              <div className="med-progress-fill" style={{ width: `${highlightPct}%` }} />
            </div>
            <span className="med-progress-label">
              {highlightPct >= 85 ? '말씀 묵상 완료 ✨' : `형광펜 묵상 ${highlightPct}%`}
            </span>
          </div>

          {highlightedPhrases.length > 0 && (
            <div className="med-captured-box">
              <div className="med-captured-label">마음에 새긴 말씀</div>
              <div className="med-captured-text">“{highlightedPhrases.slice(0, 3).join(' · ')}”</div>
            </div>
          )}

          <div className="meditation-nav-footer">
            <button type="button" className="btn-secondary" onClick={handleReturnToPrepScreen}>
              <ArrowLeft size={15} /> 준비 화면
            </button>
            <button
              id="med-next-interpretation-btn"
              type="button"
              className="btn-primary"
              onClick={handleProceedToInterpretation}
            >
              말씀을 다 읽었습니다 · 해석 보기
              <ArrowRight size={16} />
            </button>
          </div>

          {/* Full-Screen Passage Highlighter Window */}
          {hlFullscreen && (
            <div
              id="med-highlighter-fullscreen-modal"
              className="med-hl-fs-overlay"
              role="dialog"
              aria-modal="true"
              aria-label={`${passageRef} 전체 화면 형광펜 묵상`}
            >
              <div className="med-hl-fs-header">
                <div className="med-hl-fs-title-wrap">
                  <Highlighter size={16} style={{ color: 'var(--accent)', flexShrink: 0 }} />
                  <h3 className="med-hl-fs-title">{passageRef}</h3>
                  <span className="med-hl-fs-pct">{highlightPct}%</span>
                </div>
                <button
                  id="med-hl-fs-close-btn"
                  type="button"
                  className="btn-secondary"
                  style={{ padding: '6px 11px', fontSize: 12.5, flexShrink: 0 }}
                  onClick={closeHighlighterFullscreen}
                >
                  <X size={14} /> 닫기
                </button>
              </div>

              <div className="med-hl-fs-tools">
                <div className="med-hl-tools-row">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    {HL_COLORS.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        className={`med-hl-swatch ${!eraserMode && hlColor === c.id ? 'active' : ''}`}
                        style={{ backgroundColor: c.swatch }}
                        title={`${c.label} 형광펜`}
                        aria-label={`${c.label} 형광펜`}
                        onClick={() => {
                          setEraserMode(false);
                          setHlColor(c.id);
                        }}
                      />
                    ))}
                    <button
                      type="button"
                      className={`pill-btn ${eraserMode ? 'active' : ''}`}
                      style={{ padding: '4px 10px', fontSize: 12 }}
                      onClick={() => setEraserMode((v) => !v)}
                    >
                      <Eraser size={13} /> 지우개
                    </button>
                  </div>
                  <button
                    type="button"
                    className="btn-ghost"
                    style={{ fontSize: 12, padding: '4px 8px' }}
                    onClick={() => setPaintedChars({})}
                  >
                    <RotateCcw size={12} /> 초기화
                  </button>
                </div>
                <div className="med-hl-fs-tip">
                  <Hand size={12} style={{ color: 'var(--accent)', flexShrink: 0 }} />
                  <span>한 손가락·S펜: 형광펜 칠하기 · 두 손가락 드래그: 위/아래 스크롤</span>
                </div>
              </div>

              <div ref={hlFullscreenScrollRef} className="med-hl-fs-body">
                <div
                  id="meditation-scripture-fullscreen-surface"
                  className="med-hl-fs-surface font-serif"
                  onPointerDown={handleScripturePointerDown}
                  onPointerMove={handleScripturePointerMove}
                  onPointerUp={handleScripturePointerUp}
                  onPointerCancel={handleScripturePointerUp}
                  onPointerLeave={handleScripturePointerUp}
                >
                  {verses.map(({ verse, text }) => (
                    <p key={verse} className="med-scripture-verse">
                      <span className="med-verse-num">{verse}</span>
                      <span className="med-verse-chars">
                        {Array.from(text).map((ch, idx) => {
                          const colorId = paintedChars[`${verse}:${idx}`];
                          const colorObj = colorId
                            ? HL_COLORS.find((c) => c.id === colorId)
                            : null;
                          return (
                            <span
                              key={idx}
                              data-med-char={`${verse}:${idx}`}
                              className={`med-char ${colorObj ? 'painted' : ''}`}
                              style={
                                colorObj
                                  ? { backgroundColor: colorObj.bg || activeColorBg }
                                  : undefined
                              }
                            >
                              {ch}
                            </span>
                          );
                        })}
                      </span>
                    </p>
                  ))}
                </div>
              </div>

              <div className="med-hl-fs-footer">
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ fontSize: 13 }}
                  onClick={closeHighlighterFullscreen}
                >
                  <Hand size={14} /> 스크롤 모드로 닫기
                </button>
                <button
                  type="button"
                  className="btn-primary"
                  style={{ fontSize: 13 }}
                  onClick={() => {
                    setHlFullscreen(false);
                    setHlModeActive(false);
                    handleProceedToInterpretation();
                  }}
                >
                  해석 보기
                  <ArrowRight size={15} />
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* STEP 2: Interpretation */}
      {step === 2 && (
        <section className="meditation-stage-card">
          <div className="meditation-stage-head">
            <div>
              <div className="meditation-kicker">STEP 2 · 말씀 속 하나님의 뜻</div>
              <h3 className="meditation-stage-title">{passage.title}</h3>
            </div>
            <span className="med-ref-chip">{passageRef}</span>
          </div>

          {interpLoading ? (
            <div className="med-loading-box">
              <Loader2 size={24} className="spin" style={{ color: 'var(--accent)' }} />
              <span>말씀 속에 담긴 하나님의 뜻을 정리하고 있습니다...</span>
            </div>
          ) : (
            <div className="med-content-stack">
              <div className="med-insight-card">
                <div className="med-insight-title">말씀의 배경과 핵심 의미</div>
                <p className="med-insight-body">{interpretation?.context || passage.context}</p>
              </div>

              <div className="med-insight-card highlight">
                <div className="med-insight-title">
                  <Sparkles size={15} style={{ color: 'var(--accent)' }} />이 말씀에서 발견하는 하나님의 뜻
                </div>
                <p className="med-insight-body">{interpretation?.godsWill || passage.godsWill}</p>
              </div>

              {(interpretation?.highlightInsight || highlightedText) && (
                <div className="med-insight-card subtle">
                  <div className="med-insight-title">
                    <Highlighter size={14} style={{ color: 'var(--accent)' }} />
                    내 마음에 머문 구절
                  </div>
                  {highlightedText && (
                    <div className="med-quote-line">
                      “{highlightedText.slice(0, 90)}
                      {highlightedText.length > 90 ? '…' : ''}”
                    </div>
                  )}
                  <p className="med-insight-body">
                    {interpretation?.highlightInsight ||
                      '오늘 손끝으로 표시한 이 구절을 통해 주님께서 당신의 하루를 친히 어루만지고 계십니다.'}
                  </p>
                </div>
              )}
            </div>
          )}

          <div className="meditation-nav-footer">
            <button type="button" className="btn-secondary" onClick={() => setStep(1)}>
              <ArrowLeft size={15} /> 말씀 다시 보기
            </button>
            <button
              id="med-next-question-btn"
              type="button"
              className="btn-primary"
              disabled={interpLoading}
              onClick={() => setStep(3)}
            >
              삶에 적용할 질문으로
              <ArrowRight size={16} />
            </button>
          </div>
        </section>
      )}

      {/* STEP 3: Questions + Voice/Text Confession */}
      {step === 3 && (
        <section className="meditation-stage-card">
          <div className="meditation-stage-head">
            <div>
              <div className="meditation-kicker">STEP 3 · 내 삶에 적용할 질문 &amp; 고백</div>
              <h3 className="meditation-stage-title">오늘 주님께 마음을 나눠 보세요</h3>
            </div>
            <span className="med-ref-chip">{passageRef}</span>
          </div>

          <div className="med-question-list">
            {(interpretation?.questions || passage.questions).map((q, idx) => (
              <div key={idx} className="med-question-item">
                <span className="med-question-num">Q{idx + 1}</span>
                <span>{q}</span>
              </div>
            ))}
          </div>

          <div className="med-confession-box">
            <div className="med-confession-head">
              <div>
                <div className="med-insight-title" style={{ marginBottom: 2 }}>
                  내 삶 고백하고 나누기 <span className="med-optional-tag">선택</span>
                </div>
                <p style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                  음성으로 편하게 고백하거나 글로 적으시면, 그 내용을 반영해 맞춤 적용 가이드와 기도문을 만들어 드립니다. (모든 고백은 내 기기에만 저장됩니다)
                </p>
              </div>
              <button
                id="med-voice-confess-btn"
                type="button"
                className={`med-voice-btn ${voiceListening ? 'listening' : ''}`}
                onClick={handleStartVoiceConfession}
              >
                {voiceListening ? <MicOff size={17} /> : <Mic size={17} />}
                <span>{voiceListening ? '음성 고백 멈춤' : '음성으로 고백하기'}</span>
              </button>
            </div>

            {voiceListening && (
              <div className="med-voice-live-banner">
                <span className="med-live-dot" />
                <span>
                  {interimVoice
                    ? `듣고 있습니다: “${interimVoice}”`
                    : '조용히 듣고 있습니다... 마음속 이야기를 편하게 말씀해 주세요.'}
                </span>
              </div>
            )}

            <textarea
              id="med-confession-textarea"
              className="med-confession-textarea"
              rows={4}
              value={confession}
              onChange={(e) => updateConfessionState(e.target.value)}
              placeholder="예: 요즘 직장 일과 가족 문제로 마음이 조급하고 불안합니다. 오늘 말씀처럼 주님께 맡기고 평안을 찾고 싶어요... (비워두고 바로 넘어가셔도 됩니다)"
            />
          </div>

          <div className="meditation-nav-footer">
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                stopVoiceConfession();
                setStep(2);
              }}
            >
              <ArrowLeft size={15} /> 해석 보기
            </button>
            <button
              id="med-next-guide-btn"
              type="button"
              className="btn-primary"
              onClick={handleProceedToGuidance}
            >
              {effectiveConfession ? '고백 바탕 적용 가이드 받기' : '말씀 적용 가이드 보기'}
              <ArrowRight size={16} />
            </button>
          </div>
        </section>
      )}

      {/* STEP 4: Personalized Life Application Guide */}
      {step === 4 && (
        <section className="meditation-stage-card">
          <div className="meditation-stage-head">
            <div>
              <div className="meditation-kicker">STEP 4 · 내 삶을 위한 적용 가이드</div>
              <h3 className="meditation-stage-title">오늘 일상에서 이렇게 살아 보세요</h3>
            </div>
            <span className="med-ref-chip">{passageRef}</span>
          </div>

          {guideLoading ? (
            <div className="med-loading-box">
              <Loader2 size={24} className="spin" style={{ color: 'var(--accent)' }} />
              <span>나누어 주신 고백과 말씀을 바탕으로 적용 가이드를 준비하고 있습니다...</span>
            </div>
          ) : (
            <div className="med-content-stack">
              {appliedConfessionText && (
                <div className="med-captured-box">
                  <div className="med-captured-label">나눈 음성·글 고백이 반영되었습니다</div>
                  <div className="med-captured-text">
                    “{appliedConfessionText.slice(0, 120)}
                    {appliedConfessionText.length > 120 ? '…' : ''}”
                  </div>
                </div>
              )}

              <div className="med-insight-card highlight">
                <div className="med-insight-title">
                  <Heart size={15} style={{ color: 'var(--accent)' }} />
                  주님의 따뜻한 응답
                </div>
                <p className="med-insight-body">{guidance?.empathy}</p>
              </div>

              <div className="med-insight-card">
                <div className="med-insight-title">오늘 삶에서 실천해 볼 작은 걸음</div>
                <ol className="med-action-list">
                  {(guidance?.actionSteps || passage.actionSteps).map((act, idx) => (
                    <li key={idx}>
                      <span className="med-action-badge">{idx + 1}</span>
                      <span>{act}</span>
                    </li>
                  ))}
                </ol>
              </div>

              <div className="med-anchor-card">
                <span className="med-anchor-label">오늘 하루 마음에 품을 한 문장</span>
                <strong className="med-anchor-sentence font-serif">
                  “{guidance?.anchorSentence || passage.anchorSentence}”
                </strong>
              </div>
            </div>
          )}

          <div className="meditation-nav-footer">
            <button type="button" className="btn-secondary" onClick={() => setStep(3)}>
              <ArrowLeft size={15} /> 고백 수정
            </button>
            <button
              id="med-next-prayer-btn"
              type="button"
              className="btn-primary"
              disabled={guideLoading}
              onClick={() => setStep(5)}
            >
              오늘의 적용 기도문으로
              <ArrowRight size={16} />
            </button>
          </div>
        </section>
      )}

      {/* STEP 5: Application Prayer + Together Sharing */}
      {step === 5 && (
        <section className="meditation-stage-card meditation-prayer-stage">
          <div className="meditation-stage-head">
            <div>
              <div className="meditation-kicker">STEP 5 · 오늘의 적용 기도문 &amp; 함께 나눔</div>
              <h3 className="meditation-stage-title">말씀을 삶으로 살아내는 기도</h3>
            </div>
            <span className="med-ref-chip">{passageRef}</span>
          </div>

          {appliedConfessionText && (
            <div className="med-captured-box" style={{ marginBottom: 14 }}>
              <div className="med-captured-label">나눈 고백이 기도문에 반영되었습니다</div>
              <div className="med-captured-text">
                “{appliedConfessionText.slice(0, 120)}
                {appliedConfessionText.length > 120 ? '…' : ''}”
              </div>
            </div>
          )}

          <div className="med-prayer-paper font-serif">
            {(guidance?.prayer || passage.prayer).split('\n').map((line, i) =>
              line.trim() ? (
                <p key={i} className="med-prayer-para">
                  {line}
                </p>
              ) : null
            )}
          </div>

          {/* Group Reflection Sharing Box */}
          <div className="med-qt-panel" style={{ marginTop: 14, marginBottom: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontWeight: 700, fontSize: 13.5 }}>
                <Users size={15} style={{ color: 'var(--accent)' }} />
                <span>다른 사람과 묵상 나누기</span>
              </div>
              <button
                id="med-share-reflection-btn"
                type="button"
                className="btn-primary"
                style={{ padding: '7px 13px', fontSize: 13 }}
                onClick={handleShareGroupReflection}
              >
                <Share2 size={14} /> 나눔 공유·복사
              </button>
            </div>
            {appliedConfessionText && (
              <label
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: 12.5,
                  color: 'var(--text-secondary)',
                  marginTop: 8,
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={includeConfessionInShare}
                  onChange={(e) => setIncludeConfessionInShare(e.target.checked)}
                />
                나의 고백 내용도 나눔 글에 함께 포함하기 (개인적인 내용이면 체크 해제 유지)
              </label>
            )}
          </div>

          <div className="med-prayer-actions">
            <button
              id="med-save-journal-btn"
              type="button"
              className="btn-primary"
              onClick={handleSaveToJournal}
            >
              {savedEntryId ? <Check size={16} /> : <Heart size={16} />}
              {savedEntryId ? '묵상 노트에 저장됨' : '오늘의 묵상·기도 저장'}
            </button>
            <button type="button" className="btn-secondary" onClick={handleCopyPrayer}>
              {copiedPrayer ? <Check size={15} /> : <Copy size={15} />}
              {copiedPrayer ? '복사됨' : '기도문 복사'}
            </button>
          </div>

          <div className="meditation-nav-footer">
            <button type="button" className="btn-secondary" onClick={() => setStep(4)}>
              <ArrowLeft size={15} /> 적용 가이드
            </button>
            <button
              id="med-finish-btn"
              type="button"
              className="btn-secondary"
              style={{ borderColor: 'var(--accent)', color: 'var(--accent)', fontWeight: 700 }}
              onClick={handleFinishMeditation}
            >
              아멘 · 묵상 마치기
            </button>
          </div>
        </section>
      )}

      {/* Saved Meditation Journal History */}
      {journal.length > 0 && (
        <section className="med-journal-section">
          <button
            type="button"
            className="med-journal-toggle"
            onClick={() => setJournalOpen((o) => !o)}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <History size={16} style={{ color: 'var(--accent)' }} />
              <strong>나의 묵상 노트 ({journal.length})</strong>
            </span>
            <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
              {journalOpen ? '접기' : '지난 묵상 보기'}
            </span>
          </button>

          {journalOpen && (
            <div className="med-journal-list">
              {journal.map((item) => {
                const expanded = expandedJournalId === item.id;
                return (
                  <div key={item.id} className="med-journal-card">
                    <div
                      className="med-journal-card-head"
                      onClick={() => setExpandedJournalId(expanded ? '' : item.id)}
                    >
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 14 }}>
                          {item.passageRef} · {item.theme}
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                          {item.dateLabel}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label="묵상 기록 삭제"
                        style={{ width: 28, height: 28 }}
                        onClick={(e) => {
                          e.stopPropagation();
                          setJournal(deleteMeditationJournalEntry('default', item.id));
                        }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                    {expanded && (
                      <div className="med-journal-card-body">
                        {item.highlightedText && (
                          <div className="med-journal-block">
                            <strong>마음에 새긴 말씀:</strong> “{item.highlightedText}”
                          </div>
                        )}
                        {item.confession && (
                          <div className="med-journal-block">
                            <strong>나의 고백:</strong> {item.confession}
                          </div>
                        )}
                        {item.anchorSentence && (
                          <div className="med-journal-block">
                            <strong>오늘의 한 문장:</strong> “{item.anchorSentence}”
                          </div>
                        )}
                        <div className="med-journal-block" style={{ whiteSpace: 'pre-wrap' }}>
                          <strong>기도문:</strong>
                          {'\n'}
                          {item.prayer}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
