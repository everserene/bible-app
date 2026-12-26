import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  FileMusic,
  Heart,
  Info,
  Layers,
  Loader2,
  Music,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Volume2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  EXCLUDED_COPYRIGHT_AUDIT,
  searchVerifiedHymns,
  VERIFIED_HYMNS,
} from '../hymns/hymnCatalog';
import { HymnMidiPlayer } from '../hymns/hymnMidiPlayer';
import {
  loadFavoriteHymnIds,
  loadRecentHymnIds,
  recordRecentHymnId,
  toggleFavoriteHymnId,
} from '../hymns/hymnStorage';
import { renderMusicXmlToSvgPages } from '../hymns/verovioRenderer';

function formatClock(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

export default function HymnLibraryView({ activeProfileId = 'default', onNotify }) {
  // List state
  const [query, setQuery] = useState('');
  const [listFilter, setListFilter] = useState('all'); // 'all' | 'favorites' | 'recent'
  const [favoriteIds, setFavoriteIds] = useState(() => loadFavoriteHymnIds(activeProfileId));
  const [recentIds, setRecentIds] = useState(() => loadRecentHymnIds(activeProfileId));
  const [auditOpen, setAuditOpen] = useState(false);

  // Selected hymn detail state
  const [selectedHymnId, setSelectedHymnId] = useState('');
  const selectedIndex = useMemo(
    () => VERIFIED_HYMNS.findIndex((h) => h.hymn_id === selectedHymnId),
    [selectedHymnId]
  );
  const selectedHymn = selectedIndex >= 0 ? VERIFIED_HYMNS[selectedIndex] : null;

  // Sheet viewer state
  const [scoreViewMode, setScoreViewMode] = useState('all'); // 'all' | 'page'
  const [currentPage, setCurrentPage] = useState(1);
  const [zoom, setZoom] = useState(1.0);
  const [lyricMode, setLyricMode] = useState('both'); // 'both' | 'ko' | 'en' | 'none'
  const [lyricPanelLang, setLyricPanelLang] = useState('both'); // 'both' | 'ko' | 'en'
  const [renderResult, setRenderResult] = useState({
    key: '',
    pages: [],
    version: '',
    error: '',
  });
  const [containerWidth, setContainerWidth] = useState(380);
  const scoreStageRef = useRef(null);

  const renderRequestKey = selectedHymn
    ? `${selectedHymn.hymn_id}:${lyricMode}:${containerWidth}:${zoom}`
    : '';
  const svgPages = renderResult.key === renderRequestKey ? renderResult.pages : [];
  const verovioVersion = renderResult.version;
  const renderError = renderResult.key === renderRequestKey ? renderResult.error : '';
  const renderLoading = Boolean(selectedHymn && renderResult.key !== renderRequestKey);

  // MIDI Player state
  const playerRef = useRef(null);
  const [playState, setPlayState] = useState({
    isPlaying: false,
    currentSec: 0,
    totalSec: 0,
    progress: 0,
    currentMeasure: 1,
    tempoRate: 1.0,
    loop: false,
    melodyVolume: 0.85,
    accompVolume: 0.65,
  });

  // Initialize & dispose offline Web Audio MIDI player
  useEffect(() => {
    const player = new HymnMidiPlayer({
      onState: (nextState) => setPlayState(nextState),
    });
    playerRef.current = player;
    return () => {
      player.dispose();
      playerRef.current = null;
    };
  }, []);

  // Load selected hymn into MIDI player whenever hymn changes
  useEffect(() => {
    if (!playerRef.current) return;
    playerRef.current.loadHymn(selectedHymn || null);
  }, [selectedHymn]);

  // Measure live container width & auto-reflow on resize / screen rotation
  useEffect(() => {
    if (!selectedHymn) return undefined;
    const el = scoreStageRef.current;
    if (!el) return undefined;

    let timer = null;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width >= 240) {
        setContainerWidth(Math.round(rect.width - 20));
      }
    };
    measure();

    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            if (timer) clearTimeout(timer);
            timer = setTimeout(measure, 120);
          })
        : null;
    if (ro) ro.observe(el);

    const onOrient = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(measure, 180);
    };
    window.addEventListener('orientationchange', onOrient);
    return () => {
      if (timer) clearTimeout(timer);
      ro?.disconnect();
      window.removeEventListener('orientationchange', onOrient);
    };
  }, [selectedHymn]);

  // Render MusicXML to responsive SVG pages via Verovio 6.5.0 WASM
  useEffect(() => {
    if (!selectedHymn || !renderRequestKey) return undefined;

    let cancelled = false;
    const xml = selectedHymn.getMusicXml({ lyricMode });
    renderMusicXmlToSvgPages(xml, {
      containerWidthPx: containerWidth,
      zoom,
    })
      .then(({ pages, version }) => {
        if (cancelled) return;
        setRenderResult({
          key: renderRequestKey,
          pages,
          version: version || '',
          error: '',
        });
        setCurrentPage((prev) => Math.min(Math.max(1, prev), Math.max(1, pages.length)));
      })
      .catch((err) => {
        if (cancelled) return;
        setRenderResult({
          key: renderRequestKey,
          pages: [],
          version: '',
          error: err?.message || '악보 렌더링에 실패했습니다.',
        });
      });

    return () => {
      cancelled = true;
    };
  }, [selectedHymn, renderRequestKey, lyricMode, containerWidth, zoom]);

  const handleOpenHymn = useCallback(
    (hymnId) => {
      playerRef.current?.stop();
      setSelectedHymnId(hymnId);
      setCurrentPage(1);
      setRecentIds(recordRecentHymnId(activeProfileId, hymnId));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [activeProfileId]
  );

  const handleToggleFavorite = useCallback(
    (hymnId, e) => {
      e?.stopPropagation?.();
      const updated = toggleFavoriteHymnId(activeProfileId, hymnId);
      setFavoriteIds(updated);
      const added = updated.includes(hymnId);
      onNotify?.(added ? '찬송가 즐겨찾기에 추가했습니다.' : '찬송가 즐겨찾기를 해제했습니다.');
    },
    [activeProfileId, onNotify]
  );

  const handleDownloadMidi = () => {
    if (!selectedHymn) return;
    try {
      const bin = selectedHymn.getMidiBinary();
      const blob = new Blob([bin], { type: 'audio/midi' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `hymn_${selectedHymn.hymn_number}_${selectedHymn.hymn_id}.mid`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      onNotify?.('표준 MIDI(.mid) 파일을 저장했습니다.');
    } catch {
      onNotify?.('MIDI 파일 내보내기에 실패했습니다.');
    }
  };

  const handleDownloadMusicXml = () => {
    if (!selectedHymn) return;
    try {
      const xml = selectedHymn.getMusicXml({ lyricMode });
      const blob = new Blob([xml], { type: 'application/vnd.recordare.musicxml+xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `hymn_${selectedHymn.hymn_number}_${selectedHymn.hymn_id}.musicxml`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      onNotify?.('MusicXML(.musicxml) 악보 파일을 저장했습니다.');
    } catch {
      onNotify?.('MusicXML 파일 내보내기에 실패했습니다.');
    }
  };

  // Filtered list for Hymn Library home
  const filteredHymns = useMemo(() => {
    const base = searchVerifiedHymns(query);
    if (listFilter === 'favorites') {
      const favSet = new Set(favoriteIds);
      return base.filter((h) => favSet.has(h.hymn_id));
    }
    if (listFilter === 'recent') {
      const byId = new Map(base.map((h) => [h.hymn_id, h]));
      return recentIds.map((id) => byId.get(id)).filter(Boolean);
    }
    return base;
  }, [query, listFilter, favoriteIds, recentIds]);

  const prevHymn = selectedIndex > 0 ? VERIFIED_HYMNS[selectedIndex - 1] : null;
  const nextHymn =
    selectedIndex >= 0 && selectedIndex < VERIFIED_HYMNS.length - 1
      ? VERIFIED_HYMNS[selectedIndex + 1]
      : null;

  // =========================================================================
  // HYMN DETAIL VIEW (Engraved Verovio Score + Offline MIDI Player + Lyrics + Metadata)
  // =========================================================================
  if (selectedHymn) {
    const isFav = favoriteIds.includes(selectedHymn.hymn_id);
    const totalPages = Math.max(1, svgPages.length);
    const visiblePages =
      scoreViewMode === 'page'
        ? [{ pageNum: currentPage, svg: svgPages[currentPage - 1] || '' }]
        : svgPages.map((svg, i) => ({ pageNum: i + 1, svg }));

    return (
      <div className="reader-container hymn-root">
        {/* Top Detail Navigation Bar */}
        <div className="hymn-detail-topbar">
          <button
            id="hymn-back-list-btn"
            type="button"
            className="btn-secondary"
            style={{ padding: '7px 12px', fontSize: 13 }}
            onClick={() => {
              playerRef.current?.stop();
              setSelectedHymnId('');
            }}
          >
            <ArrowLeft size={15} /> 찬송가 목록
          </button>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button
              id="hymn-prev-btn"
              type="button"
              className="icon-btn"
              disabled={!prevHymn}
              title={prevHymn ? `이전 곡: ${prevHymn.hymn_number}장 ${prevHymn.title_ko}` : '첫 곡입니다'}
              aria-label="이전 찬송가"
              onClick={() => prevHymn && handleOpenHymn(prevHymn.hymn_id)}
            >
              <ChevronLeft size={18} />
            </button>
            <button
              id="hymn-next-btn"
              type="button"
              className="icon-btn"
              disabled={!nextHymn}
              title={nextHymn ? `다음 곡: ${nextHymn.hymn_number}장 ${nextHymn.title_ko}` : '마지막 곡입니다'}
              aria-label="다음 찬송가"
              onClick={() => nextHymn && handleOpenHymn(nextHymn.hymn_id)}
            >
              <ChevronRight size={18} />
            </button>
            <button
              id="hymn-detail-fav-btn"
              type="button"
              className={`icon-btn ${isFav ? 'active' : ''}`}
              aria-label={isFav ? '즐겨찾기 해제' : '즐겨찾기 추가'}
              onClick={(e) => handleToggleFavorite(selectedHymn.hymn_id, e)}
            >
              <Heart size={17} fill={isFav ? 'currentColor' : 'none'} />
            </button>
          </div>
        </div>

        {/* Title Header */}
        <header className="hymn-detail-header">
          <div className="hymn-detail-badges">
            <span className="hymn-num-badge">제 {selectedHymn.hymn_number}장</span>
            <span className="hymn-meta-pill">{selectedHymn.key_signature}장조</span>
            <span className="hymn-meta-pill">{selectedHymn.time_signature}박자</span>
            <span className="hymn-pd-pill">
              <ShieldCheck size={12} /> 퍼블릭 도메인
            </span>
          </div>
          <h2 className="hymn-detail-title">{selectedHymn.title_ko}</h2>
          <p className="hymn-detail-en">{selectedHymn.title_en}</p>
        </header>

        {/* Offline MIDI Melody & Accompaniment Player */}
        <section className="hymn-player-card" aria-label="찬송가 MIDI 재생기">
          <div className="hymn-player-top">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <button
                id="hymn-midi-play-btn"
                type="button"
                className="btn-primary hymn-play-circle"
                aria-label={playState.isPlaying ? '일시정지' : '재생'}
                onClick={() => {
                  if (playState.isPlaying) {
                    playerRef.current?.pause();
                  } else {
                    playerRef.current?.play();
                  }
                }}
              >
                {playState.isPlaying ? <Pause size={18} /> : <Play size={18} />}
              </button>
              <button
                id="hymn-midi-restart-btn"
                type="button"
                className="icon-btn"
                title="처음부터 재생"
                aria-label="처음부터 재생"
                onClick={() => playerRef.current?.restart()}
              >
                <RotateCcw size={16} />
              </button>
              <button
                id="hymn-midi-loop-btn"
                type="button"
                className={`icon-btn ${playState.loop ? 'active' : ''}`}
                title="반복 재생"
                aria-label="반복 재생"
                onClick={() => playerRef.current?.setLoop(!playState.loop)}
              >
                <Repeat size={16} />
              </button>
            </div>

            <div className="hymn-player-status">
              <span className="hymn-measure-badge">마디 {playState.currentMeasure}</span>
              <span className="hymn-time-text">
                {formatClock(playState.currentSec)} / {formatClock(playState.totalSec)}
              </span>
            </div>
          </div>

          <input
            type="range"
            min={0}
            max={1}
            step={0.005}
            value={playState.progress}
            onChange={(e) => playerRef.current?.seekRatio(Number(e.target.value))}
            aria-label="재생 위치"
            className="hymn-seek-slider"
          />

          <div className="hymn-mixer-grid">
            <label className="hymn-slider-label">
              <span>
                <SlidersHorizontal size={12} /> 속도 {playState.tempoRate.toFixed(1)}x
              </span>
              <input
                type="range"
                min={0.6}
                max={1.4}
                step={0.1}
                value={playState.tempoRate}
                onChange={(e) => playerRef.current?.setTempoRate(Number(e.target.value))}
              />
            </label>

            <label className="hymn-slider-label">
              <span>
                <Music size={12} /> 멜로디 {Math.round(playState.melodyVolume * 100)}%
              </span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={playState.melodyVolume}
                onChange={(e) => playerRef.current?.setMelodyVolume(Number(e.target.value))}
              />
            </label>

            <label className="hymn-slider-label">
              <span>
                <Volume2 size={12} /> 반주 {Math.round(playState.accompVolume * 100)}%
              </span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={playState.accompVolume}
                onChange={(e) => playerRef.current?.setAccompVolume(Number(e.target.value))}
              />
            </label>
          </div>
        </section>

        {/* Sheet Music Viewer Controls */}
        <section className="hymn-score-toolbar" aria-label="악보 보기 설정">
          <div className="hymn-toolbar-group">
            <button
              type="button"
              className={`pill-btn ${scoreViewMode === 'all' ? 'active' : ''}`}
              style={{ padding: '5px 10px', fontSize: 12 }}
              onClick={() => setScoreViewMode('all')}
            >
              <Layers size={13} /> 전체 페이지
            </button>
            <button
              type="button"
              className={`pill-btn ${scoreViewMode === 'page' ? 'active' : ''}`}
              style={{ padding: '5px 10px', fontSize: 12 }}
              onClick={() => setScoreViewMode('page')}
            >
              페이지별 ({currentPage}/{totalPages})
            </button>
          </div>

          <div className="hymn-toolbar-group">
            <button
              id="hymn-zoom-out-btn"
              type="button"
              className="icon-btn"
              style={{ width: 30, height: 30 }}
              aria-label="악보 축소"
              onClick={() => setZoom((z) => Math.max(0.65, Number((z - 0.15).toFixed(2))))}
            >
              <ZoomOut size={15} />
            </button>
            <button
              type="button"
              className="btn-ghost"
              style={{ fontSize: 12, padding: '3px 6px', fontVariantNumeric: 'tabular-nums' }}
              onClick={() => setZoom(1.0)}
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              id="hymn-zoom-in-btn"
              type="button"
              className="icon-btn"
              style={{ width: 30, height: 30 }}
              aria-label="악보 확대"
              onClick={() => setZoom((z) => Math.min(1.65, Number((z + 0.15).toFixed(2))))}
            >
              <ZoomIn size={15} />
            </button>
          </div>

          <div className="hymn-toolbar-group">
            {[
              { id: 'both', label: '한+영 가사' },
              { id: 'ko', label: '한글만' },
              { id: 'en', label: '영어만' },
              { id: 'none', label: '가사 숨김' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`pill-btn ${lyricMode === opt.id ? 'active' : ''}`}
                style={{ padding: '4px 9px', fontSize: 11.5 }}
                onClick={() => setLyricMode(opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </section>

        {/* Verovio Engraved Sheet Music Surface */}
        <section ref={scoreStageRef} id="hymn-score-stage" className="hymn-score-stage">
          {renderLoading ? (
            <div className="hymn-score-loading">
              <Loader2 size={24} className="spin" style={{ color: 'var(--accent)' }} />
              <span>Verovio MusicXML 악보를 정교하게 조판하는 중입니다...</span>
            </div>
          ) : renderError ? (
            <div className="hymn-score-loading">
              <span style={{ color: 'var(--danger)' }}>{renderError}</span>
            </div>
          ) : (
            <div className="hymn-pages-stack">
              {visiblePages.map(({ pageNum, svg }) => (
                <div key={pageNum} className="hymn-sheet-paper">
                  <div className="hymn-sheet-page-tag">
                    {selectedHymn.hymn_number}장 · {pageNum} / {totalPages}쪽
                  </div>
                  <div
                    className="verovio-score-svg"
                    dangerouslySetInnerHTML={{ __html: svg }}
                  />
                </div>
              ))}
            </div>
          )}

          {scoreViewMode === 'page' && totalPages > 1 && !renderLoading && (
            <div className="hymn-page-pager">
              <button
                type="button"
                className="btn-secondary"
                disabled={currentPage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft size={15} /> 이전 쪽
              </button>
              <span style={{ fontSize: 13, fontWeight: 700 }}>
                {currentPage} / {totalPages}
              </span>
              <button
                type="button"
                className="btn-secondary"
                disabled={currentPage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              >
                다음 쪽 <ChevronRight size={15} />
              </button>
            </div>
          )}
        </section>

        {/* Full Korean & English Lyrics Card */}
        <section className="hymn-info-card">
          <div className="hymn-card-head">
            <h3>가사 전문</h3>
            <div style={{ display: 'flex', gap: 5 }}>
              {[
                { id: 'both', label: '한+영' },
                { id: 'ko', label: '한국어' },
                { id: 'en', label: 'English' },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className={`pill-btn ${lyricPanelLang === m.id ? 'active' : ''}`}
                  style={{ padding: '3px 9px', fontSize: 11.5 }}
                  onClick={() => setLyricPanelLang(m.id)}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div className="hymn-lyrics-grid">
            {(lyricPanelLang === 'both' || lyricPanelLang === 'ko') && (
              <div className="hymn-lyrics-col">
                <div className="hymn-lyrics-col-label">한국어 번역 (CC0 자체 직역)</div>
                {(selectedHymn.lyrics?.ko || []).map((stanza, i) => (
                  <p key={i} className="hymn-stanza">
                    {stanza}
                  </p>
                ))}
              </div>
            )}
            {(lyricPanelLang === 'both' || lyricPanelLang === 'en') && (
              <div className="hymn-lyrics-col" lang="en">
                <div className="hymn-lyrics-col-label">English Original (Public Domain)</div>
                {(selectedHymn.lyrics?.en || []).map((stanza, i) => (
                  <p key={i} className="hymn-stanza">
                    {stanza}
                  </p>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Hymn Metadata & Copyright Provenance Card */}
        <section className="hymn-info-card">
          <div className="hymn-card-head">
            <h3>곡 정보 및 저작권 출처</h3>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="btn-ghost"
                style={{ fontSize: 12, padding: '4px 8px', border: '1px solid var(--border)' }}
                onClick={handleDownloadMusicXml}
              >
                <FileMusic size={13} /> MusicXML
              </button>
              <button
                type="button"
                className="btn-ghost"
                style={{ fontSize: 12, padding: '4px 8px', border: '1px solid var(--border)' }}
                onClick={handleDownloadMidi}
              >
                <Download size={13} /> MIDI
              </button>
            </div>
          </div>

          <dl className="hymn-meta-dl">
            <div>
              <dt>곡명 / 선율</dt>
              <dd>{selectedHymn.tune_name || selectedHymn.title_en}</dd>
            </div>
            <div>
              <dt>작곡자</dt>
              <dd>{selectedHymn.composer}</dd>
            </div>
            <div>
              <dt>작사자</dt>
              <dd>{selectedHymn.lyricist}</dd>
            </div>
            <div>
              <dt>한국어 번역</dt>
              <dd>{selectedHymn.translator}</dd>
            </div>
            <div>
              <dt>조표 / 박자</dt>
              <dd>
                {selectedHymn.key_signature}장조 · {selectedHymn.time_signature}박자 (♩={selectedHymn.tempo})
              </dd>
            </div>
            <div>
              <dt>편곡·악보 정보</dt>
              <dd>{selectedHymn.arrangement_information}</dd>
            </div>
            <div>
              <dt>저작권 상태</dt>
              <dd style={{ color: 'var(--accent)', fontWeight: 700 }}>
                퍼블릭 도메인 검증 완료 (오프라인 내장)
              </dd>
            </div>
            <div>
              <dt>저작권 출처</dt>
              <dd>{selectedHymn.copyright_source}</dd>
            </div>
          </dl>
          <div className="hymn-engine-credit">
            악보 렌더링 엔진: Verovio {verovioVersion || '6.5.0'} (LGPL-3.0) · 외부 서버 없이 기기 내부에서 MusicXML을 실시간 조판합니다.
          </div>
        </section>

        {/* Prev / Next Hymn Footer */}
        <div className="chapter-nav-pair" style={{ marginTop: 12 }}>
          <button
            type="button"
            className="chapter-nav-btn"
            disabled={!prevHymn}
            onClick={() => prevHymn && handleOpenHymn(prevHymn.hymn_id)}
          >
            <ChevronLeft size={18} style={{ flexShrink: 0 }} />
            <span className="chapter-nav-label">
              <small>이전 찬송가</small>
              <strong>{prevHymn ? `${prevHymn.hymn_number}장 ${prevHymn.title_ko}` : '첫 곡'}</strong>
            </span>
          </button>

          <button
            type="button"
            className="chapter-nav-btn next"
            disabled={!nextHymn}
            onClick={() => nextHymn && handleOpenHymn(nextHymn.hymn_id)}
          >
            <span className="chapter-nav-label">
              <small>다음 찬송가</small>
              <strong>{nextHymn ? `${nextHymn.hymn_number}장 ${nextHymn.title_ko}` : '마지막 곡'}</strong>
            </span>
            <ChevronRight size={18} style={{ flexShrink: 0 }} />
          </button>
        </div>
      </div>
    );
  }

  // =========================================================================
  // HYMN LIBRARY LIST VIEW
  // =========================================================================
  return (
    <div className="reader-container hymn-root">
      <header className="hymn-list-header">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <div>
            <h1 className="hymn-page-title">찬송가 악보 라이브러리</h1>
            <p className="hymn-page-sub">
              저작권 검증 완료 퍼블릭 도메인 전통 찬송가 · MusicXML 자체 조판 · 오프라인 MIDI 재생
            </p>
          </div>
          <span className="hymn-pd-pill">
            <ShieldCheck size={13} /> {VERIFIED_HYMNS.length}곡 내장
          </span>
        </div>

        {/* Search Input */}
        <div className="hymn-search-box">
          <Search size={16} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
          <input
            id="hymn-search-input"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="찬송가 번호, 한국어·영어 제목, 작곡자, 가사 검색..."
          />
        </div>

        {/* Filter Chips: All / Favorites / Recent */}
        <div className="hymn-filter-row">
          <button
            type="button"
            className={`pill-btn ${listFilter === 'all' ? 'active' : ''}`}
            onClick={() => setListFilter('all')}
          >
            <Music size={13} /> 전체 ({VERIFIED_HYMNS.length})
          </button>
          <button
            type="button"
            className={`pill-btn ${listFilter === 'favorites' ? 'active' : ''}`}
            onClick={() => setListFilter('favorites')}
          >
            <Heart size={13} /> 즐겨찾기 ({favoriteIds.length})
          </button>
          <button
            type="button"
            className={`pill-btn ${listFilter === 'recent' ? 'active' : ''}`}
            onClick={() => setListFilter('recent')}
          >
            <Clock size={13} /> 최근 본 곡 ({recentIds.length})
          </button>
          <button
            type="button"
            className={`pill-btn ${auditOpen ? 'active' : ''}`}
            style={{ marginLeft: 'auto' }}
            onClick={() => setAuditOpen((v) => !v)}
          >
            <Info size={13} /> 저작권 검증 안내
          </button>
        </div>

        {auditOpen && (
          <div className="hymn-audit-box">
            <div style={{ fontWeight: 700, marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}>
              <ShieldCheck size={15} style={{ color: 'var(--accent)' }} />
              저작권 검증 및 제외 곡 투명 공개
            </div>
            <p style={{ fontSize: 12.5, lineHeight: 1.55, color: 'var(--text-secondary)', marginBottom: 8 }}>
              본 라이브러리는 작곡·작사·번역·편곡 저작권이 모두 독립적으로 확인된 퍼블릭 도메인 원곡과 자체 CC0 번역·4성부 MusicXML 악보만 포함합니다. 현대 찬송가집 이미지나 저작권 보호 번역본은 일체 사용하지 않습니다.
            </p>
            {EXCLUDED_COPYRIGHT_AUDIT.map((ex) => (
              <div key={ex.title_en} className="hymn-audit-excluded">
                <strong>
                  [배포 제외] {ex.title_ko} ({ex.title_en})
                </strong>
                <div style={{ fontSize: 12, marginTop: 3 }}>{ex.reason}</div>
              </div>
            ))}
          </div>
        )}
      </header>

      {/* Hymn List Cards */}
      {filteredHymns.length === 0 ? (
        <div className="hymn-empty-state">
          {listFilter === 'favorites'
            ? '아직 즐겨찾기한 찬송가가 없습니다. 곡 오른쪽 하트 아이콘을 눌러 추가해 보세요.'
            : listFilter === 'recent'
              ? '최근 열어본 찬송가가 없습니다.'
              : '검색 조건에 맞는 찬송가가 없습니다.'}
        </div>
      ) : (
        <div className="hymn-list-grid">
          {filteredHymns.map((hymn) => {
            const isFav = favoriteIds.includes(hymn.hymn_id);
            return (
              <div
                key={hymn.hymn_id}
                id={`hymn-card-${hymn.hymn_id}`}
                role="button"
                tabIndex={0}
                className="hymn-list-card"
                onClick={() => handleOpenHymn(hymn.hymn_id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleOpenHymn(hymn.hymn_id);
                  }
                }}
              >
                <div className="hymn-card-num">{hymn.hymn_number}</div>
                <div className="hymn-card-body">
                  <div className="hymn-card-title-ko">{hymn.title_ko}</div>
                  <div className="hymn-card-title-en">{hymn.title_en}</div>
                  <div className="hymn-card-meta">
                    <span>{hymn.key_signature}장조</span>
                    <span>·</span>
                    <span>{hymn.time_signature}</span>
                    <span>·</span>
                    <span>{hymn.tune_name}</span>
                  </div>
                </div>
                <button
                  type="button"
                  className={`icon-btn ${isFav ? 'active' : ''}`}
                  style={{ width: 34, height: 34, flexShrink: 0 }}
                  aria-label={isFav ? '즐겨찾기 해제' : '즐겨찾기 추가'}
                  onClick={(e) => handleToggleFavorite(hymn.hymn_id, e)}
                >
                  <Heart size={16} fill={isFav ? 'currentColor' : 'none'} />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
