import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Cpu,
  ExternalLink,
  FileImage,
  Loader2,
  Mic,
  MicOff,
  Music,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Volume2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { PUBLIC_HYMNS } from '../data/publicHymns';
import { formatVerseRef } from '../data/booksMeta';
import {
  identifyPraiseFromAudioWithGemini,
  identifyPraiseWithAudD,
  identifyPraiseWithGemini,
  loadAudDToken,
  matchPraiseLocally,
  preparePraiseAudioBuffers,
  saveAudDToken,
} from '../utils/hymnRecognizer';
import {
  checkOnDeviceWhisperCached,
  detectOnDeviceAiCapabilities,
  getOnDeviceWorkerStatus,
  identifyPraiseWithChromeNano,
  loadOnDeviceAiEnabled,
  requestPersistentModelStorage,
  saveOnDeviceAiEnabled,
  terminateOnDeviceWhisper,
  transcribePraiseOnDevice,
  warmupOnDeviceWhisper,
} from '../utils/onDevicePraiseAi';
import {
  estimateIntroBytes,
  extractChromaSignature,
  matchIntroLocally,
} from '../utils/introFingerprint';
import SheetMusicSvg from './SheetMusicSvg';

const INTRO_LEARN_SECONDS = 6;

function IntroFingerprintRecorder({ introPrint, onSaveIntro, onNotify }) {
  const [recording, setRecording] = useState(false);
  const [secLeft, setSecLeft] = useState(INTRO_LEARN_SECONDS);
  const [processing, setProcessing] = useState(false);
  const recorderRef = useRef(null);
  const streamRef = useRef(null);
  const timerRef = useRef(null);
  const autoStopRef = useRef(null);
  const chunksRef = useRef([]);
  const canceledRef = useRef(false);

  const cleanup = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (autoStopRef.current) {
      clearTimeout(autoStopRef.current);
      autoStopRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // Ignore stop error
        }
      });
      streamRef.current = null;
    }
  }, []);

  useEffect(
    () => () => {
      canceledRef.current = true;
      try {
        if (recorderRef.current && recorderRef.current.state !== 'inactive') {
          recorderRef.current.stop();
        }
      } catch {
        // Ignore
      }
      cleanup();
    },
    [cleanup]
  );

  const stopCapture = (cancel = false) => {
    canceledRef.current = cancel;
    const mr = recorderRef.current;
    if (mr && mr.state !== 'inactive') {
      try {
        mr.stop();
      } catch {
        cleanup();
      }
    } else {
      cleanup();
    }
    recorderRef.current = null;
    setRecording(false);
  };

  const startCapture = async () => {
    if (!navigator?.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      onNotify?.('현재 브라우저에서 오디오 녹음을 지원하지 않습니다.');
      return;
    }
    canceledRef.current = false;
    chunksRef.current = [];
    setSecLeft(INTRO_LEARN_SECONDS);

    let stream = null;
    try {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
        });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      }
    } catch {
      onNotify?.('마이크 권한을 허용한 뒤 전주 지문을 녹음해 주세요.');
      return;
    }

    streamRef.current = stream;
    const mimes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
    const chosen = mimes.find((m) => MediaRecorder.isTypeSupported?.(m)) || '';
    let mr;
    try {
      mr = chosen ? new MediaRecorder(stream, { mimeType: chosen }) : new MediaRecorder(stream);
    } catch {
      mr = new MediaRecorder(stream);
    }

    mr.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
    };
    mr.onstop = async () => {
      const wasCanceled = canceledRef.current;
      const blob = new Blob(chunksRef.current, { type: mr.mimeType || chosen || 'audio/webm' });
      cleanup();
      setRecording(false);
      if (wasCanceled || blob.size < 1000) return;

      setProcessing(true);
      try {
        const prepared = await preparePraiseAudioBuffers(blob);
        const sig = prepared?.monoPcm ? extractChromaSignature(prepared.monoPcm, 16000) : null;
        if (!sig || sig.numFrames < 8) {
          onNotify?.('전주 소리가 너무 작습니다. 스피커나 피아노에 가까이 대고 다시 녹음해 주세요.');
          return;
        }
        await onSaveIntro(sig);
      } catch {
        onNotify?.('전주 지문 추출에 실패했습니다. 다시 시도해 주세요.');
      } finally {
        setProcessing(false);
      }
    };

    recorderRef.current = mr;
    mr.start(250);
    setRecording(true);

    const startedAt = Date.now();
    timerRef.current = setInterval(() => {
      const elapsed = Math.floor((Date.now() - startedAt) / 1000);
      setSecLeft(Math.max(0, INTRO_LEARN_SECONDS - elapsed));
    }, 250);
    autoStopRef.current = setTimeout(() => {
      stopCapture(false);
    }, INTRO_LEARN_SECONDS * 1000);
  };

  const kb = introPrint ? Math.max(0.5, estimateIntroBytes(introPrint) / 1024).toFixed(1) : null;

  return (
    <div
      style={{
        padding: '9px 11px',
        borderRadius: 10,
        backgroundColor: introPrint ? 'var(--accent-soft)' : 'var(--bg-muted)',
        border: `1px solid ${introPrint ? 'var(--accent)' : 'var(--border)'}`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
        flexWrap: 'wrap',
        fontSize: 12,
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        <span style={{ fontWeight: 700, color: introPrint ? 'var(--accent)' : 'var(--text-primary)' }}>
          {recording
            ? `🎹 전주 듣는 중... (${secLeft}초 남음)`
            : processing
              ? '전주 지문(크로마) 추출 중...'
              : introPrint
                ? `🎹 전주 지문 등록됨 (${introPrint.durationSec}초 · 약 ${kb}KB)`
                : '🎹 오프라인 전주 지문 미등록 (등록 시 전주만으로 즉시 열림)'}
        </span>
        <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
          오디오 원본은 저장하지 않고 1~3KB 주파수 지문만 기기에 보관합니다.
        </span>
      </div>

      <div style={{ display: 'flex', gap: 6 }}>
        {recording ? (
          <>
            <button
              type="button"
              className="btn-primary"
              style={{ padding: '5px 10px', fontSize: 11.5 }}
              onClick={() => stopCapture(false)}
            >
              지금 저장
            </button>
            <button
              type="button"
              className="btn-secondary"
              style={{ padding: '5px 9px', fontSize: 11.5 }}
              onClick={() => stopCapture(true)}
            >
              취소
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className={introPrint ? 'btn-secondary' : 'btn-primary'}
              style={{ padding: '5px 10px', fontSize: 11.5 }}
              disabled={processing}
              onClick={startCapture}
            >
              {introPrint ? '전주 다시 등록 (6초)' : '전주 6초 등록'}
            </button>
            {introPrint && (
              <button
                type="button"
                className="btn-secondary"
                style={{ padding: '5px 8px', fontSize: 11.5 }}
                onClick={() => onSaveIntro(null)}
              >
                지문 삭제
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function CustomSheetViewer({ sheet, onUpdateIntro, onDelete, onClose, onNotify }) {
  const [zoom, setZoom] = useState(1);
  const [invertDark, setInvertDark] = useState(false);

  const sheetBlob = sheet?.blob || null;
  const fileUrl = useMemo(() => (sheetBlob ? URL.createObjectURL(sheetBlob) : ''), [sheetBlob]);
  useEffect(() => () => { if (fileUrl) URL.revokeObjectURL(fileUrl); }, [fileUrl]);

  const isPdf = sheet?.mimeType === 'application/pdf' || /\.pdf$/i.test(sheet?.filename || '');

  return (
    <div className="surface-card" style={{ padding: '18px', display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
        <div>
          <span
            style={{
              fontSize: 11.5,
              fontWeight: 700,
              padding: '2px 8px',
              borderRadius: 999,
              backgroundColor: 'var(--sage-soft)',
              color: 'var(--sage)',
            }}
          >
            내 악보함 {sheet.key ? `· Key ${sheet.key}` : ''}
          </span>
          <h3 style={{ margin: '6px 0 2px', fontSize: 19, fontWeight: 700 }}>{sheet.title}</h3>
          {sheet.hymnRef && (
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>{sheet.hymnRef}</div>
          )}
        </div>

        <div style={{ display: 'flex', gap: 6 }}>
          <button
            type="button"
            className="btn-ghost-danger"
            onClick={() => {
              onDelete(sheet.id);
              onClose();
            }}
          >
            <Trash2 size={14} />
            삭제
          </button>
          <button type="button" className="icon-btn" aria-label="악보 닫기" onClick={onClose}>
            <X size={18} />
          </button>
        </div>
      </div>

      {onUpdateIntro && (
        <IntroFingerprintRecorder
          introPrint={sheet.introPrint || null}
          onSaveIntro={onUpdateIntro}
          onNotify={onNotify}
        />
      )}

      {!isPdf && (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn-secondary"
            style={{ padding: '5px 9px', fontSize: 12 }}
            onClick={() => setZoom((z) => Math.max(0.6, Number((z - 0.2).toFixed(1))))}
          >
            <ZoomOut size={14} />
            축소
          </button>
          <span style={{ fontSize: 12.5, fontWeight: 600 }}>{Math.round(zoom * 100)}%</span>
          <button
            type="button"
            className="btn-secondary"
            style={{ padding: '5px 9px', fontSize: 12 }}
            onClick={() => setZoom((z) => Math.min(2.4, Number((z + 0.2).toFixed(1))))}
          >
            <ZoomIn size={14} />
            확대
          </button>
          <button
            type="button"
            className="btn-secondary"
            style={{ padding: '5px 10px', fontSize: 12, marginLeft: 'auto' }}
            onClick={() => setInvertDark((v) => !v)}
          >
            {invertDark ? '원본 밝기' : '어두운 무대 반전'}
          </button>
        </div>
      )}

      <div
        style={{
          overflow: 'auto',
          borderRadius: 12,
          border: '1px solid var(--border)',
          backgroundColor: '#ffffff',
          maxHeight: '72vh',
          textAlign: 'center',
        }}
      >
        {isPdf ? (
          <iframe
            title={sheet.title}
            src={fileUrl}
            style={{ width: '100%', height: '68vh', border: 'none' }}
          />
        ) : (
          <img
            src={fileUrl}
            alt={`${sheet.title} 악보`}
            style={{
              width: `${zoom * 100}%`,
              maxWidth: 'none',
              height: 'auto',
              display: 'block',
              filter: invertDark ? 'invert(0.92) hue-rotate(180deg)' : 'none',
            }}
          />
        )}
      </div>
    </div>
  );
}

const MUSIC_DURATION_STORAGE_KEY = 'bible_praise_listen_sec_v1';
const MUSIC_DURATION_OPTIONS = [
  { sec: 8, label: '8초 (짧게)' },
  { sec: 14, label: '14초 (추천)' },
  { sec: 20, label: '20초 (느린곡)' },
];
const EMPTY_BARS = Array.from({ length: 14 }, () => 8);

function loadMusicDurationSec() {
  try {
    const raw = Number(window.localStorage.getItem(MUSIC_DURATION_STORAGE_KEY));
    if (raw === 8 || raw === 14 || raw === 20) return raw;
  } catch {
    // Ignore storage error
  }
  return 14;
}

export default function PraiseView({
  customSheets = [],
  geminiConfig,
  isRecording = false,
  onSaveSheet,
  onDeleteSheet,
  onJumpToVerse,
  onOpenAiSettings,
  onNotify,
}) {
  const hasGeminiKey = Boolean(geminiConfig?.apiKey);
  const [auddToken, setAuddToken] = useState(() => loadAudDToken());
  const [auddDraft, setAuddDraft] = useState(() => loadAudDToken());
  const [auddPanelOpen, setAuddPanelOpen] = useState(false);
  const [onDeviceEnabled, setOnDeviceEnabled] = useState(() => loadOnDeviceAiEnabled());
  const [musicDurationSec, setMusicDurationSec] = useState(() => loadMusicDurationSec());
  const [deviceCaps, setDeviceCaps] = useState(null);
  const [modelCachedOnDisk, setModelCachedOnDisk] = useState(false);
  const [onDeviceState, setOnDeviceState] = useState(() => {
    const st = getOnDeviceWorkerStatus();
    return {
      status: st.ready ? 'ready' : 'idle', // 'idle' | 'loading' | 'ready' | 'error'
      device: st.device || '',
      progressPct: st.ready ? 100 : 0,
      file: '',
      fromCache: st.ready,
      error: '',
    };
  });
  const hasAudDToken = Boolean(auddToken);
  const hasAnyMusicEngine = hasGeminiKey || hasAudDToken || onDeviceEnabled;

  const handleSelectMusicDuration = useCallback((sec) => {
    setMusicDurationSec(sec);
    try {
      window.localStorage.setItem(MUSIC_DURATION_STORAGE_KEY, String(sec));
    } catch {
      // Ignore storage error
    }
  }, []);

  const [listenMode, setListenMode] = useState(() => (hasAnyMusicEngine ? 'music' : 'speech')); // 'music' | 'speech'
  const [listening, setListening] = useState(false);
  const [musicListening, setMusicListening] = useState(false);
  const [musicElapsedSec, setMusicElapsedSec] = useState(0);
  const [musicSignalDetected, setMusicSignalDetected] = useState(false);
  const [audioBars, setAudioBars] = useState(EMPTY_BARS);
  const [noSpeechHint, setNoSpeechHint] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [statusMsg, setStatusMsg] = useState(() =>
    hasAnyMusicEngine
      ? '다른 폰·스피커에서 노래가 나오면 아래 버튼을 눌러 들려주세요.'
      : '마이크를 누르고 찬양 제목·찬송가 번호·가사를 말로 불러보세요.'
  );
  const [aiLoading, setAiLoading] = useState(false);
  const [aiIdentified, setAiIdentified] = useState(null);
  const [audioDiag, setAudioDiag] = useState(null);
  const [lastClipUrl, setLastClipUrl] = useState('');
  const [lastVocalClipUrl, setLastVocalClipUrl] = useState('');
  const [activeSelection, setActiveSelection] = useState(null); // { type: 'public'|'custom', item }

  // Upload custom sheet modal state
  const [uploadOpen, setUploadOpen] = useState(false);
  const [upTitle, setUpTitle] = useState('');
  const [upKey, setUpKey] = useState('');
  const [upHymnRef, setUpHymnRef] = useState('');
  const [upKeywords, setUpKeywords] = useState('');
  const [upFile, setUpFile] = useState(null);
  const [upIntroPrint, setUpIntroPrint] = useState(null);

  const recognitionRef = useRef(null);
  const wantListeningRef = useRef(false);
  const restartTimerRef = useRef(null);
  const autoSearchTimerRef = useRef(null);
  const noSpeechTimerRef = useRef(null);
  const abortRetriesRef = useRef(0);
  const accumulatedRef = useRef('');
  const latestDisplayRef = useRef('');
  const fileInputRef = useRef(null);

  // Raw music audio capture & AI cancellation refs
  const mediaStreamRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const musicChunksRef = useRef([]);
  const musicAudioCtxRef = useRef(null);
  const musicMeterRafRef = useRef(null);
  const musicCountdownTimerRef = useRef(null);
  const musicAutoStopTimerRef = useRef(null);
  const musicPeakRmsRef = useRef(0);
  const musicCanceledRef = useRef(false);
  const lastClipUrlRef = useRef('');
  const lastVocalClipUrlRef = useRef('');
  const lastRawBlobRef = useRef(null);
  const aiAbortRef = useRef(null);
  const warmupAbortRef = useRef(null);

  const SpeechRec =
    typeof window !== 'undefined'
      ? window.SpeechRecognition || window.webkitSpeechRecognition
      : null;

  useEffect(() => {
    let active = true;
    detectOnDeviceAiCapabilities()
      .then((caps) => {
        if (active) setDeviceCaps(caps);
      })
      .catch(() => {});
    checkOnDeviceWhisperCached()
      .then((cached) => {
        if (active) setModelCachedOnDisk(cached);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const handleToggleOnDeviceAi = useCallback(() => {
    setOnDeviceEnabled((prev) => {
      const next = !prev;
      saveOnDeviceAiEnabled(next);
      if (!next) {
        warmupAbortRef.current?.abort();
        warmupAbortRef.current = null;
        terminateOnDeviceWhisper();
        setOnDeviceState({ status: 'idle', device: '', progressPct: 0, file: '', fromCache: false, error: '' });
        onNotify?.('온디바이스 AI 가속을 끄고 기기 메모리를 해제했습니다.');
      } else {
        requestPersistentModelStorage();
        onNotify?.(
          '온디바이스 AI 가속을 켰습니다. 노래 인식 시 기기 AI가 보이스 가사를 먼저 추출합니다.'
        );
      }
      return next;
    });
  }, [onNotify]);

  const handleWarmupOnDeviceModel = useCallback(async () => {
    if (onDeviceState.status === 'loading') {
      warmupAbortRef.current?.abort();
      warmupAbortRef.current = null;
      setOnDeviceState({ status: 'idle', device: '', progressPct: 0, file: '', fromCache: false, error: '' });
      return;
    }
    requestPersistentModelStorage();
    const ctrl = new AbortController();
    warmupAbortRef.current = ctrl;
    const cachedAlready = modelCachedOnDisk || (await checkOnDeviceWhisperCached());
    setOnDeviceState({
      status: 'loading',
      device: '',
      progressPct: 2,
      file: cachedAlready ? '기기 캐시에서 불러오는 중...' : '모델 초기화 중...',
      fromCache: cachedAlready,
      error: '',
    });
    try {
      const info = await warmupOnDeviceWhisper((p) => {
        if (ctrl.signal.aborted) return;
        const shortFile = p.file ? p.file.split('/').pop() : '';
        setOnDeviceState((prev) => ({
          ...prev,
          status: 'loading',
          fromCache: Boolean(p.fromCache || prev.fromCache),
          progressPct: typeof p.progress === 'number' ? p.progress : prev.progressPct,
          file: shortFile || prev.file,
        }));
      }, ctrl.signal);
      setModelCachedOnDisk(true);
      setOnDeviceState({
        status: 'ready',
        device: info.device,
        progressPct: 100,
        file: '',
        fromCache: true,
        error: '',
      });
      onNotify?.(
        `온디바이스 보이스 모델 준비 완료 (${info.device === 'webgpu' ? 'WebGPU GPU 가속' : 'WASM'})`
      );
    } catch (err) {
      if (!ctrl.signal.aborted) {
        setOnDeviceState({
          status: 'error',
          device: '',
          progressPct: 0,
          file: '',
          fromCache: false,
          error: err?.message || '모델 다운로드에 실패했습니다.',
        });
      }
    } finally {
      if (warmupAbortRef.current === ctrl) warmupAbortRef.current = null;
    }
  }, [onDeviceState.status, modelCachedOnDisk, onNotify]);

  const replaceLastClipBlob = useCallback((blob) => {
    if (lastClipUrlRef.current) {
      URL.revokeObjectURL(lastClipUrlRef.current);
      lastClipUrlRef.current = '';
    }
    if (blob) {
      const nextUrl = URL.createObjectURL(blob);
      lastClipUrlRef.current = nextUrl;
      setLastClipUrl(nextUrl);
    } else {
      setLastClipUrl('');
    }
  }, []);

  const replaceLastVocalClipBlob = useCallback((blob) => {
    if (lastVocalClipUrlRef.current) {
      URL.revokeObjectURL(lastVocalClipUrlRef.current);
      lastVocalClipUrlRef.current = '';
    }
    if (blob) {
      const nextUrl = URL.createObjectURL(blob);
      lastVocalClipUrlRef.current = nextUrl;
      setLastVocalClipUrl(nextUrl);
    } else {
      setLastVocalClipUrl('');
    }
  }, []);

  const cancelAiAnalysis = useCallback(() => {
    if (aiAbortRef.current) {
      try {
        aiAbortRef.current.abort();
      } catch {
        // Ignore already aborted
      }
      aiAbortRef.current = null;
    }
    setAiLoading(false);
    setStatusMsg('분석을 취소했습니다. 다시 눌러 시도해 주세요.');
  }, []);

  const clearTimers = useCallback(() => {
    if (restartTimerRef.current) {
      clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    if (autoSearchTimerRef.current) {
      clearTimeout(autoSearchTimerRef.current);
      autoSearchTimerRef.current = null;
    }
    if (noSpeechTimerRef.current) {
      clearTimeout(noSpeechTimerRef.current);
      noSpeechTimerRef.current = null;
    }
  }, []);

  const cleanupMusicAudioResources = useCallback(() => {
    if (musicMeterRafRef.current) {
      cancelAnimationFrame(musicMeterRafRef.current);
      musicMeterRafRef.current = null;
    }
    if (musicCountdownTimerRef.current) {
      clearInterval(musicCountdownTimerRef.current);
      musicCountdownTimerRef.current = null;
    }
    if (musicAutoStopTimerRef.current) {
      clearTimeout(musicAutoStopTimerRef.current);
      musicAutoStopTimerRef.current = null;
    }
    if (musicAudioCtxRef.current) {
      try {
        musicAudioCtxRef.current.close();
      } catch {
        // Ignore close error
      }
      musicAudioCtxRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // Ignore track stop error
        }
      });
      mediaStreamRef.current = null;
    }
    setAudioBars(EMPTY_BARS);
  }, []);

  const stopMusicListening = useCallback(
    (cancelAnalysis = true) => {
      musicCanceledRef.current = cancelAnalysis;
      const mr = mediaRecorderRef.current;
      if (mr && mr.state !== 'inactive') {
        try {
          mr.stop();
        } catch {
          cleanupMusicAudioResources();
        }
      } else {
        cleanupMusicAudioResources();
      }
      mediaRecorderRef.current = null;
      setMusicListening(false);
    },
    [cleanupMusicAudioResources]
  );

  const stopListening = useCallback(() => {
    wantListeningRef.current = false;
    clearTimers();
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onstart = null;
        recognitionRef.current.onaudiostart = null;
        recognitionRef.current.onspeechstart = null;
        recognitionRef.current.onend = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.onresult = null;
        recognitionRef.current.abort?.();
        recognitionRef.current.stop();
      } catch {
        // Ignore already stopped
      }
      recognitionRef.current = null;
    }
    setListening(false);
  }, [clearTimers]);

  useEffect(
    () => () => {
      stopListening();
      stopMusicListening(true);
      if (aiAbortRef.current) {
        try {
          aiAbortRef.current.abort();
        } catch {
          // Ignore already aborted
        }
        aiAbortRef.current = null;
      }
      if (lastClipUrlRef.current) {
        URL.revokeObjectURL(lastClipUrlRef.current);
        lastClipUrlRef.current = '';
      }
      if (lastVocalClipUrlRef.current) {
        URL.revokeObjectURL(lastVocalClipUrlRef.current);
        lastVocalClipUrlRef.current = '';
      }
    },
    [stopListening, stopMusicListening]
  );

  const applyAiPraiseResult = useCallback(
    (info, peakPct = null) => {
      if (!info) {
        setStatusMsg(
          '찬양곡을 판별하지 못했습니다. 스피커에 가까이 대고 가사가 나오는 구간을 들려주세요.'
        );
        return;
      }

      setAudioDiag({
        audioDescription: info.audioDescription || '',
        isInstrumental: Boolean(info.isInstrumental),
        vocalFilterUsed: Boolean(info.vocalFilterUsed),
        usedModel: info.usedModel || '',
        finishReason: info.finishReason || '',
        peakPct,
        candidates: info.candidates || [],
        source: info.source || '',
      });

      const bestTitle = info.title || info.candidates?.[0]?.title || '';
      const bestArtist = info.artist || info.candidates?.[0]?.artist || '';
      const bestRef = info.hymnRef || info.candidates?.[0]?.hymnRef || '';

      if (!bestTitle && !info.heardLyrics) {
        if (info.isInstrumental) {
          setStatusMsg(
            `가사가 없는 전주/반주만 들렸습니다${info.audioDescription ? ` (${info.audioDescription})` : ''}. 가사가 나오는 구간을 들려주시거나, 전주만으로 찾으려면 아래 "전주 음원 지문 인식(AudD)"을 연결해 주세요.`
          );
        } else {
          setStatusMsg(
            `찬양곡을 확정하지 못했습니다${info.audioDescription ? ` (들린 소리: ${info.audioDescription})` : ''}. 아래 녹음 재생으로 소리가 선명한지 확인 후 가사가 나오는 후렴 구간을 다시 들려주세요.`
          );
        }
        return;
      }

      if (info.heardLyrics) {
        setTranscript(info.heardLyrics);
      } else if (bestTitle) {
        setTranscript(bestTitle);
      }

      const combinedForLocal = `${bestTitle} ${bestRef} ${info.heardLyrics || ''}`.trim();
      const localHit = matchPraiseLocally(combinedForLocal, customSheets);
      if (localHit) {
        setActiveSelection(localHit);
        setAiIdentified(info.heardLyrics || info.source === 'audd' ? { ...info, title: bestTitle, artist: bestArtist, hymnRef: bestRef } : null);
        const title = localHit.type === 'custom' ? localHit.item.title : localHit.item.titleKo;
        setStatusMsg(`인식 완료: "${title}" 악보를 바로 열었습니다.`);
      } else if (bestTitle) {
        setAiIdentified({
          ...info,
          title: bestTitle,
          artist: bestArtist,
          hymnRef: bestRef,
        });
        setActiveSelection(null);
        const via =
          info.source === 'audd'
            ? '음원 지문 인식'
            : info.source === 'gemini-search'
              ? 'AI 가사+웹 교차인식'
              : 'AI 오디오 인식';
        setStatusMsg(
          `${via} 완료: "${bestTitle}" — 내 악보함에 등록하거나 아래에서 악보를 찾아보세요.`
        );
      } else {
        setAiIdentified({
          title: info.heardLyrics,
          artist: '',
          hymnRef: '',
          key: info.key || '',
          bpm: info.bpm || null,
          heardLyrics: info.heardLyrics,
          audioDescription: info.audioDescription || '',
          candidates: info.candidates || [],
          summary: '들린 가사로 곡 제목을 확정하지 못했습니다. 아래 "웹에서 악보 검색"으로 바로 찾아보세요.',
        });
        setActiveSelection(null);
        setStatusMsg('가사는 들렸으나 곡 제목을 확정하지 못했습니다. 아래 버튼으로 바로 검색해 보세요.');
      }
    },
    [customSheets]
  );

  const recognizeQuery = useCallback(
    async (rawQuery, isFinal = true) => {
      const clean = String(rawQuery || '').trim();
      if (!clean) return false;

      // 1 & 2. Instant fuzzy / phonetic Jamo / spoken-number match against user's uploaded sheets & built-in hymns
      const localHit = matchPraiseLocally(clean, customSheets);
      if (localHit) {
        setActiveSelection(localHit);
        setAiIdentified(null);
        const title = localHit.type === 'custom' ? localHit.item.title : localHit.item.titleKo;
        setStatusMsg(`인식 완료: "${title}" 악보를 열었습니다.`);
        stopListening();
        return true;
      }

      if (!isFinal) return false;

      // 3. Gemini AI identification for any modern CCM / Korean hymn
      if (geminiConfig?.apiKey) {
        setAiLoading(true);
        setStatusMsg('Gemini AI가 찬양곡 정보를 찾고 있습니다...');
        try {
          const info = await identifyPraiseWithGemini({
            apiKey: geminiConfig.apiKey,
            model: geminiConfig.model || 'gemini-3.5-flash-lite',
            transcript: clean,
            useSearchGrounding: true,
          });
          applyAiPraiseResult(info);
        } catch {
          try {
            const fallbackInfo = await identifyPraiseWithGemini({
              apiKey: geminiConfig.apiKey,
              model: geminiConfig.model || 'gemini-3.5-flash-lite',
              transcript: clean,
              useSearchGrounding: false,
            });
            applyAiPraiseResult(fallbackInfo);
          } catch (err2) {
            setStatusMsg(err2?.message || 'AI 찬양 인식 중 오류가 발생했습니다.');
          }
        } finally {
          setAiLoading(false);
        }
      } else {
        setAiIdentified({
          title: clean,
          artist: '',
          hymnRef: '',
          key: '',
          summary:
            '기본 수록 고전 찬송가(12곡)나 내 악보함에 없는 곡입니다. 아래 "웹에서 악보 검색"으로 바로 찾거나, 악보 이미지를 내 악보함에 등록해 두면 다음부터 음성으로 바로 열립니다.',
        });
        setStatusMsg(`"${clean}" 인식 완료 — 아래에서 악보를 검색하거나 내 악보함에 등록해 보세요.`);
      }
      return true;
    },
    [customSheets, geminiConfig, stopListening, applyAiPraiseResult]
  );

  const startMusicListening = useCallback(async () => {
    if (isRecording) {
      setStatusMsg('성경 읽기 녹음이 진행 중이라 마이크를 사용할 수 없습니다. 상단 바에서 녹음을 먼저 정지해 주세요.');
      onNotify?.('성경 녹음을 먼저 정지한 뒤 찬양 인식을 사용해 주세요.');
      return;
    }
    if (!navigator?.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setStatusMsg('현재 브라우저에서 오디오 녹음을 지원하지 않습니다. "말로 찾기"나 아래 검색창을 이용해 주세요.');
      return;
    }

    stopListening();
    stopMusicListening(true);

    musicCanceledRef.current = false;
    musicChunksRef.current = [];
    musicPeakRmsRef.current = 0;
    replaceLastClipBlob(null);
    setAudioDiag(null);
    setTranscript('');
    setAiIdentified(null);
    setNoSpeechHint(false);
    setMusicElapsedSec(0);
    setMusicSignalDetected(false);
    setStatusMsg('마이크를 음악 수신 모드(잡음 제거 끔)로 여는 중...');

    let stream = null;
    try {
      try {
        // Turn off speech noiseSuppression & echoCancellation so instruments/melody are preserved!
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
          },
        });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      }
    } catch (err) {
      const name = err?.name || '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setStatusMsg('마이크 권한이 차단되어 있습니다. 브라우저 주소창 자물쇠 → 마이크를 허용해 주세요.');
      } else {
        setStatusMsg(`마이크를 열지 못했습니다 (${err?.message || name || '권한 오류'}).`);
      }
      return;
    }

    mediaStreamRef.current = stream;

    // Real-time 14-bar audio equalizer & loudness monitor so user immediately sees speaker audio arriving
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (AudioCtx) {
      try {
        const ctx = new AudioCtx();
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.72;
        source.connect(analyser);
        musicAudioCtxRef.current = ctx;

        const freqData = new Uint8Array(analyser.frequencyBinCount);
        const timeData = new Uint8Array(analyser.fftSize);
        let lastUiUpdate = 0;

        const pumpMeter = (now) => {
          if (!musicAudioCtxRef.current) return;
          analyser.getByteFrequencyData(freqData);
          analyser.getByteTimeDomainData(timeData);

          let sumSq = 0;
          for (let i = 0; i < timeData.length; i += 1) {
            const norm = (timeData[i] - 128) / 128;
            sumSq += norm * norm;
          }
          const rms = Math.sqrt(sumSq / timeData.length);
          if (rms > musicPeakRmsRef.current) musicPeakRmsRef.current = rms;

          if (now - lastUiUpdate > 65) {
            lastUiUpdate = now;
            if (rms > 0.015) setMusicSignalDetected(true);
            const nextBars = [];
            const binStep = Math.max(1, Math.floor((freqData.length * 0.65) / 14));
            for (let b = 0; b < 14; b += 1) {
              const val = freqData[2 + b * binStep] || 0;
              nextBars.push(Math.max(8, Math.min(100, Math.round((val / 220) * 100))));
            }
            setAudioBars(nextBars);
          }
          musicMeterRafRef.current = requestAnimationFrame(pumpMeter);
        };
        musicMeterRafRef.current = requestAnimationFrame(pumpMeter);
      } catch {
        // Visualizer optional; recording still proceeds
      }
    }

    const mimeCandidates = [
      'audio/webm;codecs=opus',
      'audio/webm',
      'audio/mp4',
      'audio/ogg;codecs=opus',
    ];
    const chosenMime =
      mimeCandidates.find((m) => MediaRecorder.isTypeSupported?.(m)) || '';

    let recorder;
    try {
      recorder = chosenMime
        ? new MediaRecorder(stream, { mimeType: chosenMime })
        : new MediaRecorder(stream);
    } catch {
      recorder = new MediaRecorder(stream);
    }

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        musicChunksRef.current.push(ev.data);
      }
    };

    recorder.onstop = async () => {
      const wasCanceled = musicCanceledRef.current;
      const peakRms = musicPeakRmsRef.current;
      const peakPct = Math.min(100, Math.round(peakRms * 260));
      const chunks = musicChunksRef.current.slice();
      const mimeType = recorder.mimeType || chosenMime || 'audio/webm';
      cleanupMusicAudioResources();
      setMusicListening(false);

      if (wasCanceled) {
        setStatusMsg('음악 듣기를 취소했습니다.');
        return;
      }

      const blob = new Blob(chunks, { type: mimeType });
      lastRawBlobRef.current = blob;
      if (blob.size > 0) {
        replaceLastClipBlob(blob);
      }
      replaceLastVocalClipBlob(null);
      if (blob.size < 1200 || peakRms < 0.004) {
        setStatusMsg(
          '소리가 거의 녹음되지 않았습니다. 노래가 나오는 다른 폰 스피커에 가까이 대고 볼륨을 조금 높여 다시 시도해 주세요.'
        );
        return;
      }

      if (aiAbortRef.current) {
        try {
          aiAbortRef.current.abort();
        } catch {
          // Ignore
        }
      }
      const ctrl = new AbortController();
      aiAbortRef.current = ctrl;

      setAiLoading(true);
      setStatusMsg('녹음 완료 · 오디오 정리 및 보이스 추출 필터 적용 중...');
      try {
        const prepared = await preparePraiseAudioBuffers(blob);
        if (ctrl.signal.aborted) return;
        if (prepared?.wavBlob) replaceLastClipBlob(prepared.wavBlob);
        if (prepared?.vocalWavBlob) replaceLastVocalClipBlob(prepared.vocalWavBlob);

        // Engine 0: Instant (<20ms) 100% Offline On-Device Intro & Hymn Chroma Fingerprint Match!
        if (prepared?.monoPcm) {
          const introHit = matchIntroLocally(prepared.monoPcm, customSheets, 16000);
          if (introHit) {
            const title =
              introHit.type === 'custom' ? introHit.item.title : introHit.item.titleKo;
            setActiveSelection({ type: introHit.type, item: introHit.item });
            setAiIdentified(null);
            setTranscript(title);
            const shiftNote =
              introHit.semitoneShift > 0 ? ` · ${introHit.semitoneShift}반음 이조 감지` : '';
            setAudioDiag({
              audioDescription:
                introHit.matchMethod === 'intro-fingerprint'
                  ? `내 악보함 등록 전주 지문 일치 (유사도 ${introHit.score}%${shiftNote})`
                  : `고전 찬송가 멜로디·화음 일치 (유사도 ${introHit.score}%${shiftNote})`,
              isInstrumental: true,
              vocalFilterUsed: false,
              usedModel: 'On-Device Intro Chroma (0MB · 오프라인)',
              finishReason: 'STOP',
              peakPct,
              candidates: [],
              source: 'on-device-intro',
            });
            setStatusMsg(
              `🎹 온디바이스 전주 즉시 인식 (${introHit.score}%): "${title}" 악보를 열었습니다.`
            );
            return;
          }
        }

        const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;

        // Engine 1: AudD acoustic audio fingerprinting (skip immediately when offline)
        if (auddToken && !isOffline) {
          setStatusMsg('음원 오디오 지문(전주·반주 파형)으로 곡을 찾는 중...');
          try {
            const auddHit = await identifyPraiseWithAudD({
              apiToken: auddToken,
              audioBlob: prepared?.wavBlob || blob,
              signal: ctrl.signal,
            });
            if (auddHit && auddHit.title) {
              applyAiPraiseResult(auddHit, peakPct);
              return;
            }
          } catch (auddErr) {
            if (ctrl.signal.aborted) return;
            if (!geminiConfig?.apiKey && !onDeviceEnabled) {
              setStatusMsg(auddErr?.message || 'AudD 음원 인식에 실패했습니다.');
              return;
            }
          }
        }

        // Engine 2: On-Device Hybrid AI (WebGPU/WASM Whisper + Chrome Built-in Gemini Nano)
        // When offline, automatically reuse cached Whisper model even if the toggle wasn't left on!
        let onDeviceLyrics = '';
        let onDeviceModelLabel = '';
        const shouldRunOnDevice =
          (onDeviceEnabled && (!isOffline || modelCachedOnDisk || deviceCaps?.chromeNanoAudio === 'available')) ||
          (isOffline && modelCachedOnDisk);
        if (shouldRunOnDevice) {
          // 2a. Try Chrome Built-in AI (Gemini Nano audio) directly when available
          if (deviceCaps?.chromeNanoAudio === 'available') {
            setStatusMsg('온디바이스 Chrome 내장 AI(Gemini Nano)가 오디오를 듣는 중...');
            const nanoHit = await identifyPraiseWithChromeNano({
              audioBlob: prepared?.vocalWavBlob || prepared?.wavBlob || blob,
            });
            if (ctrl.signal.aborted) return;
            if (nanoHit?.title) {
              applyAiPraiseResult(nanoHit, peakPct);
              return;
            }
            if (nanoHit?.heardLyrics) {
              onDeviceLyrics = nanoHit.heardLyrics;
            }
          }

          // 2b. Run On-Device Whisper (WebGPU GPU / WASM) on vocal-extracted 16kHz PCM
          const pcmForWhisper = prepared?.vocalPcm || prepared?.monoPcm;
          if (pcmForWhisper && !onDeviceLyrics && (!isOffline || modelCachedOnDisk)) {
            try {
              setStatusMsg(
                isOffline
                  ? '오프라인 온디바이스 AI(Whisper)가 보이스 가사를 추출 중...'
                  : '온디바이스 AI(Whisper)가 보이스 가사를 추출 중...'
              );
              const res = await transcribePraiseOnDevice({
                pcm16k: pcmForWhisper,
                signal: ctrl.signal,
                onProgress: (p) => {
                  if (ctrl.signal.aborted) return;
                  const shortFile = p.file ? p.file.split('/').pop() : '';
                  const pct = typeof p.progress === 'number' ? p.progress : null;
                  const cached = Boolean(p.fromCache || modelCachedOnDisk);
                  setOnDeviceState((prev) => ({
                    ...prev,
                    status: 'loading',
                    fromCache: cached || prev.fromCache,
                    progressPct: pct ?? prev.progressPct,
                    file: shortFile || prev.file,
                  }));
                  if (pct !== null) {
                    setStatusMsg(
                      cached
                        ? `기기 캐시에서 온디바이스 모델 불러오는 중... ${pct}%`
                        : `온디바이스 보이스 모델 최초 다운로드 중... ${pct}% (${shortFile})`
                    );
                  }
                },
                onStage: (msg) => {
                  if (!ctrl.signal.aborted) setStatusMsg(msg);
                },
              });
              if (ctrl.signal.aborted) return;
              setModelCachedOnDisk(true);
              setOnDeviceState({
                status: 'ready',
                device: res.device,
                progressPct: 100,
                file: '',
                fromCache: true,
                error: '',
              });
              onDeviceModelLabel =
                res.device === 'webgpu'
                  ? `On-Device Whisper WebGPU (${res.elapsedMs}ms)`
                  : `On-Device Whisper WASM (${res.elapsedMs}ms)`;
              if (res.text) {
                onDeviceLyrics = res.text;
                setTranscript(onDeviceLyrics);

                // Instant offline sheet opening if Whisper lyrics match user's sheets or built-in hymns!
                const instantHit = matchPraiseLocally(onDeviceLyrics, customSheets);
                if (instantHit) {
                  setActiveSelection(instantHit);
                  setAiIdentified(null);
                  setAudioDiag({
                    audioDescription: `온디바이스 보이스 가사 추출: “${onDeviceLyrics}”`,
                    isInstrumental: false,
                    vocalFilterUsed: true,
                    usedModel: onDeviceModelLabel,
                    finishReason: 'STOP',
                    peakPct,
                    candidates: [],
                    source: 'on-device-whisper',
                  });
                  const hitTitle =
                    instantHit.type === 'custom' ? instantHit.item.title : instantHit.item.titleKo;
                  setStatusMsg(`온디바이스 AI 즉시 인식: "${hitTitle}" 악보를 열었습니다.`);
                  return;
                }
              }
            } catch (odErr) {
              if (ctrl.signal.aborted) return;
              setOnDeviceState((prev) => ({
                ...prev,
                status: 'error',
                error: odErr?.message || '온디바이스 실행 오류',
              }));
              // Seamlessly continue to cloud Gemini if configured and online
            }
          }

          // 2c. If offline or no cloud Gemini API key, finish cleanly with local/on-device results
          if (isOffline || !geminiConfig?.apiKey) {
            if (onDeviceLyrics) {
              const nanoFromText = await identifyPraiseWithChromeNano({ lyrics: onDeviceLyrics });
              if (ctrl.signal.aborted) return;
              if (nanoFromText?.title) {
                applyAiPraiseResult(nanoFromText, peakPct);
                return;
              }
              applyAiPraiseResult(
                {
                  title: '',
                  heardLyrics: onDeviceLyrics,
                  audioDescription: isOffline
                    ? `오프라인 온디바이스 가사 추출 완료 (${onDeviceModelLabel})`
                    : `온디바이스 보이스 가사 추출 완료 (${onDeviceModelLabel})`,
                  vocalFilterUsed: true,
                  usedModel: onDeviceModelLabel,
                  source: 'on-device-whisper',
                },
                peakPct
              );
            } else {
              setAudioDiag({
                audioDescription: isOffline
                  ? '오프라인 전주·보이스 분석에서 내 악보/기본 찬송가와 일치하는 가사가 감지되지 않았습니다.'
                  : '온디바이스 보이스 추출에서 뚜렷한 가사가 감지되지 않았습니다 (전주이거나 반주가 너무 클 수 있음).',
                isInstrumental: true,
                vocalFilterUsed: true,
                usedModel: onDeviceModelLabel || 'On-Device Whisper (오프라인)',
                finishReason: '',
                peakPct,
                candidates: [],
                source: 'on-device-whisper',
              });
              setStatusMsg(
                isOffline
                  ? '오프라인 모드: 등록된 전주나 내 악보/기본 찬송가에서 일치하는 곡을 찾지 못했습니다. (온라인에서는 Gemini AI로 모든 CCM 검색 가능)'
                  : '온디바이스 AI가 가사를 감지하지 못했습니다. 가사가 또렷한 구간을 가까이 들려주시거나 무료 Gemini AI 키를 함께 연결해 보세요.'
              );
            }
            return;
          }
        }

        // Engine 3: Cloud Gemini Audio (skip cleanly when offline)
        if (geminiConfig?.apiKey && !isOffline) {
          let info = null;
          try {
            info = await identifyPraiseFromAudioWithGemini({
              apiKey: geminiConfig.apiKey,
              model: geminiConfig.model || 'gemini-3.5-flash-lite',
              audioBlob: blob,
              preparedAudio: prepared,
              onDeviceHint: onDeviceLyrics,
              onProgress: (msg) => {
                if (!ctrl.signal.aborted) setStatusMsg(msg);
              },
              signal: ctrl.signal,
            });
          } catch (audioErr) {
            if (ctrl.signal.aborted) return;
            // If audio upload timed out or failed but Whisper already extracted lyrics, try tiny text-only Gemini lookup!
            if (onDeviceLyrics && onDeviceLyrics.length >= 3) {
              setStatusMsg('오디오 응답 지연 · 온디바이스 추출 가사로 빠르게 곡을 찾는 중...');
              try {
                info = await identifyPraiseWithGemini({
                  apiKey: geminiConfig.apiKey,
                  model: geminiConfig.model || 'gemini-3.5-flash-lite',
                  transcript: onDeviceLyrics,
                  useSearchGrounding: true,
                  timeoutMs: 10000,
                  signal: ctrl.signal,
                });
              } catch {
                // Rethrow original audio error if text fallback also fails
                throw audioErr;
              }
            } else {
              throw audioErr;
            }
          }
          if (ctrl.signal.aborted) return;
          if (info && !info.heardLyrics && onDeviceLyrics) {
            info.heardLyrics = onDeviceLyrics;
          }
          if (info && onDeviceModelLabel) {
            info.usedModel = `${onDeviceModelLabel} + ${info.usedModel || 'Gemini'}`;
          }
          applyAiPraiseResult(info, peakPct);
        } else {
          setAudioDiag({
            audioDescription: isOffline
              ? '오프라인 상태입니다. 등록된 전주 지문·기본 찬송가(12곡)에서 일치하는 곡을 찾지 못했습니다.'
              : auddToken
                ? '오프라인 전주 매칭 및 AudD 음원 지문 DB에서 일치하는 곡을 찾지 못했습니다.'
                : '오프라인 전주 지문·수록 찬송가(12곡)에서 일치하는 전주를 찾지 못했습니다.',
            isInstrumental: true,
            vocalFilterUsed: false,
            usedModel: isOffline
              ? 'On-Device Intro Chroma (오프라인)'
              : auddToken
                ? 'Intro Chroma + AudD'
                : 'On-Device Intro Chroma (오프라인)',
            finishReason: '',
            peakPct,
            candidates: [],
            source: 'on-device-intro',
          });
          setStatusMsg(
            isOffline
              ? '오프라인 모드: 등록된 전주·기본 찬송가에서 일치하는 곡을 찾지 못했습니다. (온라인일 때 [온디바이스 AI] 모델을 받아두면 오프라인 가사 검색도 가능합니다)'
              : auddToken
                ? '전주·음원 지문에서 일치하는 곡을 찾지 못했습니다. 스피커에 가까이 대고 다시 시도하거나 내 악보함에 6초 전주를 등록해 보세요.'
                : '등록된 전주 지문·수록 찬송가(12곡)에서 일치하는 전주를 찾지 못했습니다. 내 악보함에서 6초 전주 지문을 등록하거나 무료 Gemini AI 키·온디바이스 AI를 켜보세요.'
          );
        }
      } catch (err) {
        if (!ctrl.signal.aborted) {
          setStatusMsg(err?.message || '오디오 찬양 인식 중 오류가 발생했습니다.');
        }
      } finally {
        if (aiAbortRef.current === ctrl) {
          aiAbortRef.current = null;
        }
        setAiLoading(false);
      }
    };

    mediaRecorderRef.current = recorder;
    recorder.start(250);
    setMusicListening(true);
    setStatusMsg(
      auddToken
        ? `전주·노래를 듣고 있습니다 (최대 ${musicDurationSec}초 · 음원 지문 인식 활성)`
        : onDeviceEnabled
          ? `노래를 듣고 있습니다 (최대 ${musicDurationSec}초 · 온디바이스 AI 가속 활성)`
          : `노래를 듣고 있습니다 (최대 ${musicDurationSec}초 · 가사가 나오는 구간을 2소절 이상 들려주세요)`
    );

    const startedAt = Date.now();
    musicCountdownTimerRef.current = setInterval(() => {
      const sec = Math.min(musicDurationSec, Math.floor((Date.now() - startedAt) / 1000));
      setMusicElapsedSec(sec);
    }, 250);

    musicAutoStopTimerRef.current = setTimeout(() => {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        musicCanceledRef.current = false;
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // Ignore stop error
        }
      }
    }, musicDurationSec * 1000);
  }, [
    isRecording,
    geminiConfig,
    auddToken,
    onDeviceEnabled,
    musicDurationSec,
    modelCachedOnDisk,
    deviceCaps,
    customSheets,
    onNotify,
    stopListening,
    stopMusicListening,
    cleanupMusicAudioResources,
    replaceLastClipBlob,
    replaceLastVocalClipBlob,
    applyAiPraiseResult,
  ]);

  const handleRetryWithVocalFilter = useCallback(async () => {
    const blob = lastRawBlobRef.current;
    if (!blob || !geminiConfig?.apiKey || aiLoading) return;
    if (aiAbortRef.current) {
      try {
        aiAbortRef.current.abort();
      } catch {
        // Ignore
      }
    }
    const ctrl = new AbortController();
    aiAbortRef.current = ctrl;
    setAiLoading(true);
    setStatusMsg('보이스 추출 필터(240~3600Hz · 반주/잡음 제거) 적용 중...');
    try {
      const info = await identifyPraiseFromAudioWithGemini({
        apiKey: geminiConfig.apiKey,
        model: geminiConfig.model || 'gemini-3.5-flash-lite',
        audioBlob: blob,
        forceVocalIsolate: true,
        onProgress: (msg) => {
          if (!ctrl.signal.aborted) setStatusMsg(msg);
        },
        signal: ctrl.signal,
      });
      if (ctrl.signal.aborted) return;
      if (info?.vocalWavBlob) replaceLastVocalClipBlob(info.vocalWavBlob);
      applyAiPraiseResult(info, audioDiag?.peakPct ?? null);
    } catch (err) {
      if (!ctrl.signal.aborted) {
        setStatusMsg(err?.message || '보이스 추출 재분석 중 오류가 발생했습니다.');
      }
    } finally {
      if (aiAbortRef.current === ctrl) aiAbortRef.current = null;
      setAiLoading(false);
    }
  }, [geminiConfig, aiLoading, audioDiag, replaceLastVocalClipBlob, applyAiPraiseResult]);

  const launchRecognitionSession = useCallback(
    function launchSession() {
      if (!wantListeningRef.current || !SpeechRec) return;

      const rec = new SpeechRec();
      rec.lang = 'ko-KR';
      rec.interimResults = true;
      rec.continuous = true;
      rec.maxAlternatives = 2;

      let lastConsumedFinalIdx = -1;

      rec.onstart = () => {
        abortRetriesRef.current = 0;
        setListening(true);
        setStatusMsg(
          accumulatedRef.current
            ? '계속 듣고 있습니다... 잠시 멈추면 자동으로 찬양을 찾습니다.'
            : '마이크 켜짐 · 찬양 제목, 찬송가 번호(예: 305장), 가사를 말로 읽어주세요.'
        );
        if (!accumulatedRef.current && !noSpeechTimerRef.current) {
          noSpeechTimerRef.current = setTimeout(() => {
            if (wantListeningRef.current && !latestDisplayRef.current) {
              setNoSpeechHint(true);
              setStatusMsg(
                '아직 글자가 인식되지 않았어요. 다른 폰에서 나오는 반주 섞인 노래는 위 "노래·반주 듣기" 모드를 사용해 주세요.'
              );
            }
          }, 4500);
        }
      };

      rec.onaudiostart = () => {
        if (!accumulatedRef.current && wantListeningRef.current) {
          setStatusMsg('마이크 연결됨 · 찬양 제목이나 가사를 또렷하게 말로 불러주세요.');
        }
      };

      rec.onspeechstart = () => {
        if (wantListeningRef.current) {
          setNoSpeechHint(false);
          setStatusMsg('목소리 감지됨 · 듣고 있습니다... (말씀을 마치면 자동으로 검색합니다)');
        }
      };

      rec.onresult = (ev) => {
        if (!wantListeningRef.current) return;
        let interim = '';
        let newlyFinal = '';
        for (let i = Math.max(0, ev.resultIndex); i < ev.results.length; i += 1) {
          const t = ev.results[i]?.[0]?.transcript || '';
          if (ev.results[i].isFinal) {
            if (i > lastConsumedFinalIdx) {
              lastConsumedFinalIdx = i;
              newlyFinal += ` ${t}`;
            }
          } else {
            interim += ` ${t}`;
          }
        }
        if (newlyFinal.trim()) {
          accumulatedRef.current = `${accumulatedRef.current} ${newlyFinal}`
            .replace(/\s+/g, ' ')
            .trim()
            .slice(-110);
        }
        const combined = `${accumulatedRef.current} ${interim}`.replace(/\s+/g, ' ').trim();
        if (combined) {
          if (noSpeechTimerRef.current) {
            clearTimeout(noSpeechTimerRef.current);
            noSpeechTimerRef.current = null;
          }
          setNoSpeechHint(false);
          latestDisplayRef.current = combined;
          setTranscript(combined);

          // Check local sheets & built-in hymns in real time (also check 2nd alternative if present)
          const alt = ev.results[ev.results.length - 1]?.[1]?.transcript || '';
          const hit = matchPraiseLocally(combined, customSheets) || (alt ? matchPraiseLocally(alt, customSheets) : null);
          if (hit) {
            recognizeQuery(hit.type === 'custom' ? hit.item.title : hit.item.titleKo, true);
            return;
          }

          // Auto-trigger final search ~1.7s after user finishes speaking/singing so no extra tap is needed!
          if (autoSearchTimerRef.current) clearTimeout(autoSearchTimerRef.current);
          autoSearchTimerRef.current = setTimeout(() => {
            if (!wantListeningRef.current) return;
            const captured = (latestDisplayRef.current || accumulatedRef.current).trim();
            if (captured.length >= 2) {
              stopListening();
              recognizeQuery(captured, true);
            }
          }, 1700);
        }
      };

      rec.onerror = (ev) => {
        const code = ev?.error || '';
        if (code === 'no-speech') {
          if (!latestDisplayRef.current) {
            setNoSpeechHint(true);
            setStatusMsg(
              '말소리가 감지되지 않았어요. 반주·노래를 다른 폰으로 틀어놓으셨다면 "노래·반주 듣기" 모드로 전환해 주세요.'
            );
          }
          return;
        }
        if (code === 'aborted') {
          abortRetriesRef.current += 1;
          if (abortRetriesRef.current <= 2) return;
        }
        wantListeningRef.current = false;
        clearTimers();
        setListening(false);
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          setStatusMsg('마이크 권한이 차단되어 있습니다. 브라우저 주소창 자물쇠 → 마이크를 허용해 주세요.');
        } else if (code === 'audio-capture') {
          setStatusMsg('마이크에 접근할 수 없습니다. 다른 앱이나 녹음 기능이 마이크를 사용 중인지 확인해 주세요.');
        } else if (code === 'network') {
          setStatusMsg('음성 인식 서버 연결에 실패했습니다. 네트워크 상태를 확인해 주세요.');
        } else {
          setStatusMsg(`음성 인식을 시작하지 못했습니다 (${code || 'unknown'}). 아래 검색창에서도 바로 찾을 수 있습니다.`);
        }
      };

      rec.onend = () => {
        recognitionRef.current = null;
        // On Android Chrome, SpeechRecognition often ends after a breath/pause — auto-restart seamlessly!
        if (wantListeningRef.current) {
          restartTimerRef.current = setTimeout(() => {
            if (wantListeningRef.current) launchSession();
          }, 160);
        } else {
          setListening(false);
        }
      };

      recognitionRef.current = rec;
      try {
        rec.start();
      } catch (err) {
        if (wantListeningRef.current && abortRetriesRef.current < 2) {
          abortRetriesRef.current += 1;
          restartTimerRef.current = setTimeout(() => {
            if (wantListeningRef.current) launchSession();
          }, 260);
        } else {
          wantListeningRef.current = false;
          setListening(false);
          setStatusMsg(
            `마이크를 열지 못했습니다 (${err?.message || '브라우저 제한'}). 다시 눌러보시거나 아래 검색창을 이용해 주세요.`
          );
        }
      }
    },
    [SpeechRec, customSheets, clearTimers, stopListening, recognizeQuery]
  );

  const startListening = () => {
    if (isRecording) {
      setStatusMsg('성경 읽기 녹음이 진행 중이라 마이크를 사용할 수 없습니다. 상단 바에서 녹음을 먼저 정지해 주세요.');
      onNotify?.('성경 녹음을 먼저 정지한 뒤 찬양 음성 인식을 사용해 주세요.');
      return;
    }
    if (!SpeechRec) {
      setStatusMsg('현재 브라우저에서 음성 인식을 지원하지 않습니다. 아래 검색창에 가사나 제목을 입력해 보세요.');
      return;
    }
    stopMusicListening(true);
    const hadExisting = Boolean(recognitionRef.current);
    if (hadExisting) {
      stopListening();
    } else {
      clearTimers();
    }
    abortRetriesRef.current = 0;
    accumulatedRef.current = '';
    latestDisplayRef.current = '';
    setTranscript('');
    setAiIdentified(null);
    setNoSpeechHint(false);
    wantListeningRef.current = true;
    setListening(true);
    setStatusMsg('마이크를 여는 중입니다...');

    if (hadExisting) {
      restartTimerRef.current = setTimeout(() => {
        if (wantListeningRef.current) launchRecognitionSession();
      }, 150);
    } else {
      // Launch synchronously inside click gesture for maximum Android Chrome reliability
      launchRecognitionSession();
    }
  };

  const handleManualStopAndSearch = () => {
    const captured = (latestDisplayRef.current || accumulatedRef.current || transcript).trim();
    stopListening();
    if (captured) {
      recognizeQuery(captured, true);
    } else {
      setStatusMsg('듣기를 중지했습니다. 다시 마이크를 눌러 찬양 제목이나 가사를 불러주세요.');
    }
  };

  const switchListenMode = (nextMode) => {
    if (nextMode === listenMode) return;
    stopListening();
    stopMusicListening(true);
    setNoSpeechHint(false);
    setListenMode(nextMode);
    if (nextMode === 'music') {
      setStatusMsg(
        hasGeminiKey
          ? '다른 폰·스피커에서 노래가 나오면 버튼을 눌러 8초간 들려주세요.'
          : '반주 포함 노래를 직접 듣고 인식하려면 무료 Gemini AI 키를 연결해 주세요.'
      );
    } else {
      setStatusMsg('마이크를 누르고 찬양 제목·찬송가 번호·가사를 직접 말로 읽어주세요.');
    }
  };

  const handleSaveUpload = async (e) => {
    e.preventDefault();
    if (!upTitle.trim() || !upFile) {
      onNotify('곡 제목과 악보 파일(이미지 또는 PDF)을 모두 선택해 주세요.');
      return;
    }
    const record = {
      id: `sheet_${Date.now()}`,
      title: upTitle.trim(),
      key: upKey.trim(),
      hymnRef: upHymnRef.trim(),
      keywords: upKeywords.trim(),
      filename: upFile.name,
      mimeType: upFile.type || 'image/png',
      blob: upFile,
      introPrint: upIntroPrint || null,
      createdAt: Date.now(),
    };
    await onSaveSheet(record);
    setActiveSelection({ type: 'custom', item: record });
    setUploadOpen(false);
    setUpTitle('');
    setUpKey('');
    setUpHymnRef('');
    setUpKeywords('');
    setUpFile(null);
    setUpIntroPrint(null);
    onNotify(
      record.introPrint
        ? `"${record.title}" 악보와 오프라인 전주 지문을 등록했습니다.`
        : `"${record.title}" 악보를 내 악보함에 등록했습니다.`
    );
  };

  const handleUpdateSheetIntro = useCallback(
    async (sheet, nextIntroPrint) => {
      if (!sheet) return;
      const updated = { ...sheet, introPrint: nextIntroPrint || null };
      await onSaveSheet(updated);
      setActiveSelection((prev) =>
        prev?.type === 'custom' && prev.item?.id === sheet.id
          ? { type: 'custom', item: updated }
          : prev
      );
      onNotify?.(
        nextIntroPrint
          ? `"${sheet.title}" 전주 지문을 저장했습니다. 다음부터 전주 4~6초만 들려줘도 바로 열립니다!`
          : `"${sheet.title}" 전주 지문을 삭제했습니다.`
      );
    },
    [onSaveSheet, onNotify]
  );

  const openUploadPrefilled = (prefillTitle = '', prefillKey = '', prefillRef = '') => {
    setUpTitle(prefillTitle);
    setUpKey(prefillKey);
    setUpHymnRef(prefillRef);
    setUpKeywords(prefillTitle);
    setUpFile(null);
    setUpIntroPrint(null);
    setUploadOpen(true);
  };

  const filteredPublic = useMemo(() => {
    const q = (searchInput || transcript).trim().toLowerCase();
    if (!q) return PUBLIC_HYMNS;
    const hit = matchPraiseLocally(q, []);
    const direct = PUBLIC_HYMNS.filter(
      (h) =>
        h.titleKo.toLowerCase().includes(q) ||
        h.titleEn.toLowerCase().includes(q) ||
        h.hymnRef.includes(q) ||
        h.keywords.some((k) => k.toLowerCase().includes(q)) ||
        (hit?.type === 'public' && hit.item.id === h.id)
    );
    return direct.length > 0 ? direct : PUBLIC_HYMNS;
  }, [searchInput, transcript]);

  const isAnyListening = listening || musicListening;
  const musicRemainingSec = Math.max(0, musicDurationSec - musicElapsedSec);

  return (
    <section className="page-container" aria-label="찬양곡 인식 및 악보">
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
          <h2 className="section-heading">찬양 인식 · 악보</h2>
          <p className="section-sub" style={{ marginBottom: 0 }}>
            다른 폰에서 나오는 노래·반주를 들려주거나, 제목·가사를 말로 불러 악보를 바로 찾을 수 있습니다.
          </p>
        </div>

        <button
          id="praise-upload-sheet-btn"
          type="button"
          className="btn-primary"
          onClick={() => openUploadPrefilled()}
        >
          <Plus size={16} />
          내 악보 등록 (이미지/PDF)
        </button>
      </div>

      {/* Real-time Music & Voice Recognition Hero Card */}
      <div
        className="surface-card"
        style={{
          marginBottom: 22,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 14,
          padding: '20px 18px 22px',
        }}
      >
        {/* Mode Toggle: Speaker Music vs Spoken Lyrics (crisp 2-col grid, never wraps/clips on mobile) */}
        <div
          role="tablist"
          aria-label="찬양 인식 방식 선택"
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            width: '100%',
            maxWidth: 420,
            padding: 4,
            borderRadius: 12,
            backgroundColor: 'var(--bg-muted)',
            border: '1px solid var(--border)',
            gap: 4,
          }}
        >
          <button
            id="praise-mode-music-btn"
            type="button"
            role="tab"
            aria-selected={listenMode === 'music'}
            onClick={() => switchListenMode('music')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              padding: '8px 10px',
              borderRadius: 9,
              border: 'none',
              cursor: 'pointer',
              fontSize: 12.5,
              fontWeight: 700,
              whiteSpace: 'nowrap',
              backgroundColor: listenMode === 'music' ? 'var(--accent)' : 'transparent',
              color: listenMode === 'music' ? '#ffffff' : 'var(--text-secondary)',
            }}
          >
            <Volume2 size={14} />
            <span>노래·반주 듣기</span>
          </button>
          <button
            id="praise-mode-speech-btn"
            type="button"
            role="tab"
            aria-selected={listenMode === 'speech'}
            onClick={() => switchListenMode('speech')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              padding: '8px 10px',
              borderRadius: 9,
              border: 'none',
              cursor: 'pointer',
              fontSize: 12.5,
              fontWeight: 700,
              whiteSpace: 'nowrap',
              backgroundColor: listenMode === 'speech' ? 'var(--accent)' : 'transparent',
              color: listenMode === 'speech' ? '#ffffff' : 'var(--text-secondary)',
            }}
          >
            <Mic size={14} />
            <span>말로 찾기</span>
          </button>
        </div>

        {/* Selectable listening duration (8s / 14s recommended / 20s for slow ballads) */}
        {listenMode === 'music' && !musicListening && !aiLoading && (
          <div
            role="group"
            aria-label="노래 듣기 시간 선택"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              flexWrap: 'wrap',
            }}
          >
            <span style={{ fontSize: 11.5, color: 'var(--text-muted)', fontWeight: 600 }}>
              듣기 시간
            </span>
            {MUSIC_DURATION_OPTIONS.map((opt) => {
              const active = musicDurationSec === opt.sec;
              return (
                <button
                  key={opt.sec}
                  id={`praise-duration-${opt.sec}s-btn`}
                  type="button"
                  onClick={() => handleSelectMusicDuration(opt.sec)}
                  style={{
                    padding: '4px 9px',
                    borderRadius: 999,
                    border: `1px solid ${active ? 'var(--accent)' : 'var(--border)'}`,
                    backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                    color: active ? 'var(--accent)' : 'var(--text-secondary)',
                    fontSize: 11.5,
                    fontWeight: active ? 700 : 500,
                    cursor: 'pointer',
                  }}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        )}

        <button
          id="praise-voice-btn"
          type="button"
          className={`voice-orb ${isAnyListening ? 'listening' : ''}`}
          disabled={aiLoading}
          onClick={() => {
            if (listenMode === 'music') {
              if (musicListening) {
                stopMusicListening(false);
              } else {
                startMusicListening();
              }
            } else if (listening) {
              handleManualStopAndSearch();
            } else {
              startListening();
            }
          }}
          aria-label={
            listenMode === 'music'
              ? musicListening
                ? '지금까지 들은 음악 분석하기'
                : '다른 폰·스피커 노래 듣기 시작'
              : listening
                ? '찬양 듣기 완료 및 검색'
                : '음성으로 찬양곡 인식'
          }
        >
          {aiLoading ? (
            <Loader2 size={28} className="spin" />
          ) : listenMode === 'music' ? (
            musicListening ? (
              <Volume2 size={28} />
            ) : (
              <Music size={28} />
            )
          ) : listening ? (
            <Mic size={28} />
          ) : (
            <MicOff size={28} />
          )}
        </button>

        {/* Live 14-bar audio equalizer during raw music listening */}
        {musicListening && (
          <div
            aria-label="실시간 오디오 입력 크기"
            style={{
              display: 'flex',
              alignItems: 'flex-end',
              justifyContent: 'center',
              gap: 4,
              height: 36,
              padding: '2px 12px',
            }}
          >
            {audioBars.map((pct, idx) => (
              <span
                key={idx}
                style={{
                  width: 5,
                  height: `${Math.max(14, pct)}%`,
                  borderRadius: 999,
                  backgroundColor: musicSignalDetected ? 'var(--accent)' : 'var(--border-strong)',
                  transition: 'height 70ms ease-out',
                }}
              />
            ))}
          </div>
        )}

        <div style={{ textAlign: 'center', width: '100%', maxWidth: 520 }}>
          <div style={{ fontSize: 15.5, fontWeight: 700, minHeight: 22 }}>
            {aiLoading
              ? 'AI가 방금 들은 노래를 분석 중...'
              : musicListening
                ? musicSignalDetected
                  ? `음악 소리 감지됨 · ${musicRemainingSec}초 남음`
                  : `노래 소리를 기다리는 중... (${musicRemainingSec}초)`
                : transcript
                  ? `“${transcript}”`
                  : listenMode === 'music'
                    ? '다른 폰·스피커 노래를 들려주세요'
                    : '찬양 제목이나 가사를 말로 불러보세요'}
          </div>
          <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 4, lineHeight: 1.55 }}>
            {statusMsg}
          </div>

          {/* Cancel button while AI analysis is running so UI never traps the user */}
          {aiLoading && (
            <div style={{ display: 'flex', justifyContent: 'center', marginTop: 10 }}>
              <button
                id="praise-cancel-ai-btn"
                type="button"
                className="btn-secondary"
                style={{ padding: '6px 14px', fontSize: 12.5 }}
                onClick={cancelAiAnalysis}
              >
                분석 취소
              </button>
            </div>
          )}

          {/* Action buttons while Music Listening */}
          {musicListening && (
            <div style={{ display: 'flex', justifyContent: 'center', gap: 8, marginTop: 10 }}>
              {musicElapsedSec >= 2 && (
                <button
                  id="praise-analyze-music-now-btn"
                  type="button"
                  className="btn-primary"
                  style={{ padding: '6px 14px', fontSize: 12.5 }}
                  onClick={() => stopMusicListening(false)}
                >
                  <Sparkles size={13} />
                  <span>지금 바로 곡 분석</span>
                </button>
              )}
              <button
                type="button"
                className="btn-secondary"
                style={{ padding: '6px 12px', fontSize: 12.5 }}
                onClick={() => stopMusicListening(true)}
              >
                취소
              </button>
            </div>
          )}

          {/* Action buttons while Speech Listening */}
          {listening && (
            <div style={{ display: 'flex', justifyContent: 'center', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
              {transcript && (
                <button
                  id="praise-finish-search-btn"
                  type="button"
                  className="btn-primary"
                  style={{ padding: '6px 14px', fontSize: 12.5 }}
                  onClick={handleManualStopAndSearch}
                >
                  <Search size={13} />
                  <span>이 가사로 곡 찾기</span>
                </button>
              )}
              <button
                type="button"
                className="btn-secondary"
                style={{ padding: '6px 12px', fontSize: 12.5 }}
                onClick={() => {
                  stopListening();
                  setStatusMsg('듣기를 중지했습니다.');
                }}
              >
                중지
              </button>
            </div>
          )}

          {/* Recorded audio playback check + vocal-extraction filter playback & manual retry */}
          {listenMode === 'music' && !musicListening && !aiLoading && lastClipUrl && (
            <div
              style={{
                marginTop: 12,
                padding: '10px 12px',
                borderRadius: 10,
                backgroundColor: 'var(--bg-muted)',
                border: '1px solid var(--border)',
                textAlign: 'left',
                display: 'flex',
                flexDirection: 'column',
                gap: 7,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, fontSize: 11.5, color: 'var(--text-muted)' }}>
                <span>방금 녹음된 원음 확인</span>
                {audioDiag?.peakPct != null && <span>입력 음량 {audioDiag.peakPct}%</span>}
              </div>
              <audio controls src={lastClipUrl} style={{ width: '100%', height: 34 }} />

              {lastVocalClipUrl && (
                <>
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                    보이스 추출 필터 적용본 (240~3600Hz · 저음/반주/잡음 감쇠)
                  </div>
                  <audio controls src={lastVocalClipUrl} style={{ width: '100%', height: 34 }} />
                </>
              )}

              {audioDiag?.audioDescription && (
                <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                  AI가 들은 소리: {audioDiag.audioDescription}
                  {audioDiag.vocalFilterUsed ? ' · 보이스 추출 필터 적용' : ''}
                  {audioDiag.usedModel ? ` (${audioDiag.usedModel})` : ''}
                </div>
              )}

              {hasGeminiKey && (
                <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 2 }}>
                  <button
                    id="praise-vocal-retry-btn"
                    type="button"
                    className="btn-secondary"
                    style={{ padding: '5px 11px', fontSize: 12 }}
                    onClick={handleRetryWithVocalFilter}
                  >
                    <Mic size={13} />
                    <span>보이스만 추출해서 다시 분석</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Diagnostic guidance when speaker music yields 0 characters in Speech mode */}
          {listenMode === 'speech' && noSpeechHint && !transcript && (
            <div
              style={{
                marginTop: 12,
                padding: '10px 12px',
                borderRadius: 12,
                backgroundColor: 'var(--accent-soft)',
                border: '1px solid var(--border)',
                fontSize: 12.5,
                lineHeight: 1.55,
                textAlign: 'left',
              }}
            >
              <div style={{ fontWeight: 700, color: 'var(--accent)', marginBottom: 4 }}>
                다른 폰에서 노래를 틀어놓으셨나요?
              </div>
              <div style={{ color: 'var(--text-secondary)' }}>
                일반 음성인식(STT)은 반주·스피커 음악을 배경 잡음으로 걸러내어 글자가 표시되지 않습니다.
                음악을 그대로 들려주려면 <strong>노래·반주 듣기</strong> 모드로 전환해 주세요.
              </div>
              <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn-primary"
                  style={{ padding: '5px 11px', fontSize: 12 }}
                  onClick={() => switchListenMode('music')}
                >
                  <Volume2 size={13} />
                  <span>노래·반주 듣기로 전환</span>
                </button>
              </div>
            </div>
          )}

          {/* Friendly setup guide when in Music mode without any engine */}
          {listenMode === 'music' && !hasAnyMusicEngine && (
            <div
              style={{
                marginTop: 12,
                padding: '11px 13px',
                borderRadius: 12,
                backgroundColor: 'var(--accent-soft)',
                border: '1px solid var(--border)',
                fontSize: 12.5,
                lineHeight: 1.55,
                textAlign: 'left',
              }}
            >
              <div style={{ fontWeight: 700, color: 'var(--accent)', marginBottom: 4 }}>
                스피커 노래·반주 직접 인식 설정
              </div>
              <div style={{ color: 'var(--text-secondary)' }}>
                Google AI Studio 무료 Gemini 키를 연결하면 가사가 나오는 노래를 AI가 직접 듣고 찾아줍니다.
              </div>
              <div style={{ display: 'flex', gap: 8, marginTop: 9, flexWrap: 'wrap' }}>
                {onOpenAiSettings && (
                  <button
                    type="button"
                    className="btn-primary"
                    style={{ padding: '6px 12px', fontSize: 12 }}
                    onClick={onOpenAiSettings}
                  >
                    <Sparkles size={13} />
                    <span>무료 Gemini AI 키 연결</span>
                  </button>
                )}
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ padding: '6px 12px', fontSize: 12 }}
                  onClick={() => switchListenMode('speech')}
                >
                  <Mic size={13} />
                  <span>말로 제목·가사 찾기</span>
                </button>
              </div>
            </div>
          )}

          {/* Toggleable On-Device AI Acceleration (WebGPU Whisper + Chrome Gemini Nano) */}
          {listenMode === 'music' && !musicListening && (
            <div
              style={{
                marginTop: 12,
                padding: '10px 12px',
                borderRadius: 11,
                backgroundColor: onDeviceEnabled ? 'var(--accent-soft)' : 'var(--bg-muted)',
                border: `1px solid ${onDeviceEnabled ? 'var(--accent)' : 'var(--border)'}`,
                textAlign: 'left',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                  <Cpu
                    size={15}
                    style={{
                      color: onDeviceEnabled ? 'var(--accent)' : 'var(--text-muted)',
                      flexShrink: 0,
                    }}
                  />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-primary)' }}>
                      온디바이스 AI 찬양 가속
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                      {deviceCaps
                        ? deviceCaps.hasWebGpu
                          ? `WebGPU GPU 지원${deviceCaps.hasChromeNano ? ' · Gemini Nano 감지' : ''} (권장 기기)`
                          : deviceCaps.hasChromeNano
                            ? 'Chrome 내장 AI (Gemini Nano) 감지'
                            : 'WASM CPU 모드 (고성능 기기 권장)'
                        : '기기 AI 성능 확인 중...'}
                    </div>
                  </div>
                </div>

                <button
                  id="praise-ondevice-toggle-btn"
                  type="button"
                  role="switch"
                  aria-checked={onDeviceEnabled}
                  aria-label="온디바이스 AI 가속 켜기 또는 끄기"
                  onClick={handleToggleOnDeviceAi}
                  style={{
                    flexShrink: 0,
                    padding: '5px 12px',
                    borderRadius: 999,
                    border: '1px solid var(--border-strong)',
                    cursor: 'pointer',
                    fontSize: 12,
                    fontWeight: 700,
                    backgroundColor: onDeviceEnabled ? 'var(--accent)' : 'var(--bg-surface)',
                    color: onDeviceEnabled ? '#ffffff' : 'var(--text-secondary)',
                  }}
                >
                  {onDeviceEnabled ? '켜짐 ON' : '꺼짐 OFF'}
                </button>
              </div>

              {onDeviceEnabled && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 11.5 }}>
                  <div style={{ color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                    보이스 추출 오디오에서 기기 GPU(Whisper)가 먼저 가사를 추출해 내 악보·찬송가를 오프라인으로 즉시 열고, 클라우드 AI 정확도도 함께 높여줍니다. (저사양 기기는 꺼두면 용량·메모리를 쓰지 않습니다)
                  </div>

                  {onDeviceState.status === 'loading' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--accent)', fontWeight: 600 }}>
                        <span>
                          {onDeviceState.fromCache ? '기기 캐시 불러오는 중' : '모델 최초 다운로드 중'} ({onDeviceState.file || '준비 중'})
                        </span>
                        <span>{onDeviceState.progressPct}%</span>
                      </div>
                      <div
                        style={{
                          height: 6,
                          borderRadius: 999,
                          backgroundColor: 'var(--border)',
                          overflow: 'hidden',
                        }}
                      >
                        <div
                          style={{
                            width: `${Math.max(4, Math.min(100, onDeviceState.progressPct))}%`,
                            height: '100%',
                            backgroundColor: 'var(--accent)',
                            transition: 'width 150ms ease',
                          }}
                        />
                      </div>
                    </div>
                  )}

                  {onDeviceState.status === 'error' && onDeviceState.error && (
                    <div
                      style={{
                        color: 'var(--danger, #dc2626)',
                        overflowWrap: 'anywhere',
                        wordBreak: 'break-word',
                        lineHeight: 1.5,
                      }}
                    >
                      오류: {onDeviceState.error}
                    </div>
                  )}

                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                    <span
                      style={{
                        color:
                          onDeviceState.status === 'ready' || modelCachedOnDisk
                            ? 'var(--accent)'
                            : 'var(--text-muted)',
                        fontWeight: 600,
                      }}
                    >
                      {onDeviceState.status === 'ready'
                        ? `✓ 준비 완료 (${onDeviceState.device === 'webgpu' ? 'WebGPU GPU' : 'WASM'} · 기기 저장됨)`
                        : modelCachedOnDisk
                          ? '✓ 기기에 모델 저장됨 (재다운로드 없음 · 오프라인 즉시 로드)'
                          : '최초 1회 약 95MB 모델 저장 (업데이트 후에도 유지됨)'}
                    </span>
                    {onDeviceState.status !== 'ready' && (
                      <button
                        id="praise-ondevice-warmup-btn"
                        type="button"
                        className="btn-secondary"
                        style={{ padding: '4px 10px', fontSize: 11.5 }}
                        onClick={handleWarmupOnDeviceModel}
                      >
                        {onDeviceState.status === 'loading'
                          ? '취소'
                          : modelCachedOnDisk
                            ? '캐시 즉시 로드'
                            : '모델 미리 받기'}
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Optional AudD Audio Fingerprinting setup for pure instrumental intros (전주 인식) */}
          {listenMode === 'music' && !musicListening && (
            <div style={{ marginTop: 10, textAlign: 'left' }}>
              <button
                type="button"
                onClick={() => setAuddPanelOpen((v) => !v)}
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '7px 10px',
                  borderRadius: 9,
                  border: '1px solid var(--border)',
                  backgroundColor: 'transparent',
                  color: 'var(--text-secondary)',
                  fontSize: 12,
                  cursor: 'pointer',
                }}
              >
                <span>
                  {hasAudDToken
                    ? '✓ 전주·음원 지문 인식 (AudD) 연결됨'
                    : '🎹 전주(반주만)로도 찾고 싶다면? 음원 지문 인식(AudD) 설정'}
                </span>
                <span style={{ fontSize: 11, color: 'var(--accent)', fontWeight: 700 }}>
                  {auddPanelOpen ? '닫기' : hasAudDToken ? '변경' : '연결'}
                </span>
              </button>

              {auddPanelOpen && (
                <div
                  style={{
                    marginTop: 6,
                    padding: '10px 12px',
                    borderRadius: 10,
                    backgroundColor: 'var(--bg-muted)',
                    border: '1px solid var(--border)',
                    fontSize: 12,
                    lineHeight: 1.55,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <div style={{ color: 'var(--text-secondary)' }}>
                    Gemini AI는 <strong>가사가 들리는 구간</strong>을 듣고 곡을 찾습니다. 가사 없는{' '}
                    <strong>전주(피아노·밴드 반주만)</strong>를 샤잠(Shazam)처럼 4초 만에 찾으려면{' '}
                    <a
                      href="https://dashboard.audd.io/"
                      target="_blank"
                      rel="noreferrer"
                      style={{ color: 'var(--accent)', fontWeight: 600 }}
                    >
                      AudD 무료 API 토큰 (300회 무료·카드 불필요)
                    </a>
                    을 입력해 두세요.
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <input
                      type="password"
                      value={auddDraft}
                      onChange={(e) => setAuddDraft(e.target.value)}
                      placeholder="AudD API 토큰 붙여넣기"
                      className="search-input"
                      style={{ height: 36, fontSize: 12.5, padding: '0 10px', flex: 1 }}
                    />
                    <button
                      type="button"
                      className="btn-primary"
                      style={{ padding: '0 12px', fontSize: 12 }}
                      onClick={() => {
                        const clean = auddDraft.trim();
                        saveAudDToken(clean);
                        setAuddToken(clean);
                        setAuddPanelOpen(false);
                        onNotify?.(
                          clean
                            ? '전주·음원 지문 인식(AudD) 토큰을 저장했습니다.'
                            : 'AudD 토큰을 해제했습니다.'
                        );
                      }}
                    >
                      저장
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!searchInput.trim()) return;
            setTranscript(searchInput.trim());
            recognizeQuery(searchInput.trim(), true);
          }}
          style={{ display: 'flex', gap: 8, width: '100%', maxWidth: 540 }}
        >
          <div className="search-input-wrap" style={{ flex: 1, marginBottom: 0 }}>
            <Search size={16} />
            <input
              id="praise-search-input"
              type="text"
              className="search-input"
              style={{ height: 42, fontSize: 14 }}
              placeholder='제목·찬송가 번호·가사 입력 (예: "나 같은 죄인 살리신", "305장")'
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
          </div>
          <button type="submit" className="btn-primary" style={{ padding: '0 15px' }}>
            찾기
          </button>
        </form>
      </div>

      {/* AI Identified Result Card (for CCM / copyrighted songs not yet uploaded) */}
      {aiIdentified && !activeSelection && (
        <div
          className="surface-card"
          style={{
            marginBottom: 22,
            borderColor: 'var(--accent)',
            backgroundColor: 'var(--accent-soft)',
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12.5, fontWeight: 700, color: 'var(--accent)' }}>
            <Sparkles size={14} />
            {aiIdentified.source === 'audd'
              ? '음원 지문으로 인식된 찬양'
              : aiIdentified.source === 'gemini-search'
                ? 'AI 가사 + 웹 교차인식 찬양'
                : '인식된 찬양 정보'}
          </div>
          <div style={{ fontSize: 18, fontWeight: 700 }}>
            {aiIdentified.title}
            {aiIdentified.hymnRef ? ` (${aiIdentified.hymnRef})` : ''}
          </div>
          {aiIdentified.heardLyrics && (
            <div
              style={{
                fontSize: 13,
                color: 'var(--text-primary)',
                padding: '7px 10px',
                borderRadius: 8,
                backgroundColor: 'var(--bg-surface)',
                border: '1px solid var(--border)',
              }}
            >
              들린 가사: “{aiIdentified.heardLyrics}”
            </div>
          )}
          {(aiIdentified.artist || aiIdentified.key || aiIdentified.bpm) && (
            <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
              {[
                aiIdentified.artist,
                aiIdentified.key ? `원키 ${aiIdentified.key}` : '',
                aiIdentified.bpm ? `${aiIdentified.bpm} BPM` : '',
              ]
                .filter(Boolean)
                .join(' · ')}
            </div>
          )}
          {aiIdentified.summary && (
            <div style={{ fontSize: 13.5, lineHeight: 1.6 }}>{aiIdentified.summary}</div>
          )}

          {Array.isArray(aiIdentified.candidates) && aiIdentified.candidates.length > 1 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)' }}>
                비슷한 후보 곡 (눌러서 전환)
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {aiIdentified.candidates.map((cand, i) => (
                  <button
                    key={`${cand.title}-${i}`}
                    type="button"
                    className="btn-secondary"
                    style={{ fontSize: 12, padding: '5px 10px' }}
                    onClick={() => {
                      const q = `${cand.title} ${cand.hymnRef || ''}`.trim();
                      setTranscript(cand.title);
                      const hit = matchPraiseLocally(q, customSheets);
                      if (hit) {
                        setActiveSelection(hit);
                      } else {
                        setAiIdentified((prev) => ({
                          ...prev,
                          title: cand.title,
                          artist: cand.artist || prev?.artist || '',
                          hymnRef: cand.hymnRef || '',
                        }));
                      }
                    }}
                  >
                    {cand.title}
                    {cand.artist ? ` · ${cand.artist}` : ''}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
            <button
              type="button"
              className="btn-primary"
              style={{ fontSize: 12.5, padding: '8px 13px' }}
              onClick={() =>
                openUploadPrefilled(aiIdentified.title, aiIdentified.key, aiIdentified.hymnRef)
              }
            >
              <FileImage size={14} />
              이 곡 악보 내 보관함에 등록
            </button>

            <a
              href={`https://www.google.com/search?q=${encodeURIComponent(`${aiIdentified.title} 악보 코드`)}`}
              target="_blank"
              rel="noreferrer"
              className="btn-secondary"
              style={{ fontSize: 12.5, padding: '8px 13px', textDecoration: 'none' }}
            >
              <ExternalLink size={14} />
              웹에서 악보 검색
            </a>

            {aiIdentified.relatedVerse && (
              <button
                type="button"
                className="btn-secondary"
                style={{ fontSize: 12.5, padding: '8px 13px' }}
                onClick={() =>
                  onJumpToVerse(
                    aiIdentified.relatedVerse.bookId,
                    aiIdentified.relatedVerse.chapter,
                    aiIdentified.relatedVerse.verse
                  )
                }
              >
                <BookOpen size={14} />
                관련 말씀 ({formatVerseRef(
                  aiIdentified.relatedVerse.bookId,
                  aiIdentified.relatedVerse.chapter,
                  aiIdentified.relatedVerse.verse
                )})
              </button>
            )}
          </div>
        </div>
      )}

      {/* Active Sheet Viewer: Built-in Public-Domain SVG Staff Score */}
      {activeSelection?.type === 'public' && (
        <div
          id="active-public-sheet"
          className="surface-card"
          style={{ marginBottom: 24, display: 'flex', flexDirection: 'column', gap: 14 }}
        >
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
            <div>
              <span
                style={{
                  fontSize: 11.5,
                  fontWeight: 700,
                  padding: '2px 8px',
                  borderRadius: 999,
                  backgroundColor: 'var(--accent-soft)',
                  color: 'var(--accent)',
                }}
              >
                {activeSelection.item.hymnRef} · 퍼블릭 도메인 악보
              </span>
              <h3 style={{ margin: '6px 0 2px', fontSize: 20, fontWeight: 700 }}>
                {activeSelection.item.titleKo}
              </h3>
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                {activeSelection.item.titleEn} · {activeSelection.item.composer}
              </div>
            </div>

            <button
              type="button"
              className="icon-btn"
              aria-label="악보 닫기"
              onClick={() => setActiveSelection(null)}
            >
              <X size={18} />
            </button>
          </div>

          <SheetMusicSvg key={activeSelection.item.id} hymn={activeSelection.item} />

          {activeSelection.item.relatedVerse && (
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="btn-secondary"
                style={{ fontSize: 12.5, padding: '7px 12px' }}
                onClick={() =>
                  onJumpToVerse(
                    activeSelection.item.relatedVerse.bookId,
                    activeSelection.item.relatedVerse.chapter,
                    activeSelection.item.relatedVerse.verse
                  )
                }
              >
                <BookOpen size={14} />
                관련 말씀 읽기 (
                {formatVerseRef(
                  activeSelection.item.relatedVerse.bookId,
                  activeSelection.item.relatedVerse.chapter,
                  activeSelection.item.relatedVerse.verse
                )}
                )
              </button>
            </div>
          )}
        </div>
      )}

      {/* Active Sheet Viewer: User-Uploaded Sheet Music (Image/PDF) */}
      {activeSelection?.type === 'custom' && (
        <div style={{ marginBottom: 24 }}>
          <CustomSheetViewer
            sheet={activeSelection.item}
            onUpdateIntro={(sig) => handleUpdateSheetIntro(activeSelection.item, sig)}
            onDelete={onDeleteSheet}
            onClose={() => setActiveSelection(null)}
            onNotify={onNotify}
          />
        </div>
      )}

      {/* User's Personal Sheet Music Vault */}
      {customSheets.length > 0 && (
        <div style={{ marginBottom: 24 }}>
          <h3 style={{ margin: '0 0 10px', fontSize: 16.5, fontWeight: 700 }}>
            내 찬양 악보함 ({customSheets.length})
          </h3>
          <div className="book-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(175px, 1fr))' }}>
            {customSheets.map((s) => (
              <button
                key={s.id}
                type="button"
                className={`book-chip ${activeSelection?.item?.id === s.id ? 'active' : ''}`}
                onClick={() => setActiveSelection({ type: 'custom', item: s })}
              >
                <span className="book-chip-name">{s.title}</span>
                <span className="book-chip-meta">
                  {[
                    s.introPrint ? '🎹 전주등록' : '',
                    s.hymnRef,
                    s.key ? `Key ${s.key}` : '',
                    '내 악보',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Built-in Public-Domain Classic Hymns List */}
      <div>
        <h3 style={{ margin: '0 0 6px', fontSize: 16.5, fontWeight: 700 }}>
          기본 수록 고전 찬송가 악보 ({filteredPublic.length}곡)
        </h3>
        <p style={{ margin: '0 0 12px', fontSize: 12.5, color: 'var(--text-muted)' }}>
          저작권이 만료된 고전 찬송가 오선지 악보 · 키 이조(±5) · 멜로디 미리듣기 · 오프라인 전주·화음 인식 지원
        </p>
        <div className="book-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))' }}>
          {filteredPublic.map((h) => (
            <button
              key={h.id}
              type="button"
              className={`book-chip ${activeSelection?.item?.id === h.id ? 'active' : ''}`}
              onClick={() => {
                setActiveSelection({ type: 'public', item: h });
                setAiIdentified(null);
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11, color: 'var(--accent)', fontWeight: 700 }}>
                <Music size={12} />
                {h.hymnRef} · Key {h.key}
              </span>
              <span className="book-chip-name" style={{ marginTop: 3 }}>
                {h.titleKo}
              </span>
              <span className="book-chip-meta">{h.titleEn}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Upload Custom Sheet Music Modal */}
      {uploadOpen && (
        <div className="modal-backdrop" onClick={() => setUploadOpen(false)}>
          <div
            className="modal-panel"
            style={{ width: 'min(520px, 100%)' }}
            role="dialog"
            aria-modal="true"
            aria-label="내 악보 등록"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h2>내 악보 등록 (이미지 · PDF)</h2>
              <button type="button" className="icon-btn" aria-label="닫기" onClick={() => setUploadOpen(false)}>
                <X size={18} />
              </button>
            </div>
            <form className="modal-body" onSubmit={handleSaveUpload} style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
              <div>
                <label className="setting-group-label" htmlFor="sheet-title-input">
                  찬양곡 제목 (필수)
                </label>
                <input
                  id="sheet-title-input"
                  type="text"
                  required
                  value={upTitle}
                  onChange={(e) => setUpTitle(e.target.value)}
                  placeholder="예: 은혜, 주님 다시 오실 때까지"
                  className="search-input"
                  style={{ height: 40, padding: '0 12px', fontSize: 14 }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <label className="setting-group-label" htmlFor="sheet-key-input">
                    키(Key) · 선택
                  </label>
                  <input
                    id="sheet-key-input"
                    type="text"
                    value={upKey}
                    onChange={(e) => setUpKey(e.target.value)}
                    placeholder="예: G, A, Bb"
                    className="search-input"
                    style={{ height: 38, padding: '0 12px', fontSize: 13.5 }}
                  />
                </div>
                <div>
                  <label className="setting-group-label" htmlFor="sheet-ref-input">
                    찬송가 번호/아티스트 · 선택
                  </label>
                  <input
                    id="sheet-ref-input"
                    type="text"
                    value={upHymnRef}
                    onChange={(e) => setUpHymnRef(e.target.value)}
                    placeholder="예: 마커스, 288장"
                    className="search-input"
                    style={{ height: 38, padding: '0 12px', fontSize: 13.5 }}
                  />
                </div>
              </div>

              <div>
                <label className="setting-group-label" htmlFor="sheet-keywords-input">
                  음성 인식용 가사 키워드 (쉼표 구분 · 선택)
                </label>
                <input
                  id="sheet-keywords-input"
                  type="text"
                  value={upKeywords}
                  onChange={(e) => setUpKeywords(e.target.value)}
                  placeholder="예: 내가 누려왔던 모든 것들이, 당연한 것 아니라"
                  className="search-input"
                  style={{ height: 38, padding: '0 12px', fontSize: 13.5 }}
                />
              </div>

              <div>
                <div className="setting-group-label">오프라인 전주 지문 함께 등록 (선택 · 약 1~3KB)</div>
                <IntroFingerprintRecorder
                  introPrint={upIntroPrint}
                  onSaveIntro={async (sig) => {
                    setUpIntroPrint(sig);
                    onNotify?.(
                      sig
                        ? '전주 지문을 추출했습니다. 아래 저장 버튼을 눌러 함께 등록하세요.'
                        : '전주 지문을 해제했습니다.'
                    );
                  }}
                  onNotify={onNotify}
                />
              </div>

              <div>
                <div className="setting-group-label">악보 파일 선택 (JPG / PNG / WebP / PDF)</div>
                <input
                  ref={fileInputRef}
                  id="sheet-file-input"
                  type="file"
                  accept="image/*,.pdf"
                  style={{ display: 'none' }}
                  onChange={(e) => setUpFile(e.target.files?.[0] || null)}
                />
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ width: '100%', padding: '14px' }}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <FileImage size={16} />
                  {upFile ? `선택됨: ${upFile.name}` : '핸드폰에서 악보 이미지 / PDF 고르기'}
                </button>
              </div>

              <div style={{ fontSize: 11.5, color: 'var(--text-muted)', lineHeight: 1.5 }}>
                등록한 악보와 전주 지문은 외부 서버로 전송되지 않고 현재 기기 브라우저(IndexedDB)에만 보관됩니다.
              </div>

              <button type="submit" className="btn-primary" style={{ width: '100%', padding: '11px' }}>
                내 악보함에 저장하기
              </button>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
