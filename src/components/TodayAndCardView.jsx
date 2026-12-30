import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Copy,
  Download,
  FileUp,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { formatVerseRef, getTodayDailyVerse } from '../data/booksMeta';
import TodayMeditationFlow from './TodayMeditationFlow';

const CARD_THEMES = [
  {
    id: 'hanji',
    name: '한지 여백',
    bgStops: ['#FAF6EE', '#EDE4D3'],
    textColor: '#251F18',
    refColor: '#8B5E34',
    borderColor: 'rgba(139, 94, 52, 0.28)',
    accentColor: '#A67C52',
    swatch: '#EDE4D3',
  },
  {
    id: 'dawn',
    name: '새벽 하늘',
    bgStops: ['#203245', '#4D6982', '#C5A888'],
    textColor: '#FAF8F4',
    refColor: '#F3DFC1',
    borderColor: 'rgba(255, 255, 255, 0.24)',
    accentColor: '#E5C69A',
    swatch: '#3D5973',
  },
  {
    id: 'forest',
    name: '깊은 숲',
    bgStops: ['#1B2D24', '#2F4A3B'],
    textColor: '#F3EFE6',
    refColor: '#B8D4C2',
    borderColor: 'rgba(184, 212, 194, 0.24)',
    accentColor: '#98BEA7',
    swatch: '#274032',
  },
  {
    id: 'midnight',
    name: '밤의 고요',
    bgStops: ['#141311', '#26211B'],
    textColor: '#F1EAE0',
    refColor: '#D6A96E',
    borderColor: 'rgba(214, 169, 110, 0.28)',
    accentColor: '#D6A96E',
    swatch: '#1B1916',
  },
  {
    id: 'sunset',
    name: '따뜻한 노을',
    bgStops: ['#6B3E2E', '#B36A47', '#E3B484'],
    textColor: '#FFFDF8',
    refColor: '#FFF1D9',
    borderColor: 'rgba(255, 248, 236, 0.28)',
    accentColor: '#FFE5BD',
    swatch: '#A75E3E',
  },
  {
    id: 'ink',
    name: '먹빛 서예',
    bgStops: ['#ECEAE4', '#DCD8CE'],
    textColor: '#191918',
    refColor: '#55524B',
    borderColor: 'rgba(25, 25, 24, 0.22)',
    accentColor: '#4A4741',
    swatch: '#D8D4CA',
  },
];

const ASPECT_RATIOS = [
  { id: '1:1', label: '1:1 정사각형', width: 1080, height: 1080 },
  { id: '4:5', label: '4:5 피드', width: 1080, height: 1350 },
  { id: '9:16', label: '9:16 스토리', width: 1080, height: 1920 },
];

function wrapKoreanText(ctx, text, maxWidth) {
  const words = text.trim().split(/\s+/);
  const lines = [];
  let currentLine = '';

  words.forEach((word) => {
    const candidate = currentLine ? `${currentLine} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      currentLine = candidate;
    } else {
      if (currentLine) lines.push(currentLine);
      if (ctx.measureText(word).width > maxWidth) {
        let chunk = '';
        for (const ch of word) {
          if (ctx.measureText(chunk + ch).width > maxWidth && chunk) {
            lines.push(chunk);
            chunk = ch;
          } else {
            chunk += ch;
          }
        }
        currentLine = chunk;
      } else {
        currentLine = word;
      }
    }
  });
  if (currentLine) lines.push(currentLine);
  return lines;
}

export default function TodayAndCardView({
  bibleData,
  activeTranslationName,
  initialCardVerse,
  geminiConfig,
  activeProfileId = 'default',
  onJumpToVerse,
  onOpenConnectModal,
  onNotify,
  onMeditationActiveChange,
  onRegisterBackHandler,
}) {
  const [subMode, setSubMode] = useState(() => (initialCardVerse?.text ? 'card' : 'meditation'));
  const [dailyOffset, setDailyOffset] = useState(0);

  useEffect(() => {
    if (!onRegisterBackHandler || subMode !== 'card') return undefined;
    if (initialCardVerse?.text) {
      onRegisterBackHandler(null, false);
      return undefined;
    }
    const handler = () => {
      setSubMode('meditation');
      return true;
    };
    onRegisterBackHandler(handler, true);
    return () => onRegisterBackHandler(null, false);
  }, [onRegisterBackHandler, subMode, initialCardVerse]);
  const dailyMeta = getTodayDailyVerse(dailyOffset);
  const dailyText =
    bibleData?.[dailyMeta.bookId]?.chapters?.[dailyMeta.chapter - 1]?.[dailyMeta.verse - 1] || '';
  const dailyRef = formatVerseRef(dailyMeta.bookId, dailyMeta.chapter, dailyMeta.verse);

  const defaultCardText =
    initialCardVerse?.text ||
    dailyText ||
    '원하시는 개역개정 성경 구절을 입력하거나, 개역개정 파일을 불러와 말씀 카드를 만들어 보세요.';
  const defaultCardRef = initialCardVerse?.text
    ? `${formatVerseRef(initialCardVerse.bookId, initialCardVerse.chapter, initialCardVerse.verse)} (${activeTranslationName})`
    : `${dailyRef} (${activeTranslationName})`;

  const [customCard, setCustomCard] = useState(null);
  const cardText = customCard ? customCard.text : defaultCardText;
  const cardRef = customCard ? customCard.ref : defaultCardRef;
  const setCardText = (text) => setCustomCard({ text, ref: cardRef });
  const setCardRef = (ref) => setCustomCard({ text: cardText, ref });

  const [cardThemeId, setCardThemeId] = useState('hanji');
  const [aspectId, setAspectId] = useState('1:1');
  const [fontStyle, setFontStyle] = useState('serif');
  const [textScale, setTextScale] = useState(1);
  const [todayFormatted] = useState(() =>
    new Intl.DateTimeFormat('ko-KR', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      weekday: 'long',
    }).format(new Date())
  );

  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const ratio = ASPECT_RATIOS.find((r) => r.id === aspectId) || ASPECT_RATIOS[0];
    const theme = CARD_THEMES.find((t) => t.id === cardThemeId) || CARD_THEMES[0];

    canvas.width = ratio.width;
    canvas.height = ratio.height;

    const { width: W, height: H } = ratio;

    const grad = ctx.createLinearGradient(0, 0, W * 0.25, H);
    theme.bgStops.forEach((stop, idx) => {
      grad.addColorStop(idx / Math.max(1, theme.bgStops.length - 1), stop);
    });
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    const rad = ctx.createRadialGradient(W * 0.5, H * 0.38, W * 0.05, W * 0.5, H * 0.5, W * 0.72);
    rad.addColorStop(0, 'rgba(255,255,255,0.08)');
    rad.addColorStop(1, 'rgba(0,0,0,0.06)');
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, W, H);

    const pad = Math.round(W * 0.072);
    ctx.strokeStyle = theme.borderColor;
    ctx.lineWidth = 2;
    ctx.strokeRect(pad, pad, W - pad * 2, H - pad * 2);

    const innerPad = pad + 14;
    ctx.strokeStyle = theme.borderColor;
    ctx.lineWidth = 1;
    ctx.strokeRect(innerPad, innerPad, W - innerPad * 2, H - innerPad * 2);

    const fontFamily =
      fontStyle === 'serif'
        ? '"Gowun Batang", "Noto Serif KR", Georgia, serif'
        : '"Noto Sans KR", -apple-system, sans-serif';

    const baseSize = Math.round(
      (cardText.length > 90 ? 40 : cardText.length > 55 ? 46 : 52) * textScale
    );
    const lineHeight = Math.round(baseSize * 1.72);
    const maxTextWidth = W - pad * 3.1;

    ctx.font = `400 ${baseSize}px ${fontFamily}`;
    const lines = wrapKoreanText(ctx, cardText || '말씀을 입력해 주세요.', maxTextWidth);
    const blockHeight = lines.length * lineHeight;
    const startY = Math.round((H - blockHeight) / 2) + Math.round(baseSize * 0.25);

    ctx.fillStyle = theme.accentColor;
    ctx.textAlign = 'center';
    ctx.font = `400 74px Georgia, serif`;
    ctx.fillText('“', W / 2, startY - Math.round(baseSize * 1.2));

    ctx.fillStyle = theme.textColor;
    ctx.font = `400 ${baseSize}px ${fontFamily}`;
    ctx.textAlign = 'center';
    lines.forEach((line, idx) => {
      ctx.fillText(line, W / 2, startY + idx * lineHeight);
    });

    const afterY = startY + (lines.length - 1) * lineHeight + Math.round(baseSize * 1.35);
    ctx.strokeStyle = theme.accentColor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(W / 2 - 44, afterY);
    ctx.lineTo(W / 2 + 44, afterY);
    ctx.stroke();

    ctx.fillStyle = theme.refColor;
    ctx.font = `600 32px "Noto Sans KR", sans-serif`;
    ctx.fillText(cardRef || '', W / 2, afterY + 62);
  }, [cardText, cardRef, cardThemeId, aspectId, fontStyle, textScale]);

  const handleDownloadPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement('a');
    const safeName = (cardRef || 'verse-card').replace(/[^가-힣a-zA-Z0-9_-]/g, '_').slice(0, 40);
    link.download = `말씀카드_${safeName}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
    onNotify('고화질 말씀 카드 이미지(PNG)를 저장했습니다.');
  };

  const handleCopyDaily = async () => {
    if (!dailyText) return;
    const content = `"${dailyText}" — ${dailyRef} (${activeTranslationName})`;
    try {
      await navigator.clipboard.writeText(content);
      onNotify('오늘의 말씀을 복사했습니다.');
    } catch {
      onNotify('복사에 실패했습니다.');
    }
  };

  return (
    <section className="page-container" aria-label="오늘의 묵상과 말씀 카드 제작">
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          flexWrap: 'wrap',
          marginBottom: 18,
        }}
      >
        <div>
          <h2 className="section-heading" style={{ marginBottom: 4 }}>
            {subMode === 'meditation' ? '오늘의 묵상' : '오늘의 말씀 · 카드'}
          </h2>
          <p className="section-sub" style={{ marginBottom: 0 }}>
            {todayFormatted}
          </p>
        </div>

        <div className="segmented-tabs" role="tablist" aria-label="묵상 및 카드 전환">
          <button
            id="today-mode-meditation-btn"
            type="button"
            role="tab"
            aria-selected={subMode === 'meditation'}
            className={`segmented-tab ${subMode === 'meditation' ? 'active' : ''}`}
            onClick={() => setSubMode('meditation')}
          >
            오늘의 묵상
          </button>
          <button
            id="today-mode-card-btn"
            type="button"
            role="tab"
            aria-selected={subMode === 'card'}
            className={`segmented-tab ${subMode === 'card' ? 'active' : ''}`}
            onClick={() => setSubMode('card')}
          >
            말씀 카드
          </button>
        </div>
      </div>

      {subMode === 'meditation' ? (
        <TodayMeditationFlow
          bibleData={bibleData}
          activeTranslationName={activeTranslationName}
          geminiConfig={geminiConfig}
          activeProfileId={activeProfileId}
          onJumpToVerse={onJumpToVerse}
          onOpenConnectModal={onOpenConnectModal}
          onNotify={onNotify}
          onMeditationActiveChange={onMeditationActiveChange}
          onRegisterBackHandler={onRegisterBackHandler}
        />
      ) : (
        <>
          {/* Daily Verse Hero */}
          <div
            className="surface-card"
            style={{
              marginBottom: 28,
              padding: '28px 24px',
              background: 'linear-gradient(145deg, var(--bg-surface), var(--bg-subtle))',
            }}
          >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 16,
            gap: 8,
            flexWrap: 'wrap',
          }}
        >
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '4px 11px',
              borderRadius: 999,
              backgroundColor: 'var(--accent-soft)',
              color: 'var(--accent)',
              fontSize: 12.5,
              fontWeight: 700,
            }}
          >
            <Sparkles size={13} />
            오늘의 추천 구절 · {dailyMeta.theme}
          </span>

          <button
            type="button"
            className="btn-secondary"
            style={{ padding: '6px 11px', fontSize: 12.5 }}
            onClick={() => setDailyOffset((o) => o + 1)}
          >
            <RefreshCw size={14} />
            다른 말씀 보기
          </button>
        </div>

        {dailyText ? (
          <>
            <blockquote
              className="font-scripture-serif"
              style={{
                margin: '0 0 14px',
                fontSize: 'clamp(19px, 3vw, 23px)',
                lineHeight: 1.8,
                wordBreak: 'keep-all',
              }}
            >
              “{dailyText}”
            </blockquote>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 12,
              }}
            >
              <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--accent)' }}>
                {dailyRef} · {activeTranslationName}
              </span>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => onJumpToVerse(dailyMeta.bookId, dailyMeta.chapter, dailyMeta.verse)}
                >
                  <BookOpen size={15} />
                  본문에서 읽기
                </button>
                <button type="button" className="btn-secondary" onClick={handleCopyDaily}>
                  <Copy size={15} />
                  복사
                </button>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => {
                    setCustomCard({
                      text: dailyText,
                      ref: `${dailyRef} (${activeTranslationName})`,
                    });
                    onNotify('오늘의 말씀을 카드 편집기에 불러왔습니다.');
                  }}
                >
                  카드로 만들기
                </button>
              </div>
            </div>
          </>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="font-scripture-serif" style={{ fontSize: 20, fontWeight: 700 }}>
              {dailyRef} ({activeTranslationName})
            </div>
            <p style={{ margin: 0, fontSize: 14, color: 'var(--text-secondary)', lineHeight: 1.7 }}>
              개역개정 파일을 불러오시면 오늘의 추천 구절 본문이 이곳에 자동으로 표시됩니다.
              아래 <strong>말씀 카드 스튜디오</strong>에서는 지금도 직접 구절을 입력해 고화질 카드를 만드실 수 있습니다.
            </p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn-primary"
                onClick={() => onOpenConnectModal('file')}
              >
                <FileUp size={15} />
                개역개정 파일 불러오기
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => onJumpToVerse(dailyMeta.bookId, dailyMeta.chapter, dailyMeta.verse)}
              >
                <BookOpen size={15} />
                해당 장으로 이동
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Verse Card Studio */}
      <h3 style={{ margin: '0 0 6px', fontSize: 19, fontWeight: 700 }}>말씀 카드 스튜디오</h3>
      <p style={{ margin: '0 0 18px', fontSize: 13.5, color: 'var(--text-secondary)' }}>
        성경 본문에서 원하는 구절의 <strong>말씀 카드</strong> 버튼을 누르거나 아래에서 직접 편집해 고화질 이미지로 저장할 수 있습니다.
      </p>

      <div className="card-studio-grid">
        <div className="canvas-stage">
          <canvas ref={canvasRef} aria-label="말씀 카드 미리보기" />
        </div>

        <div className="surface-card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div>
            <label className="setting-group-label" htmlFor="card-verse-input">
              말씀 본문
            </label>
            <textarea
              id="card-verse-input"
              value={cardText}
              onChange={(e) => setCardText(e.target.value)}
              style={{
                width: '100%',
                minHeight: 88,
                padding: '10px 12px',
                borderRadius: 10,
                border: '1px solid var(--border-strong)',
                backgroundColor: 'var(--bg-page)',
                fontSize: 13.5,
                lineHeight: 1.6,
                resize: 'vertical',
              }}
            />
          </div>

          <div>
            <label className="setting-group-label" htmlFor="card-ref-input">
              출처 표기
            </label>
            <input
              id="card-ref-input"
              type="text"
              value={cardRef}
              onChange={(e) => setCardRef(e.target.value)}
              style={{
                width: '100%',
                height: 38,
                padding: '0 12px',
                borderRadius: 10,
                border: '1px solid var(--border-strong)',
                backgroundColor: 'var(--bg-page)',
                fontSize: 13.5,
              }}
            />
          </div>

          <div>
            <div className="setting-group-label">배경 스타일</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 7 }}>
              {CARD_THEMES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setCardThemeId(t.id)}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: 5,
                    padding: '8px 6px',
                    borderRadius: 10,
                    border: `1.5px solid ${cardThemeId === t.id ? 'var(--accent)' : 'var(--border)'}`,
                    backgroundColor: 'var(--bg-page)',
                    fontSize: 11.5,
                    fontWeight: 600,
                  }}
                >
                  <span
                    style={{
                      width: 24,
                      height: 24,
                      borderRadius: 999,
                      backgroundColor: t.swatch,
                      border: '1px solid rgba(0,0,0,0.18)',
                    }}
                  />
                  {t.name}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="setting-group-label">비율</div>
            <div className="segmented-tabs" style={{ width: '100%' }}>
              {ASPECT_RATIOS.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  className={`segmented-tab ${aspectId === r.id ? 'active' : ''}`}
                  style={{ flex: 1, fontSize: 12, padding: '6px 6px' }}
                  onClick={() => setAspectId(r.id)}
                >
                  {r.id}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="setting-group-label">
              <span>글꼴 & 크기</span>
              <span>{Math.round(textScale * 100)}%</span>
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <div className="segmented-tabs">
                <button
                  type="button"
                  className={`segmented-tab ${fontStyle === 'serif' ? 'active' : ''}`}
                  style={{ padding: '5px 10px', fontSize: 12 }}
                  onClick={() => setFontStyle('serif')}
                >
                  명조
                </button>
                <button
                  type="button"
                  className={`segmented-tab ${fontStyle === 'sans' ? 'active' : ''}`}
                  style={{ padding: '5px 10px', fontSize: 12 }}
                  onClick={() => setFontStyle('sans')}
                >
                  고딕
                </button>
              </div>
              <input
                type="range"
                min={0.75}
                max={1.3}
                step={0.05}
                value={textScale}
                onChange={(e) => setTextScale(Number(e.target.value))}
                style={{ flex: 1, accentColor: 'var(--accent)' }}
              />
            </div>
          </div>

          <button
            id="download-verse-card-btn"
            type="button"
            className="btn-primary"
            style={{ width: '100%', padding: '12px' }}
            onClick={handleDownloadPng}
          >
            <Download size={16} />
            PNG 이미지 저장하기
          </button>
        </div>
          </div>
        </>
      )}
    </section>
  );
}
