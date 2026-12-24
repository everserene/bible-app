import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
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
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { PUBLIC_HYMNS } from '../data/publicHymns';
import { formatVerseRef } from '../data/booksMeta';
import { identifyPraiseWithGemini, matchPraiseLocally } from '../utils/hymnRecognizer';
import SheetMusicSvg from './SheetMusicSvg';

function CustomSheetViewer({ sheet, onDelete, onClose }) {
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

export default function PraiseView({
  customSheets = [],
  geminiConfig,
  onSaveSheet,
  onDeleteSheet,
  onJumpToVerse,
  onNotify,
}) {
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [statusMsg, setStatusMsg] = useState(
    '마이크를 누르고 찬양 제목·찬송가 번호·가사 한 소절을 불러보세요.'
  );
  const [aiLoading, setAiLoading] = useState(false);
  const [aiIdentified, setAiIdentified] = useState(null);
  const [activeSelection, setActiveSelection] = useState(null); // { type: 'public'|'custom', item }

  // Upload custom sheet modal state
  const [uploadOpen, setUploadOpen] = useState(false);
  const [upTitle, setUpTitle] = useState('');
  const [upKey, setUpKey] = useState('');
  const [upHymnRef, setUpHymnRef] = useState('');
  const [upKeywords, setUpKeywords] = useState('');
  const [upFile, setUpFile] = useState(null);

  const recognitionRef = useRef(null);
  const wantListeningRef = useRef(false);
  const restartTimerRef = useRef(null);
  const accumulatedRef = useRef('');
  const latestDisplayRef = useRef('');
  const fileInputRef = useRef(null);

  const SpeechRec =
    typeof window !== 'undefined'
      ? window.SpeechRecognition || window.webkitSpeechRecognition
      : null;

  const stopListening = useCallback(() => {
    wantListeningRef.current = false;
    if (restartTimerRef.current) {
      clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.onresult = null;
        recognitionRef.current.stop();
      } catch {
        // Ignore already stopped
      }
      recognitionRef.current = null;
    }
    setListening(false);
  }, []);

  useEffect(() => () => stopListening(), [stopListening]);

  const recognizeQuery = useCallback(
    async (rawQuery, isFinal = true) => {
      const clean = String(rawQuery || '').trim();
      if (!clean) return;

      // 1 & 2. Instant match against user's uploaded sheets & built-in public-domain hymns
      const localHit = matchPraiseLocally(clean, customSheets);
      if (localHit) {
        setActiveSelection(localHit);
        setAiIdentified(null);
        const title = localHit.type === 'custom' ? localHit.item.title : localHit.item.titleKo;
        setStatusMsg(`인식 완료: "${title}" 악보를 열었습니다.`);
        stopListening();
        return;
      }

      if (!isFinal) return;

      // 3. Gemini AI identification for any modern CCM / Korean hymn
      if (geminiConfig?.apiKey) {
        setAiLoading(true);
        setStatusMsg('Gemini AI가 찬양곡 정보를 찾고 있습니다...');
        try {
          const info = await identifyPraiseWithGemini({
            apiKey: geminiConfig.apiKey,
            model: geminiConfig.model || 'gemini-3.5-flash-lite',
            transcript: clean,
          });
          if (info) {
            setAiIdentified(info);
            // Also re-check if AI-resolved canonical title matches any built-in or user sheet!
            const secondHit = matchPraiseLocally(
              `${info.title} ${info.hymnRef}`,
              customSheets
            );
            if (secondHit) {
              setActiveSelection(secondHit);
              setStatusMsg(`AI 인식 완료: "${info.title}" 악보를 바로 열었습니다.`);
            } else {
              setActiveSelection(null);
              setStatusMsg(
                `곡 인식: "${info.title}" — 내 악보함에 등록하거나 아래에서 악보를 찾아보세요.`
              );
            }
          } else {
            setStatusMsg('일치하는 찬양곡을 찾지 못했습니다. 제목이나 가사를 조금 더 또렷하게 말해 보세요.');
          }
        } catch (err) {
          setStatusMsg(err?.message || 'AI 찬양 인식 중 오류가 발생했습니다.');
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
            '기본 수록 고전 찬송가(12곡)나 내 악보함에 없는 곡입니다. 악보 이미지를 내 악보함에 등록해 두면 다음부터 음성으로 바로 열립니다.',
        });
        setStatusMsg(`"${clean}" — 내 악보함에 등록하거나 외부 검색으로 악보를 확인해 보세요.`);
      }
    },
    [customSheets, geminiConfig, stopListening]
  );

  const launchRecognitionSession = useCallback(
    function launchSession() {
      if (!wantListeningRef.current || !SpeechRec) return;

      const rec = new SpeechRec();
      rec.lang = 'ko-KR';
      rec.interimResults = true;
      rec.continuous = true;
      rec.maxAlternatives = 1;

      rec.onstart = () => {
        setListening(true);
        setStatusMsg(
          accumulatedRef.current
            ? '계속 듣고 있습니다... 가사를 이어서 불러주시거나 마이크를 눌러 검색하세요.'
            : '계속 듣고 있습니다... 찬양 제목이나 가사를 한 소절 이상 편하게 불러주세요.'
        );
      };

      rec.onresult = (ev) => {
        if (!wantListeningRef.current) return;
        let interim = '';
        let newlyFinal = '';
        for (let i = ev.resultIndex; i < ev.results.length; i += 1) {
          const t = ev.results[i][0]?.transcript || '';
          if (ev.results[i].isFinal) newlyFinal += ` ${t}`;
          else interim += ` ${t}`;
        }
        if (newlyFinal.trim()) {
          accumulatedRef.current = `${accumulatedRef.current} ${newlyFinal}`
            .replace(/\s+/g, ' ')
            .trim()
            .slice(-110);
        }
        const combined = `${accumulatedRef.current} ${interim}`.replace(/\s+/g, ' ').trim();
        if (combined) {
          latestDisplayRef.current = combined;
          setTranscript(combined);
          // Check local sheets & built-in hymns in real time without cutting off listening!
          recognizeQuery(combined, false);
        }
      };

      rec.onerror = (ev) => {
        const code = ev?.error || '';
        // Ignore brief pauses between sung phrases so the mic never shuts off mid-song
        if (code === 'no-speech' || code === 'aborted') return;
        wantListeningRef.current = false;
        setListening(false);
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          setStatusMsg('마이크 권한을 허용해 주세요.');
        } else {
          setStatusMsg(`음성 인식 오류: ${code}`);
        }
      };

      rec.onend = () => {
        recognitionRef.current = null;
        // On Android Chrome, SpeechRecognition often ends after a breath/pause — auto-restart seamlessly!
        if (wantListeningRef.current) {
          restartTimerRef.current = setTimeout(() => {
            launchSession();
          }, 220);
        } else {
          setListening(false);
        }
      };

      recognitionRef.current = rec;
      try {
        rec.start();
      } catch {
        if (wantListeningRef.current) {
          restartTimerRef.current = setTimeout(() => {
            launchSession();
          }, 350);
        } else {
          setListening(false);
        }
      }
    },
    [SpeechRec, recognizeQuery]
  );

  const startListening = () => {
    if (!SpeechRec) {
      setStatusMsg('현재 브라우저에서 음성 인식을 지원하지 않습니다. 아래 검색창에 가사나 제목을 입력해 보세요.');
      return;
    }
    stopListening();
    accumulatedRef.current = '';
    latestDisplayRef.current = '';
    setTranscript('');
    setAiIdentified(null);
    wantListeningRef.current = true;
    setListening(true);
    launchRecognitionSession();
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
    onNotify(`"${record.title}" 악보를 내 악보함에 등록했습니다.`);
  };

  const openUploadPrefilled = (prefillTitle = '', prefillKey = '', prefillRef = '') => {
    setUpTitle(prefillTitle);
    setUpKey(prefillKey);
    setUpHymnRef(prefillRef);
    setUpKeywords(prefillTitle);
    setUpFile(null);
    setUploadOpen(true);
  };

  const filteredPublic = useMemo(() => {
    const q = searchInput.trim().toLowerCase();
    if (!q) return PUBLIC_HYMNS;
    return PUBLIC_HYMNS.filter(
      (h) =>
        h.titleKo.toLowerCase().includes(q) ||
        h.titleEn.toLowerCase().includes(q) ||
        h.hymnRef.includes(q) ||
        h.keywords.some((k) => k.toLowerCase().includes(q))
    );
  }, [searchInput]);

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
            찬양 제목이나 가사를 들려주면 고전 찬송가 악보(이조·멜로디 재생)나 내 악보함 파일을 바로 열어줍니다.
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

      {/* Real-time Voice Recognition Hero Card */}
      <div
        className="surface-card"
        style={{
          marginBottom: 22,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 14,
          padding: '22px 18px',
        }}
      >
        <button
          id="praise-voice-btn"
          type="button"
          className={`voice-orb ${listening ? 'listening' : ''}`}
          onClick={listening ? handleManualStopAndSearch : startListening}
          aria-label={listening ? '찬양 듣기 완료 및 검색' : '음성으로 찬양곡 인식'}
        >
          {aiLoading ? (
            <Loader2 size={28} className="spin" />
          ) : listening ? (
            <Mic size={28} />
          ) : (
            <MicOff size={28} />
          )}
        </button>

        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: 15.5, fontWeight: 700, minHeight: 22 }}>
            {transcript ? `“${transcript}”` : '찬양 제목이나 가사를 불러보세요'}
          </div>
          <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 4 }}>
            {statusMsg}
          </div>
          {listening && (
            <div style={{ display: 'flex', justifyContent: 'center', gap: 8, marginTop: 10 }}>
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
            인식된 찬양 정보
          </div>
          <div style={{ fontSize: 18, fontWeight: 700 }}>
            {aiIdentified.title}
            {aiIdentified.hymnRef ? ` (${aiIdentified.hymnRef})` : ''}
          </div>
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
            onDelete={onDeleteSheet}
            onClose={() => setActiveSelection(null)}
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
                  {[s.hymnRef, s.key ? `Key ${s.key}` : '', '내 악보'].filter(Boolean).join(' · ')}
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
          저작권이 만료된 고전 찬송가 오선지 악보 · 키 이조(±5) · 멜로디 미리듣기 지원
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
                등록한 악보는 외부 서버로 전송되지 않고 현재 기기 브라우저(IndexedDB)에만 개인 보관됩니다.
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
