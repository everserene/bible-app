import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  KeyRound,
  Languages,
  Loader2,
  NotebookPen,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import { BOOKS_META, formatVerseRef, makeVerseKey } from '../data/booksMeta';
import {
  askGeminiBibleStudy,
  fetchStrongDefinition,
  fetchVerseStudyBundle,
  loadCachedAiStudyMessages,
  saveCachedAiStudyMessages,
} from '../utils/studyApi';

const QUICK_AI_PROMPTS = [
  {
    id: 'original',
    label: '원어·문맥 해설',
    prompt:
      '이 구절의 핵심 히브리어/헬라어 원어 단어들(원어 표기, 한글 발음, 스트롱 번호, 원뜻)과 앞뒤 문맥, 핵심 신학적 의미를 이해하기 쉽게 정리해 주세요.',
  },
  {
    id: 'compare',
    label: '한·영·원어 비교',
    prompt:
      '한국어(개역개정)와 영어(WEB/KJV), 그리고 원어 표현 사이에 어떤 뉘앙스 차이나 강조점이 있는지 비교해서 설명해 주세요.',
  },
  {
    id: 'devotion',
    label: '묵상과 적용 기도',
    prompt:
      '이 말씀을 오늘 삶에 적용할 수 있는 짧은 묵상 포인트 2가지와 진심 어린 짧은 기도문을 작성해 주세요.',
  },
];

function buildGeminiAppPrompt(verseContext, instruction) {
  const lines = [
    `[${verseContext.ref} 성경 구절 심화 해설 요청]`,
    '',
    verseContext.korean ? `• 한국어(${verseContext.koreanName}): ${verseContext.korean}` : '',
    verseContext.web ? `• 영어(WEB): ${verseContext.web}` : '',
    verseContext.kjv ? `• 영어(KJV): ${verseContext.kjv}` : '',
    verseContext.originalPlain
      ? `• 원어(${verseContext.originalLangLabel}): ${verseContext.originalPlain}`
      : '',
    verseContext.strongsList?.length
      ? `• 주요 원어 단어: ${verseContext.strongsList.join(', ')}`
      : '',
    '',
    `요청: ${instruction}`,
  ].filter((line, i, arr) => !(line === '' && arr[i - 1] === ''));
  return lines.join('\n').trim();
}

function renderFormattedLines(text) {
  const lines = String(text || '').split('\n');
  return lines.map((line, idx) => {
    const trimmed = line.trim();
    if (!trimmed) return <div key={idx} style={{ height: 8 }} />;

    const parts = line.split(/(\*\*[^*]+\*\*)/g).map((seg, sIdx) => {
      if (seg.startsWith('**') && seg.endsWith('**') && seg.length > 4) {
        return <strong key={sIdx}>{seg.slice(2, -2)}</strong>;
      }
      return <React.Fragment key={sIdx}>{seg}</React.Fragment>;
    });

    if (trimmed.startsWith('### ') || trimmed.startsWith('## ')) {
      return (
        <div
          key={idx}
          style={{
            fontWeight: 700,
            fontSize: 14.5,
            color: 'var(--accent)',
            marginTop: idx === 0 ? 0 : 10,
            marginBottom: 4,
          }}
        >
          {trimmed.replace(/^#{2,3}\s+/, '')}
        </div>
      );
    }

    return (
      <div key={idx} style={{ lineHeight: 1.7 }}>
        {parts}
      </div>
    );
  });
}

export default function VerseStudyModal({
  bookId,
  chapter,
  verse,
  totalVerses,
  koreanText,
  activeTranslationName,
  initialTab = 'languages',
  geminiConfig,
  onSaveGeminiConfig,
  onChangeVerse,
  onSaveAiToNote,
  onNotify,
  onClose,
}) {
  const [tab, setTab] = useState(initialTab); // 'languages' | 'ai'
  const [studyState, setStudyState] = useState({
    key: '',
    loading: true,
    error: '',
    bundle: null,
  });

  // Strong's Lexicon detail state
  const [selectedToken, setSelectedToken] = useState(null);
  const [dictState, setDictState] = useState({
    code: '',
    loading: false,
    error: '',
    entry: null,
  });

  // Gemini App quick-launch state
  const [copiedId, setCopiedId] = useState('');
  const [customAppQuestion, setCustomAppQuestion] = useState('');

  // Optional Gemini API Key state (for in-app responses)
  const [keyDraft, setKeyDraft] = useState(geminiConfig?.apiKey || '');
  const [modelDraft, setModelDraft] = useState(geminiConfig?.model || 'gemini-3.5-flash-lite');
  const [showApiPanel, setShowApiPanel] = useState(Boolean(geminiConfig?.apiKey));
  const [editingKey, setEditingKey] = useState(false);
  const [aiMessagesByKey, setAiMessagesByKey] = useState({});
  const [aiInput, setAiInput] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState('');

  const verseRef = formatVerseRef(bookId, chapter, verse);
  const verseKey = makeVerseKey(bookId, chapter, verse);
  const bookMeta = BOOKS_META[bookId];
  const isOT = bookMeta?.testament === 'OT';
  const hasApiKey = Boolean(geminiConfig?.apiKey);

  const aiMessages = useMemo(
    () => aiMessagesByKey[verseKey] ?? loadCachedAiStudyMessages(verseKey),
    [aiMessagesByKey, verseKey]
  );

  // Fetch WEB + KJV + WLCa/SBLGNT for the selected verse
  useEffect(() => {
    let cancelled = false;
    fetchVerseStudyBundle(bookId, chapter, verse)
      .then((bundle) => {
        if (!cancelled) {
          setStudyState({ key: verseKey, loading: false, error: '', bundle });
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setStudyState({
            key: verseKey,
            loading: false,
            error: err?.message || '영어·원어 데이터를 불러오지 못했습니다.',
            bundle: null,
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [bookId, chapter, verse, verseKey]);

  const bundle = studyState.key === verseKey ? studyState.bundle : null;

  const handleSelectWordToken = async (tok) => {
    setSelectedToken(tok);
    const primaryCode = tok.strongs?.[0];
    if (!primaryCode) {
      setDictState({
        code: '',
        loading: false,
        error: '이 단어에는 연결된 스트롱 번호가 없습니다.',
        entry: null,
      });
      return;
    }
    setDictState({ code: primaryCode, loading: true, error: '', entry: null });
    try {
      const entry = await fetchStrongDefinition(primaryCode);
      setDictState({ code: primaryCode, loading: false, error: '', entry });
    } catch (err) {
      setDictState({
        code: primaryCode,
        loading: false,
        error: err?.message || '원어 사전을 불러오지 못했습니다.',
        entry: null,
      });
    }
  };

  const verseContext = useMemo(() => {
    const strongsList = (bundle?.tokens || [])
      .filter((t) => t.strongs?.length)
      .slice(0, 18)
      .map((t) => `${t.word}(${t.strongs.join('/')}${t.morphKo ? `, ${t.morphKo}` : ''})`);
    return {
      ref: verseRef,
      korean: koreanText,
      koreanName: activeTranslationName,
      web: bundle?.webText || '',
      kjv: bundle?.kjvText || '',
      originalPlain: bundle?.originalPlain || '',
      originalLangLabel: bundle?.originalLangLabel || (isOT ? '히브리어' : '헬라어'),
      strongsList,
    };
  }, [verseRef, koreanText, activeTranslationName, bundle, isOT]);

  const handleOpenInGeminiApp = async (instruction, tag = 'default', shouldOpen = true) => {
    const fullPrompt = buildGeminiAppPrompt(verseContext, instruction);
    try {
      await navigator.clipboard.writeText(fullPrompt);
      setCopiedId(tag);
      setTimeout(() => setCopiedId(''), 2200);
      onNotify?.(
        shouldOpen
          ? '본문·원어 질문이 복사되었습니다! 열린 Gemini에 붙여넣기 하세요.'
          : '본문·원어 질문을 클립보드에 복사했습니다.'
      );
    } catch {
      onNotify?.('클립보드 자동 복사가 차단되었습니다. 아래 텍스트를 복사해 주세요.');
    }
    if (shouldOpen) {
      window.open('https://gemini.google.com/app', '_blank', 'noopener,noreferrer');
    }
  };

  const handleSaveKey = () => {
    const clean = keyDraft.replace(/\s+/g, '');
    onSaveGeminiConfig({ apiKey: clean, model: modelDraft });
    if (clean) {
      setEditingKey(false);
      setShowApiPanel(true);
    }
  };

  const handleAskGeminiApi = async (promptText) => {
    const cleanPrompt = promptText.trim();
    if (!cleanPrompt || aiLoading) return;
    if (!geminiConfig?.apiKey) {
      await handleOpenInGeminiApp(cleanPrompt, 'custom', true);
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setTab('ai');
      setShowApiPanel(true);
      setAiError(
        '오프라인 상태에서는 새 AI 질문을 보낼 수 없습니다. 이전에 확인한 해설은 오프라인에서도 그대로 열람할 수 있습니다.'
      );
      return;
    }

    setTab('ai');
    setShowApiPanel(true);
    setAiError('');
    const currentHistory = aiMessages;
    const nextHistory = [...currentHistory, { role: 'user', text: cleanPrompt }];
    setAiMessagesByKey((prev) => ({ ...prev, [verseKey]: nextHistory }));
    setAiInput('');
    setAiLoading(true);

    try {
      const reply = await askGeminiBibleStudy({
        apiKey: geminiConfig.apiKey,
        model: geminiConfig.model || 'gemini-3.5-flash-lite',
        verseContext,
        history: currentHistory,
        userPrompt: cleanPrompt,
      });
      const completed = [...nextHistory, { role: 'model', text: reply }];
      setAiMessagesByKey((prev) => ({ ...prev, [verseKey]: completed }));
      saveCachedAiStudyMessages(verseKey, completed);
    } catch (err) {
      setAiError(err?.message || 'Gemini AI 호출 중 오류가 발생했습니다.');
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-panel"
        style={{ width: 'min(740px, 100%)', maxHeight: 'min(90vh, 840px)' }}
        role="dialog"
        aria-modal="true"
        aria-label="영어 · 원어 · Gemini AI 구절 연구"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header with verse stepper */}
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            <Languages size={18} style={{ color: 'var(--accent)', flexShrink: 0 }} />
            <h2 style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {verseRef} 연구
            </h2>
            {totalVerses > 1 && (
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 2, marginLeft: 4 }}>
                <button
                  type="button"
                  className="icon-btn"
                  style={{ width: 28, height: 28 }}
                  disabled={verse <= 1}
                  aria-label="이전 절"
                  onClick={() => onChangeVerse(verse - 1)}
                >
                  <ChevronLeft size={16} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  style={{ width: 28, height: 28 }}
                  disabled={verse >= totalVerses}
                  aria-label="다음 절"
                  onClick={() => onChangeVerse(verse + 1)}
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            )}
          </div>
          <button type="button" className="icon-btn" aria-label="닫기" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Korean Base Verse Card */}
          {koreanText && (
            <div
              style={{
                padding: '13px 15px',
                borderRadius: 12,
                backgroundColor: 'var(--bg-subtle)',
                borderLeft: '3px solid var(--accent)',
              }}
            >
              <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--accent)', marginBottom: 4 }}>
                {verseRef} · {activeTranslationName}
              </div>
              <div className="font-scripture-serif" style={{ fontSize: 15.5, lineHeight: 1.7 }}>
                {koreanText}
              </div>
            </div>
          )}

          {/* Mode Tabs */}
          <div className="segmented-tabs" style={{ width: '100%' }}>
            <button
              id="study-tab-languages"
              type="button"
              className={`segmented-tab ${tab === 'languages' ? 'active' : ''}`}
              style={{ flex: 1, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
              onClick={() => setTab('languages')}
            >
              <BookOpen size={15} />
              영어 · {isOT ? '히브리어' : '헬라어'} 원어
            </button>
            <button
              id="study-tab-ai"
              type="button"
              className={`segmented-tab ${tab === 'ai' ? 'active' : ''}`}
              style={{ flex: 1, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
              onClick={() => setTab('ai')}
            >
              <Sparkles size={15} />
              Gemini AI 해설
            </button>
          </div>

          {/* TAB 1: English + Original Hebrew/Greek + Strong's Lexicon */}
          {tab === 'languages' && (
            <>
              {studyState.loading ? (
                <div style={{ textAlign: 'center', padding: '36px 16px', color: 'var(--text-secondary)' }}>
                  <Loader2 size={22} className="spin" style={{ marginBottom: 8 }} />
                  <div style={{ fontSize: 14 }}>
                    영어(WEB/KJV) 및 {isOT ? '히브리어(WLC)' : '헬라어(SBLGNT)'} 원어 데이터를 불러오는 중...
                  </div>
                </div>
              ) : studyState.error ? (
                <div
                  style={{
                    padding: '14px',
                    borderRadius: 12,
                    backgroundColor: 'var(--danger-soft)',
                    color: 'var(--danger)',
                    fontSize: 13.5,
                  }}
                >
                  {studyState.error}
                </div>
              ) : (
                <>
                  {/* English Parallel Cards */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {bundle?.webText && (
                      <div className="study-card">
                        <div className="study-card-label">영어 · WEB (World English Bible)</div>
                        <div style={{ fontSize: 14.5, lineHeight: 1.65 }}>{bundle.webText}</div>
                      </div>
                    )}
                    {bundle?.kjvText && (
                      <div className="study-card">
                        <div className="study-card-label">영어 · KJV (King James Version)</div>
                        <div style={{ fontSize: 14.5, lineHeight: 1.65, color: 'var(--text-secondary)' }}>
                          {bundle.kjvText}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Original Hebrew / Greek Script + Interactive Word Chips */}
                  <div className="study-card">
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        flexWrap: 'wrap',
                        marginBottom: 10,
                      }}
                    >
                      <span className="study-card-label" style={{ marginBottom: 0 }}>
                        원어 · {bundle?.originalLangLabel}
                      </span>
                      <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        단어를 누르면 원어 사전(BDB/Thayer)이 열립니다
                      </span>
                    </div>

                    {!bundle?.originalPlain ? (
                      <div style={{ fontSize: 13.5, color: 'var(--text-muted)', lineHeight: 1.6 }}>
                        이 절의 원어 사본 절 번호가 한국어 성경과 다를 수 있습니다(인접 절을 확인해 주세요).
                      </div>
                    ) : (
                      <>
                        <div
                          dir={isOT ? 'rtl' : 'ltr'}
                          className="original-script-line"
                          style={{
                            fontSize: isOT ? 23 : 19,
                            lineHeight: 1.8,
                            padding: '10px 12px',
                            borderRadius: 10,
                            backgroundColor: 'var(--bg-page)',
                            marginBottom: 12,
                          }}
                        >
                          {bundle.originalPlain}
                        </div>

                        <div
                          dir={isOT ? 'rtl' : 'ltr'}
                          style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}
                        >
                          {bundle.tokens.map((tok, idx) => {
                            const isSelected = selectedToken === tok;
                            return (
                              <button
                                key={`${tok.word}-${idx}`}
                                type="button"
                                className={`word-chip ${isSelected ? 'active' : ''}`}
                                onClick={() => handleSelectWordToken(tok)}
                              >
                                <span
                                  className="word-chip-orig"
                                  style={{ fontSize: isOT ? 18 : 15 }}
                                >
                                  {tok.word}
                                </span>
                                {tok.strongs[0] && (
                                  <span className="word-chip-code">{tok.strongs[0]}</span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </>
                    )}
                  </div>

                  {/* Selected Word Lexicon Panel */}
                  {selectedToken && (
                    <div
                      className="study-card"
                      style={{ borderColor: 'var(--accent)', backgroundColor: 'var(--bg-page)' }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                          flexWrap: 'wrap',
                          marginBottom: 8,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
                          <strong style={{ fontSize: isOT ? 22 : 18 }}>{selectedToken.word}</strong>
                          {selectedToken.strongs.map((s) => (
                            <span
                              key={s}
                              style={{
                                fontSize: 12,
                                fontWeight: 700,
                                padding: '2px 7px',
                                borderRadius: 6,
                                backgroundColor: 'var(--accent-soft)',
                                color: 'var(--accent)',
                              }}
                            >
                              {s}
                            </span>
                          ))}
                          {selectedToken.morphKo && (
                            <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                              {selectedToken.morphKo}
                            </span>
                          )}
                        </div>

                        <button
                          type="button"
                          className="btn-secondary"
                          style={{ padding: '5px 10px', fontSize: 12 }}
                          onClick={() =>
                            handleAskGeminiApi(
                              `${verseRef}에 나오는 원어 단어 "${selectedToken.word}" (${selectedToken.strongs.join(', ')})의 발음, 어원, 문법, 이 구절에서의 깊은 의미를 한국어로 자세히 설명해 주세요.`
                            )
                          }
                        >
                          <Sparkles size={13} />
                          Gemini로 한국어 해설
                        </button>
                      </div>

                      {dictState.loading ? (
                        <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                          원어 사전을 조회하는 중...
                        </div>
                      ) : dictState.error ? (
                        <div style={{ fontSize: 13, color: 'var(--danger)' }}>{dictState.error}</div>
                      ) : dictState.entry ? (
                        <div
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 6,
                            fontSize: 13.5,
                            lineHeight: 1.6,
                          }}
                        >
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, color: 'var(--text-secondary)' }}>
                            {dictState.entry.transliteration && (
                              <span>
                                음역: <strong>{dictState.entry.transliteration}</strong>
                              </span>
                            )}
                            {dictState.entry.phonetic && (
                              <span>
                                발음: <strong>[{dictState.entry.phonetic}]</strong>
                              </span>
                            )}
                            {dictState.entry.partOfSpeech && (
                              <span>품사: {dictState.entry.partOfSpeech}</span>
                            )}
                          </div>

                          {dictState.entry.definitions.length > 0 && (
                            <ol style={{ margin: '4px 0 4px 18px', padding: 0 }}>
                              {dictState.entry.definitions.map((d, i) => (
                                <li key={i} style={{ marginBottom: 2 }}>
                                  {d}
                                </li>
                              ))}
                            </ol>
                          )}

                          {dictState.entry.strongsSummary && (
                            <div
                              style={{
                                marginTop: 4,
                                paddingTop: 6,
                                borderTop: '1px solid var(--border)',
                                fontSize: 12.5,
                                color: 'var(--text-secondary)',
                              }}
                            >
                              <strong>Strong&apos;s 요약:</strong> {dictState.entry.strongsSummary}
                            </div>
                          )}

                          {dictState.entry.fallbackText && (
                            <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                              {dictState.entry.fallbackText}
                            </div>
                          )}
                        </div>
                      ) : null}
                    </div>
                  )}
                </>
              )}
            </>
          )}

          {/* TAB 2: Gemini AI Bible Study (1-Click My Gemini App + Optional In-App API) */}
          {tab === 'ai' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {/* Primary Card: Direct My Gemini Account Launch (No API Key Required) */}
              <div
                className="study-card"
                style={{
                  borderColor: 'var(--accent)',
                  backgroundColor: 'var(--bg-page)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 11,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontWeight: 700, fontSize: 14.5 }}>
                    <Sparkles size={16} style={{ color: 'var(--accent)' }} />
                    내 Gemini 앱/웹으로 바로 질문하기
                  </div>
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      padding: '2px 8px',
                      borderRadius: 999,
                      backgroundColor: 'var(--accent-soft)',
                      color: 'var(--accent)',
                    }}
                  >
                    API 키 불필요
                  </span>
                </div>

                <p style={{ margin: 0, fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                  현재 구절의 <strong>개역개정 + 영어(WEB/KJV) + 원어({isOT ? '히브리어' : '헬라어'})·스트롱 번호</strong>를
                  질문 형태로 자동 복사한 뒤 내 <strong>Gemini Pro 계정</strong>을 바로 엽니다. 붙여넣기 한 번만 하시면 됩니다.
                </p>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 8 }}>
                  {QUICK_AI_PROMPTS.map((q) => (
                    <button
                      key={q.id}
                      id={`gemini-app-btn-${q.id}`}
                      type="button"
                      className="btn-primary"
                      style={{ padding: '9px 11px', fontSize: 12.5 }}
                      onClick={() => handleOpenInGeminiApp(q.prompt, q.id, true)}
                    >
                      {copiedId === q.id ? <Check size={14} /> : <ExternalLink size={14} />}
                      {q.label}
                    </button>
                  ))}
                </div>

                {/* Custom question -> copy & open Gemini */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const q =
                      customAppQuestion.trim() || QUICK_AI_PROMPTS[0].prompt;
                    handleOpenInGeminiApp(q, 'custom-app', true);
                    setCustomAppQuestion('');
                  }}
                  style={{ display: 'flex', gap: 7 }}
                >
                  <input
                    id="gemini-app-custom-input"
                    type="text"
                    value={customAppQuestion}
                    onChange={(e) => setCustomAppQuestion(e.target.value)}
                    placeholder="직접 질문 입력 후 Gemini 열기 (비우면 원어·문맥 해설)"
                    className="search-input"
                    style={{ height: 38, padding: '0 12px', fontSize: 13, flex: 1 }}
                  />
                  <button
                    id="gemini-app-copy-only-btn"
                    type="button"
                    className="btn-secondary"
                    style={{ padding: '0 11px', fontSize: 12.5 }}
                    title="질문 프롬프트만 복사"
                    onClick={() =>
                      handleOpenInGeminiApp(
                        customAppQuestion.trim() || QUICK_AI_PROMPTS[0].prompt,
                        'copy-only',
                        false
                      )
                    }
                  >
                    <Copy size={14} />
                    복사
                  </button>
                  <button
                    id="gemini-app-open-btn"
                    type="submit"
                    className="btn-primary"
                    style={{ padding: '0 13px', fontSize: 12.5 }}
                  >
                    <ExternalLink size={14} />
                    열기
                  </button>
                </form>
              </div>

              {/* Optional Collapsible Section: In-App API Key Integration */}
              <div className="study-card" style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    flexWrap: 'wrap',
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13.5, fontWeight: 700 }}>
                    <KeyRound size={14} style={{ color: 'var(--accent)' }} />
                    앱 안에서 바로 답변 보기 (선택 · API 키 연동)
                  </span>
                  <button
                    id="toggle-gemini-api-section"
                    type="button"
                    className="btn-secondary"
                    style={{ padding: '4px 10px', fontSize: 12 }}
                    onClick={() => {
                      setShowApiPanel((v) => !v);
                      if (!hasApiKey) setEditingKey(true);
                    }}
                  >
                    {showApiPanel ? '접기' : hasApiKey ? '열기' : 'API 키 설정'}
                  </button>
                </div>

                {showApiPanel && (
                  <>
                    {!hasApiKey || editingKey ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                        <div
                          className="setting-group-label"
                          style={{ marginBottom: 0, flexWrap: 'wrap', gap: 6 }}
                        >
                          <span>Google AI Studio 무료 API 키</span>
                          <a
                            href="https://aistudio.google.com/apikey"
                            target="_blank"
                            rel="noreferrer"
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              color: 'var(--accent)',
                              textDecoration: 'none',
                              fontSize: 12,
                            }}
                          >
                            키 발급 페이지
                            <ExternalLink size={12} />
                          </a>
                        </div>

                        <input
                          id="gemini-api-key-input"
                          type="password"
                          value={keyDraft}
                          onChange={(e) => setKeyDraft(e.target.value)}
                          placeholder="AIza... (Google AI Studio API Key)"
                          className="search-input"
                          style={{ height: 38, padding: '0 12px', fontSize: 13.5 }}
                        />

                        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                          <select
                            aria-label="Gemini 모델 선택"
                            value={modelDraft}
                            onChange={(e) => setModelDraft(e.target.value)}
                            style={{
                              height: 36,
                              padding: '0 10px',
                              borderRadius: 9,
                              border: '1px solid var(--border-strong)',
                              backgroundColor: 'var(--bg-surface)',
                              fontSize: 13,
                            }}
                          >
                            <option value="gemini-3.5-flash-lite">Gemini 3.5 Flash-Lite (가장 빠름 · 추천)</option>
                            <option value="gemini-3.6-flash">Gemini 3.6 Flash (균형 · 해설)</option>
                            <option value="gemini-3.8-flash">Gemini 3.8 Flash (고성능 · 심층 주해)</option>
                          </select>

                          <button
                            id="save-gemini-key-btn"
                            type="button"
                            className="btn-primary"
                            style={{ marginLeft: 'auto', padding: '7px 13px', fontSize: 13 }}
                            onClick={handleSaveKey}
                          >
                            API 키 저장
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            fontSize: 12.5,
                            color: 'var(--text-secondary)',
                          }}
                        >
                          <span>
                            연결 모델: <strong>{geminiConfig?.model || 'gemini-3.5-flash-lite'}</strong>
                          </span>
                          <button
                            type="button"
                            className="btn-secondary"
                            style={{ padding: '4px 9px', fontSize: 11.5 }}
                            onClick={() => setEditingKey(true)}
                          >
                            키·모델 변경
                          </button>
                        </div>

                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
                          {QUICK_AI_PROMPTS.map((q) => (
                            <button
                              key={q.id}
                              type="button"
                              className="btn-secondary"
                              disabled={aiLoading}
                              style={{ padding: '6px 11px', fontSize: 12.5 }}
                              onClick={() => handleAskGeminiApi(q.prompt)}
                            >
                              <Sparkles size={13} style={{ color: 'var(--accent)' }} />
                              {q.label}
                            </button>
                          ))}
                        </div>

                        {aiMessages.length > 0 && (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                            {aiMessages.map((msg, idx) => (
                              <div
                                key={idx}
                                className="study-card"
                                style={
                                  msg.role === 'user'
                                    ? {
                                        backgroundColor: 'var(--accent-soft)',
                                        borderColor: 'var(--accent)',
                                        alignSelf: 'flex-end',
                                        maxWidth: '90%',
                                      }
                                    : { backgroundColor: 'var(--bg-page)' }
                                }
                              >
                                <div style={{ fontSize: 13.5 }}>
                                  {msg.role === 'model' ? renderFormattedLines(msg.text) : msg.text}
                                </div>
                                {msg.role === 'model' && (
                                  <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 10 }}>
                                    <button
                                      type="button"
                                      className="btn-secondary"
                                      style={{ padding: '5px 10px', fontSize: 12 }}
                                      onClick={() => onSaveAiToNote(verseKey, msg.text)}
                                    >
                                      <NotebookPen size={13} />
                                      묵상 노트에 저장
                                    </button>
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        )}

                        {aiLoading && (
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 8,
                              fontSize: 13,
                              color: 'var(--text-secondary)',
                            }}
                          >
                            <Loader2 size={15} className="spin" />
                            Gemini AI가 원어와 문맥을 분석하고 있습니다...
                          </div>
                        )}

                        {aiError && (
                          <div
                            style={{
                              padding: '10px 13px',
                              borderRadius: 10,
                              backgroundColor: 'var(--danger-soft)',
                              color: 'var(--danger)',
                              fontSize: 13,
                            }}
                          >
                            {aiError}
                          </div>
                        )}

                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            handleAskGeminiApi(aiInput);
                          }}
                          style={{ display: 'flex', gap: 8 }}
                        >
                          <input
                            id="gemini-question-input"
                            type="text"
                            value={aiInput}
                            onChange={(e) => setAiInput(e.target.value)}
                            placeholder="앱 안에서 Gemini에게 직접 질문..."
                            className="search-input"
                            style={{ height: 40, padding: '0 12px', fontSize: 13.5, flex: 1 }}
                          />
                          <button
                            type="submit"
                            className="btn-primary"
                            disabled={aiLoading || !aiInput.trim()}
                            style={{ padding: '0 14px' }}
                            aria-label="질문 보내기"
                          >
                            <Send size={15} />
                          </button>
                        </form>
                      </>
                    )}
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
