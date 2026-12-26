import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  Copy,
  Eraser,
  FileUp,
  Heart,
  Highlighter,
  History,
  Loader2,
  Mic,
  MicOff,
  Music2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  loadSavedMeditationBgmId,
  MEDITATION_BGM_TRACKS,
  MeditationAudioEngine,
  saveMeditationBgmId,
} from '../utils/meditationAudio';
import {
  deleteMeditationJournalEntry,
  extractPassageVerses,
  formatPassageRef,
  generateMeditationGuidanceAndPrayer,
  generateMeditationInterpretation,
  getTodayMeditationPassage,
  loadMeditationJournal,
  saveMeditationJournalEntry,
} from '../utils/meditationEngine';
import { OfflineFollowSttSession } from '../utils/offlineFollowStt';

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

export default function TodayMeditationFlow({
  bibleData,
  activeTranslationName,
  geminiConfig,
  activeProfileId = 'default',
  onJumpToVerse,
  onOpenConnectModal,
  onNotify,
  onMeditationActiveChange,
}) {
  const [passageOffset, setPassageOffset] = useState(0);
  const [step, setStep] = useState(0); // 0: intro, 1: read+highlight, 2: God's will, 3: questions+voice, 4: guide, 5: prayer
  const [bgmTrack, setBgmTrack] = useState(() => loadSavedMeditationBgmId());
  const [bgmVolume, setBgmVolume] = useState(0.32);
  const [bgmPlaying, setBgmPlaying] = useState(false);
  const [bgmLoading, setBgmLoading] = useState(false);
  const [previewTrackId, setPreviewTrackId] = useState('');
  const [customAudioName, setCustomAudioName] = useState('');
  const customFileInputRef = useRef(null);

  // Step 1: Finger-drag highlighter state
  const [hlColor, setHlColor] = useState('amber');
  const [eraserMode, setEraserMode] = useState(false);
  const [paintedChars, setPaintedChars] = useState({}); // { "verse:charIdx": colorId }
  const dragActiveRef = useRef(false);
  const lastDragPosRef = useRef(null); // { verse, idx }

  // Step 2: Interpretation
  const [interpLoading, setInterpLoading] = useState(false);
  const [interpretation, setInterpretation] = useState(null);

  // Step 3: Voice / text confession
  const [confession, setConfession] = useState('');
  const [interimVoice, setInterimVoice] = useState('');
  const [voiceListening, setVoiceListening] = useState(false);
  const speechRecRef = useRef(null);
  const offlineSttRef = useRef(null);
  const voiceWantedRef = useRef(false);

  // Step 4 & 5: Guidance & Prayer
  const [guideLoading, setGuideLoading] = useState(false);
  const [guidance, setGuidance] = useState(null);
  const [savedEntryId, setSavedEntryId] = useState('');
  const [copiedPrayer, setCopiedPrayer] = useState(false);

  // Journal history
  const [journal, setJournal] = useState(() => loadMeditationJournal(activeProfileId));
  const [journalOpen, setJournalOpen] = useState(false);
  const [expandedJournalId, setExpandedJournalId] = useState('');

  // Audio engine instance
  const audioRef = useRef(null);

  const [todayLabel] = useState(() =>
    new Intl.DateTimeFormat('ko-KR', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      weekday: 'long',
    }).format(new Date())
  );

  const passage = useMemo(() => getTodayMeditationPassage(passageOffset), [passageOffset]);
  const passageRef = useMemo(() => formatPassageRef(passage), [passage]);
  const verses = useMemo(() => extractPassageVerses(bibleData, passage), [bibleData, passage]);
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

  // Keep Screen Wake Lock active while user is inside steps 1..5
  useEffect(() => {
    onMeditationActiveChange?.(step > 0);
    return () => {
      onMeditationActiveChange?.(false);
    };
  }, [step, onMeditationActiveChange]);

  // Cleanup audio and voice recognition cleanly on unmount
  const stopVoiceConfession = useCallback(() => {
    voiceWantedRef.current = false;
    setVoiceListening(false);
    setInterimVoice('');
    audioRef.current?.setDucked(false);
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
    if (offlineSttRef.current) {
      try {
        offlineSttRef.current.stop();
      } catch {
        // Ignore
      }
      offlineSttRef.current = null;
    }
  }, []);

  useEffect(
    () => () => {
      stopVoiceConfession();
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
    (trackId) => {
      const eng = ensureAudioEngine();
      if (trackId === 'none') {
        eng.fadeOutAndStop();
        setBgmPlaying(false);
        setBgmLoading(false);
        setPreviewTrackId('');
        return;
      }
      setBgmPlaying(true);
      eng.start(trackId, bgmVolume, {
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
    [bgmVolume, ensureAudioEngine, onNotify]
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
    (ev) => {
      const file = ev.target.files?.[0];
      ev.target.value = '';
      if (!file) return;
      const eng = ensureAudioEngine();
      const meta = eng.setCustomAudioFile(file);
      if (!meta) return;
      setCustomAudioName(meta.name);
      setBgmTrack('custom');
      setPreviewTrackId('custom');
      startTrackWithCallbacks('custom');
      onNotify?.(`내 음악 "${meta.name}"을 배경음악으로 선택했습니다.`);
    },
    [ensureAudioEngine, startTrackWithCallbacks, onNotify]
  );

  const handleToggleBgmPlay = useCallback(() => {
    if (bgmTrack === 'none') {
      setBgmTrack('impromptu-1');
      saveMeditationBgmId('impromptu-1');
      startTrackWithCallbacks('impromptu-1');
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

  // Begin guided meditation (keeps preview track flowing seamlessly if already playing!)
  const handleStartMeditation = () => {
    setPaintedChars({});
    setInterpretation(null);
    setGuidance(null);
    setConfession('');
    setInterimVoice('');
    setSavedEntryId('');
    setStep(1);
    if (bgmTrack === 'none') {
      audioRef.current?.fadeOutAndStop();
      setBgmPlaying(false);
      setPreviewTrackId('');
      return;
    }
    if (bgmPlaying && previewTrackId === bgmTrack) {
      // Already smoothly playing from preview — keep continuous without restarting!
      setPreviewTrackId('');
      return;
    }
    setPreviewTrackId('');
    startTrackWithCallbacks(bgmTrack);
  };

  const handleSwitchPassage = () => {
    stopVoiceConfession();
    setPassageOffset((o) => o + 1);
    setPaintedChars({});
    setInterpretation(null);
    setGuidance(null);
    setConfession('');
    setSavedEntryId('');
    if (step > 1) setStep(1);
  };

  // Finger-drag continuous character highlighter (bridges fast-swipe gaps on same verse!)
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
    if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
    dragActiveRef.current = true;
    lastDragPosRef.current = null;
    paintAtPoint(e.clientX, e.clientY);
  };

  const handleScripturePointerMove = (e) => {
    if (!dragActiveRef.current) return;
    paintAtPoint(e.clientX, e.clientY);
  };

  const handleScripturePointerUp = () => {
    dragActiveRef.current = false;
    lastDragPosRef.current = null;
  };

  // Step 1 -> Step 2: Generate interpretation revealing God's will
  const handleProceedToInterpretation = async () => {
    setStep(2);
    setInterpLoading(true);
    try {
      const result = await generateMeditationInterpretation({
        apiKey: geminiConfig?.apiKey || '',
        model: geminiConfig?.model || 'gemini-3.5-flash-lite',
        passage,
        passageText,
        highlightedText,
      });
      setInterpretation(result);
    } finally {
      setInterpLoading(false);
    }
  };

  // Step 3: Voice confession (online SpeechRecognition with offline Whisper fallback!)
  const handleStartVoiceConfession = () => {
    if (voiceListening) {
      stopVoiceConfession();
      return;
    }

    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    voiceWantedRef.current = true;
    setVoiceListening(true);
    setInterimVoice('');
    audioRef.current?.setDucked(true);

    const startOfflineWhisperConfession = () => {
      const session = new OfflineFollowSttSession({
        onTranscript: (deltaText) => {
          if (!voiceWantedRef.current || !deltaText) return;
          setConfession((prev) => (prev ? `${prev.trim()} ${deltaText}` : deltaText));
        },
        onStatus: (st) => {
          if (st === 'ready') {
            onNotify?.('오프라인 음성 고백 듣는 중... 편하게 마음을 나눠주세요.');
          }
        },
        onError: () => {},
      });
      offlineSttRef.current = session;
      session.start().catch((err) => {
        stopVoiceConfession();
        onNotify?.(err?.message || '오프라인 음성 고백을 시작할 수 없습니다.');
      });
    };

    if (isOffline || !SpeechRec) {
      startOfflineWhisperConfession();
      return;
    }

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
            setConfession((prev) => (prev ? `${prev.trim()} ${add}` : add));
          }
          setInterimVoice(interim.trim());
        };

        rec.onerror = (ev) => {
          if (!voiceWantedRef.current) return;
          if (ev?.error === 'not-allowed' || ev?.error === 'service-not-allowed') {
            stopVoiceConfession();
            onNotify?.('마이크 권한이 필요합니다. 브라우저 권한을 허용해 주세요.');
          } else if (ev?.error === 'network') {
            speechRecRef.current = null;
            startOfflineWhisperConfession();
          }
        };

        rec.onend = () => {
          setInterimVoice('');
          if (voiceWantedRef.current && !offlineSttRef.current) {
            setTimeout(() => {
              if (voiceWantedRef.current && !offlineSttRef.current) {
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

  // Step 3 -> Step 4: Generate personalized life-application guide + application prayer
  const handleProceedToGuidance = async () => {
    stopVoiceConfession();
    setStep(4);
    setGuideLoading(true);
    try {
      const result = await generateMeditationGuidanceAndPrayer({
        apiKey: geminiConfig?.apiKey || '',
        model: geminiConfig?.model || 'gemini-3.5-flash-lite',
        passage,
        passageText,
        highlightedText,
        questions: interpretation?.questions || passage.questions,
        confession: confession.trim(),
      });
      setGuidance(result);
    } finally {
      setGuideLoading(false);
    }
  };

  const handleSaveToJournal = () => {
    const entryId = savedEntryId || `med_${Date.now()}`;
    const entry = {
      id: entryId,
      dateLabel: todayLabel,
      createdAt: Date.now(),
      passageRef,
      theme: passage.theme,
      highlightedText,
      confession: confession.trim(),
      empathy: guidance?.empathy || '',
      actionSteps: guidance?.actionSteps || passage.actionSteps,
      anchorSentence: guidance?.anchorSentence || passage.anchorSentence,
      prayer: guidance?.prayer || passage.prayer,
    };
    const updated = saveMeditationJournalEntry(activeProfileId, entry);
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

  const handleFinishMeditation = () => {
    stopVoiceConfession();
    audioRef.current?.fadeOutAndStop();
    setBgmPlaying(false);
    setStep(0);
    onNotify?.('오늘의 묵상을 마쳤습니다. 주님의 평안이 하루 종일 함께하시길 축복합니다.');
  };

  const activeColorBg = (HL_COLORS.find((c) => c.id === hlColor) || HL_COLORS[0]).bg;

  return (
    <div className="meditation-root">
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
              {customAudioName && (
                <option value="custom">🎵 내 음악: {customAudioName}</option>
              )}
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

      {/* STEP 0: Welcome / BGM Setup & Start */}
      {step === 0 && (
        <section className="meditation-hero-card">
          <div className="meditation-hero-top">
            <span className="daily-badge">
              <Sparkles size={13} />
              오늘의 묵상 · {passage.theme}
            </span>
            <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>{todayLabel}</span>
          </div>

          <h2 className="meditation-hero-title">{passage.title}</h2>
          <div className="meditation-hero-ref">
            <span>{passageRef}</span>
            <span style={{ opacity: 0.55 }}>·</span>
            <span>{activeTranslationName}</span>
            <button
              type="button"
              className="btn-ghost"
              style={{ fontSize: 12, padding: '3px 8px', marginLeft: 4 }}
              onClick={handleSwitchPassage}
            >
              <RefreshCw size={12} /> 다른 말씀
            </button>
          </div>

          {verses.length === 0 ? (
            <div className="meditation-empty-box">
              <p style={{ marginBottom: 12 }}>
                오늘의 묵상 말씀을 본문 그대로 표시하려면 먼저 개역개정 성경을 연결해 주세요.
              </p>
              <button
                type="button"
                className="btn-primary"
                onClick={() => onOpenConnectModal('github')}
              >
                <FileUp size={16} /> 개역개정 성경 연결하기
              </button>
            </div>
          ) : (
            <>
              {/* Free Real Music BGM selector with 1-tap preview & custom file option */}
              <div className="meditation-bgm-picker">
                <div className="meditation-bgm-picker-head">
                  <div className="meditation-section-label" style={{ marginBottom: 0 }}>
                    <Music2 size={14} style={{ color: 'var(--accent)' }} />
                    <span>묵상 무료 배경음악 선택 (▶ 미리듣기 가능)</span>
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
                    <FileUp size={12} /> 내 기기 음악
                  </button>
                  <input
                    ref={customFileInputRef}
                    type="file"
                    accept="audio/*"
                    style={{ display: 'none' }}
                    onChange={handlePickCustomAudioFile}
                  />
                </div>

                {customAudioName && (
                  <div
                    role="button"
                    tabIndex={0}
                    className={`med-bgm-card med-bgm-custom-row ${bgmTrack === 'custom' ? 'selected' : ''}`}
                    onClick={() => handleSelectBgmTrack('custom')}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') handleSelectBgmTrack('custom');
                    }}
                  >
                    <div className="med-bgm-card-top">
                      <span className="med-bgm-icon">🎵</span>
                      <span className="med-bgm-name" style={{ flex: 1 }}>
                        내 음악: {customAudioName}
                      </span>
                      <button
                        type="button"
                        className={`med-bgm-preview-btn ${previewTrackId === 'custom' && bgmPlaying ? 'playing' : ''}`}
                        aria-label="내 음악 미리듣기"
                        onClick={(e) => handlePreviewTrack('custom', e)}
                      >
                        {previewTrackId === 'custom' && bgmPlaying ? (
                          <Pause size={12} />
                        ) : (
                          <Play size={12} />
                        )}
                      </button>
                    </div>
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
                          {track.duration && (
                            <span className="med-bgm-dur">{track.duration}</span>
                          )}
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
                  무료 연주곡: Kevin MacLeod (incompetech.com) · CC BY 4.0 · 오프라인에서는 내장 예배음으로 자동 전환됩니다.
                </div>
              </div>

              <div className="meditation-flow-preview">
                <span>1. 손가락 형광펜 말씀 읽기</span>
                <span>→</span>
                <span>2. 하나님의 뜻 해석</span>
                <span>→</span>
                <span>3. 질문 &amp; 음성 고백</span>
                <span>→</span>
                <span>4. 삶 적용 가이드</span>
                <span>→</span>
                <span>5. 적용 기도문</span>
              </div>

              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 18 }}>
                <button
                  id="start-meditation-btn"
                  type="button"
                  className="btn-primary meditation-start-cta"
                  onClick={handleStartMeditation}
                >
                  <Play size={17} />
                  오늘의 묵상 시작하기
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => onJumpToVerse(passage.bookId, passage.chapter, passage.startVerse)}
                >
                  <BookOpen size={15} /> 본문 전체 보기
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
              <div className="meditation-kicker">STEP 1 · 말씀 따라 읽기</div>
              <h3 className="meditation-stage-title">{passageRef}</h3>
            </div>
            <button
              type="button"
              className="btn-ghost"
              style={{ fontSize: 12.5 }}
              onClick={handleSwitchPassage}
            >
              <RefreshCw size={13} /> 다른 말씀
            </button>
          </div>

          <p className="meditation-hint">
            <Highlighter size={14} style={{ color: 'var(--accent)', flexShrink: 0 }} />
            <span>
              손가락(또는 S펜)으로 말씀을 천천히 드래그하며 읽어 보세요. 손끝을 따라 형광펜처럼 부드럽게 칠해집니다.
            </span>
          </p>

          {/* Highlighter color & eraser controls */}
          <div className="med-hl-toolbar">
            <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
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

          {/* Interactive Finger-Drag Scripture Surface */}
          <div
            id="meditation-scripture-surface"
            className="med-scripture-surface font-serif"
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
            ))}
          </div>

          {/* Live reading/highlight progress bar */}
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
            <button type="button" className="btn-secondary" onClick={handleFinishMeditation}>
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
        </section>
      )}

      {/* STEP 2: Interpretation — Discovering God's Will */}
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
              <span>말씀 속에 담긴 하나님의 뜻을 깊이 정리하고 있습니다...</span>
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

      {/* STEP 3: Life Application Questions + Optional Voice Confession */}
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

          {/* Optional Voice Confession / Sharing */}
          <div className="med-confession-box">
            <div className="med-confession-head">
              <div>
                <div className="med-insight-title" style={{ marginBottom: 2 }}>
                  내 삶 고백하고 나누기 <span className="med-optional-tag">선택</span>
                </div>
                <p style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                  음성으로 편하게 고백하거나 글로 적으시면, 그 내용을 바탕으로 맞춤 적용 가이드와 기도문을 만들어 드립니다.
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
              onChange={(e) => setConfession(e.target.value)}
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
              {confession.trim() ? '고백 바탕 적용 가이드 받기' : '말씀 적용 가이드 보기'}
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
              <span>나누어 주신 고백과 말씀을 바탕으로 삶의 적용 가이드를 준비하고 있습니다...</span>
            </div>
          ) : (
            <div className="med-content-stack">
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

      {/* STEP 5: Personalized Application Prayer */}
      {step === 5 && (
        <section className="meditation-stage-card meditation-prayer-stage">
          <div className="meditation-stage-head">
            <div>
              <div className="meditation-kicker">STEP 5 · 오늘의 적용 기도문</div>
              <h3 className="meditation-stage-title">말씀을 삶으로 살아내는 기도</h3>
            </div>
            <span className="med-ref-chip">{passageRef}</span>
          </div>

          <div className="med-prayer-paper font-serif">
            {(guidance?.prayer || passage.prayer).split('\n').map((line, i) =>
              line.trim() ? (
                <p key={i} className="med-prayer-para">
                  {line}
                </p>
              ) : null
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
                          setJournal(deleteMeditationJournalEntry(activeProfileId, item.id));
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
