import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Loader2,
  Mic,
  MicOff,
  Radio,
  Sparkles,
  X,
} from 'lucide-react';
import { formatVerseRef } from '../data/booksMeta';
import {
  findSpokenPhraseInLocalBible,
  parseSpokenVerseReference,
  resolveVoiceWithGemini,
} from '../utils/voiceJump';

export default function VoiceJumpModal({
  bibleData,
  geminiConfig,
  onJumpToVerse,
  onOpenGeminiSetup,
  onClose,
}) {
  const [listening, setListening] = useState(false);
  const [continuousMode, setContinuousMode] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [manualInput, setManualInput] = useState('');
  const [statusMsg, setStatusMsg] = useState('마이크를 누르고 구절이나 성경 주제를 말해 보세요.');
  const [resolvingAi, setResolvingAi] = useState(false);
  const [lastMatched, setLastMatched] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');

  const recognitionRef = useRef(null);
  const continuousRef = useRef(false);
  const lastJumpKeyRef = useRef('');

  const SpeechRec =
    typeof window !== 'undefined'
      ? window.SpeechRecognition || window.webkitSpeechRecognition
      : null;

  useEffect(() => {
    continuousRef.current = continuousMode;
  }, [continuousMode]);

  const stopRecognition = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      } catch {
        // Ignore already-stopped recognition
      }
      recognitionRef.current = null;
    }
    setListening(false);
  }, []);

  useEffect(() => () => stopRecognition(), [stopRecognition]);

  const handleResolveUtterance = useCallback(
    async (spokenText, isFinal) => {
      const clean = String(spokenText || '').trim();
      if (!clean) return;

      // 1. Instant local Korean spoken verse parser (runs even on interim results!)
      const direct = parseSpokenVerseReference(clean);
      if (direct) {
        const key = `${direct.bookId}:${direct.chapter}:${direct.verse}`;
        if (lastJumpKeyRef.current === key && continuousRef.current) return;
        lastJumpKeyRef.current = key;

        const refLabel = formatVerseRef(direct.bookId, direct.chapter, direct.verse);
        setLastMatched({ ...direct, refLabel });
        setStatusMsg(`${refLabel}으로 바로 이동했습니다.`);
        onJumpToVerse(direct.bookId, direct.chapter, direct.verse);
        if (!continuousRef.current) {
          stopRecognition();
          setTimeout(() => onClose(), 380);
        }
        return;
      }

      if (!isFinal) return;

      // 2. Local Bible phrase search
      const localPhrase = findSpokenPhraseInLocalBible(bibleData, clean);
      if (localPhrase) {
        const refLabel = formatVerseRef(localPhrase.bookId, localPhrase.chapter, localPhrase.verse);
        setLastMatched({ ...localPhrase, refLabel });
        setStatusMsg(`본문 일치: ${refLabel}으로 이동했습니다.`);
        onJumpToVerse(localPhrase.bookId, localPhrase.chapter, localPhrase.verse);
        if (!continuousRef.current) {
          stopRecognition();
          setTimeout(() => onClose(), 420);
        }
        return;
      }

      // 3. Gemini AI semantic resolution (e.g. "다윗과 골리앗 이야기", "팔복")
      if (geminiConfig?.apiKey) {
        setResolvingAi(true);
        setStatusMsg('Gemini AI가 말씀 위치를 찾고 있습니다...');
        try {
          const aiHit = await resolveVoiceWithGemini({
            apiKey: geminiConfig.apiKey,
            model: geminiConfig.model || 'gemini-3.5-flash-lite',
            transcript: clean,
          });
          if (aiHit) {
            const refLabel = formatVerseRef(aiHit.bookId, aiHit.chapter, aiHit.verse);
            setLastMatched({ ...aiHit, refLabel });
            setStatusMsg(`Gemini AI 추천: ${refLabel}${aiHit.reason ? ` (${aiHit.reason})` : ''}`);
            onJumpToVerse(aiHit.bookId, aiHit.chapter, aiHit.verse);
            if (!continuousRef.current) {
              stopRecognition();
              setTimeout(() => onClose(), 650);
            }
          } else {
            setStatusMsg('일치하는 구절을 찾지 못했습니다. "요한복음 3장 16절"처럼 다시 말해 보세요.');
          }
        } catch (err) {
          setErrorMsg(err?.message || 'Gemini AI 분석 중 오류가 발생했습니다.');
        } finally {
          setResolvingAi(false);
        }
      } else {
        setStatusMsg(
          '정확한 구절 주소("로마서 8장 28절")로 말씀하시거나, Gemini AI 키를 연결하면 내용만 말해도 찾아드립니다.'
        );
      }
    },
    [bibleData, geminiConfig, onJumpToVerse, onClose, stopRecognition]
  );

  const startRecognition = useCallback(() => {
    if (!SpeechRec) {
      setErrorMsg('현재 브라우저는 음성 인식을 지원하지 않습니다. 아래 입력창에 말씀이나 주제를 입력해 보세요.');
      return;
    }
    setErrorMsg('');
    lastJumpKeyRef.current = '';
    stopRecognition();

    const rec = new SpeechRec();
    rec.lang = 'ko-KR';
    rec.interimResults = true;
    rec.continuous = continuousRef.current;
    rec.maxAlternatives = 1;

    rec.onstart = () => {
      setListening(true);
      setStatusMsg(
        continuousRef.current
          ? '실시간 연속 듣기 중... 성경 구절이 들리면 자동으로 이동합니다.'
          : '듣고 있습니다... 예: "요한복음 3장 16절", "시편 23편"'
      );
    };

    rec.onresult = (event) => {
      let interim = '';
      let finalChunk = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const res = event.results[i];
        const txt = res[0]?.transcript || '';
        if (res.isFinal) finalChunk += txt;
        else interim += txt;
      }
      const display = (finalChunk || interim).trim();
      if (display) {
        setTranscript(display);
        handleResolveUtterance(display, Boolean(finalChunk));
      }
    };

    rec.onerror = (event) => {
      if (event.error === 'not-allowed') {
        setErrorMsg('마이크 권한이 거부되었습니다. 브라우저 주소창 설정에서 마이크 권한을 허용해 주세요.');
      } else if (event.error === 'no-speech') {
        setStatusMsg('음성이 감지되지 않았습니다. 마이크 버튼을 눌러 다시 말씀해 주세요.');
      } else if (event.error !== 'aborted') {
        setErrorMsg(`음성 인식 오류: ${event.error}`);
      }
      setListening(false);
    };

    rec.onend = () => {
      setListening(false);
      if (continuousRef.current && recognitionRef.current === rec) {
        try {
          rec.start();
        } catch {
          // Ignore restart race
        }
      }
    };

    recognitionRef.current = rec;
    try {
      rec.start();
    } catch (err) {
      setErrorMsg(err?.message || '음성 인식을 시작할 수 없습니다.');
      setListening(false);
    }
  }, [SpeechRec, stopRecognition, handleResolveUtterance]);

  // Auto-start listening when modal opens if browser supports Web Speech API
  useEffect(() => {
    if (!SpeechRec) return undefined;
    const timer = setTimeout(() => {
      startRecognition();
    }, 60);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="modal-backdrop" onClick={() => { stopRecognition(); onClose(); }}>
      <div
        className="modal-panel"
        style={{ width: 'min(520px, 100%)' }}
        role="dialog"
        aria-modal="true"
        aria-label="실시간 음성 구절 이동"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Mic size={18} style={{ color: 'var(--accent)' }} />
            <h2>음성 · AI 구절 바로가기</h2>
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label="닫기"
            onClick={() => {
              stopRecognition();
              onClose();
            }}
          >
            <X size={18} />
          </button>
        </div>

        <div
          className="modal-body"
          style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16 }}
        >
          {/* Animated Mic Button */}
          <button
            id="voice-mic-toggle-btn"
            type="button"
            className={`voice-orb ${listening ? 'listening' : ''}`}
            onClick={listening ? stopRecognition : startRecognition}
            aria-label={listening ? '음성 인식 중지' : '음성 인식 시작'}
          >
            {resolvingAi ? (
              <Loader2 size={28} className="spin" />
            ) : listening ? (
              <Mic size={28} />
            ) : (
              <MicOff size={28} />
            )}
          </button>

          <div style={{ textAlign: 'center', width: '100%' }}>
            <div style={{ fontSize: 15.5, fontWeight: 700, minHeight: 24, marginBottom: 4 }}>
              {transcript ? `“${transcript}”` : '말씀을 들려주세요'}
            </div>
            <div style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              {statusMsg}
            </div>
          </div>

          {lastMatched && (
            <button
              type="button"
              className="btn-secondary"
              style={{
                width: '100%',
                justifyContent: 'space-between',
                borderColor: 'var(--sage)',
                backgroundColor: 'var(--sage-soft)',
                color: 'var(--sage)',
              }}
              onClick={() => {
                onJumpToVerse(lastMatched.bookId, lastMatched.chapter, lastMatched.verse);
                stopRecognition();
                onClose();
              }}
            >
              <strong>최근 이동: {lastMatched.refLabel}</strong>
              <ArrowRight size={15} />
            </button>
          )}

          {errorMsg && (
            <div
              style={{
                width: '100%',
                padding: '10px 13px',
                borderRadius: 10,
                backgroundColor: 'var(--danger-soft)',
                color: 'var(--danger)',
                fontSize: 13,
              }}
            >
              {errorMsg}
            </div>
          )}

          {/* Continuous Sermon Mode Toggle */}
          <label
            style={{
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '11px 14px',
              borderRadius: 12,
              backgroundColor: 'var(--bg-subtle)',
              fontSize: 13.5,
              cursor: 'pointer',
            }}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Radio size={16} style={{ color: continuousMode ? 'var(--sage)' : 'var(--text-muted)' }} />
              <span>
                <strong>연속 인식 모드 (예배·설교용)</strong>
                <span style={{ display: 'block', fontSize: 11.5, color: 'var(--text-muted)' }}>
                  구절이 들릴 때마다 창을 닫지 않고 계속 자동 이동
                </span>
              </span>
            </span>
            <input
              type="checkbox"
              checked={continuousMode}
              onChange={(e) => {
                setContinuousMode(e.target.checked);
                continuousRef.current = e.target.checked;
              }}
              style={{ width: 17, height: 17, accentColor: 'var(--accent)' }}
            />
          </label>

          {/* Natural-language text fallback + AI status */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!manualInput.trim()) return;
              setTranscript(manualInput.trim());
              handleResolveUtterance(manualInput.trim(), true);
              setManualInput('');
            }}
            style={{ display: 'flex', gap: 8, width: '100%' }}
          >
            <input
              id="voice-fallback-input"
              type="text"
              value={manualInput}
              onChange={(e) => setManualInput(e.target.value)}
              placeholder='직접 입력도 가능 (예: "시편 23편", "다윗과 골리앗")'
              className="search-input"
              style={{ height: 40, padding: '0 12px', fontSize: 13.5, flex: 1 }}
            />
            <button type="submit" className="btn-primary" style={{ padding: '0 14px' }}>
              이동
            </button>
          </form>

          {!geminiConfig?.apiKey && (
            <button
              type="button"
              className="btn-secondary"
              style={{ width: '100%', fontSize: 12.5, padding: '9px 12px' }}
              onClick={() => {
                stopRecognition();
                onOpenGeminiSetup();
              }}
            >
              <Sparkles size={14} style={{ color: 'var(--accent)' }} />
              Gemini AI 연결하면 내용만 말해도(“팔복”, “사랑장”) 바로 찾아줍니다
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
