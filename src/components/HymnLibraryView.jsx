import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  FileMusic,
  FileUp,
  Headphones,
  Heart,
  Info,
  Layers,
  Loader2,
  Music,
  Pause,
  Play,
  Repeat,
  Repeat1,
  RotateCcw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Square,
  Trash2,
  Volume2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { getHymnAudioTracks } from '../hymns/hymnAudioManifest';
import { HymnAudioPlayer } from '../hymns/hymnAudioPlayer';
import {
  deleteCustomHymnRecording,
  listCustomHymnRecordings,
  saveCustomHymnRecording,
} from '../hymns/hymnAudioStore';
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
  const [listFilter, setListFilter] = useState('all'); // 'all' | 'favorites' | 'recent' | 'hq'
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

  const prevHymn = selectedIndex > 0 ? VERIFIED_HYMNS[selectedIndex - 1] : null;
  const nextHymn =
    selectedIndex >= 0 && selectedIndex < VERIFIED_HYMNS.length - 1
      ? VERIFIED_HYMNS[selectedIndex + 1]
      : null;

  // High-quality performance audio tracks (bundled mastered MP3s + user's own IndexedDB recordings)
  const [customRecordings, setCustomRecordings] = useState([]);
  const [selectedTrackId, setSelectedTrackId] = useState('');
  const customRecordingInputRef = useRef(null);

  const bundledTracks = useMemo(
    () => (selectedHymn ? getHymnAudioTracks(selectedHymn.hymn_id) : []),
    [selectedHymn]
  );
  const allAudioTracks = useMemo(
    () => [...bundledTracks, ...customRecordings],
    [bundledTracks, customRecordings]
  );
  const activeAudioTrack = useMemo(() => {
    if (allAudioTracks.length === 0) return null;
    return allAudioTracks.find((t) => t.track_id === selectedTrackId) || allAudioTracks[0];
  }, [allAudioTracks, selectedTrackId]);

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
  const svgPages = useMemo(
    () => (renderResult.key === renderRequestKey ? renderResult.pages : []),
    [renderResult, renderRequestKey]
  );
  const verovioVersion = renderResult.version;
  const renderError = renderResult.key === renderRequestKey ? renderResult.error : '';
  const renderLoading = Boolean(selectedHymn && renderResult.key !== renderRequestKey);

  // Primary High-Quality Audio Player (HTML5 <audio> + MediaSession API)
  const audioPlayerRef = useRef(null);
  const [hqState, setHqState] = useState({
    isPlaying: false,
    isLoading: false,
    currentSec: 0,
    totalSec: 0,
    progress: 0,
    currentMeasure: 1,
    totalMeasures: 16,
    loop: false,
    abLoop: { enabled: false, startMeasure: 1, endMeasure: 4, startSec: 0, endSec: 0 },
    playbackRate: 1.0,
    volume: 0.9,
  });

  // Optional fallback MIDI preview player ONLY for hymns that don't yet have recorded MP3 tracks
  const midiPlayerRef = useRef(null);
  const [midiState, setMidiState] = useState({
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

  // Navigation refs for MediaSession lock-screen next/prev buttons
  const navHandlersRef = useRef({ prev: null, next: null });

  const handleOpenHymn = useCallback(
    (hymnId) => {
      audioPlayerRef.current?.stop();
      midiPlayerRef.current?.stop();
      setSelectedHymnId(hymnId);
      setSelectedTrackId('');
      setCustomRecordings([]);
      setCurrentPage(1);
      setRecentIds(recordRecentHymnId(activeProfileId, hymnId));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [activeProfileId]
  );

  useEffect(() => {
    navHandlersRef.current = {
      prev: prevHymn ? () => handleOpenHymn(prevHymn.hymn_id) : null,
      next: nextHymn ? () => handleOpenHymn(nextHymn.hymn_id) : null,
    };
  }, [prevHymn, nextHymn, handleOpenHymn]);

  // Initialize & dispose primary HQ AudioPlayer + secondary MIDI fallback player
  useEffect(() => {
    const hq = new HymnAudioPlayer({
      onState: (next) => setHqState(next),
      onError: (msg) => onNotify?.(msg),
      onPrevTrack: () => navHandlersRef.current.prev?.(),
      onNextTrack: () => navHandlersRef.current.next?.(),
    });
    const midi = new HymnMidiPlayer({
      onState: (next) => setMidiState(next),
    });
    audioPlayerRef.current = hq;
    midiPlayerRef.current = midi;
    return () => {
      hq.dispose();
      midi.dispose();
      audioPlayerRef.current = null;
      midiPlayerRef.current = null;
    };
  }, [onNotify]);

  // Load user's custom studio recordings from dedicated hymn IndexedDB when hymn changes
  useEffect(() => {
    if (!selectedHymn) return undefined;
    let cancelled = false;
    listCustomHymnRecordings(selectedHymn.hymn_id).then((rows) => {
      if (!cancelled) setCustomRecordings(rows);
    });
    return () => {
      cancelled = true;
    };
  }, [selectedHymn]);

  // Load active high-quality audio track into HymnAudioPlayer (or MIDI fallback when no recorded track exists)
  useEffect(() => {
    if (!selectedHymn) {
      audioPlayerRef.current?.loadTrack(null, null);
      midiPlayerRef.current?.loadHymn(null);
      return;
    }
    if (activeAudioTrack) {
      midiPlayerRef.current?.stop();
      audioPlayerRef.current?.loadTrack(selectedHymn, activeAudioTrack, false);
    } else {
      audioPlayerRef.current?.loadTrack(null, null);
      midiPlayerRef.current?.loadHymn(selectedHymn);
    }
  }, [selectedHymn, activeAudioTrack]);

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

  const activeMeasure = activeAudioTrack ? hqState.currentMeasure : midiState.currentMeasure;
  const isAnyPlaying = activeAudioTrack ? hqState.isPlaying : midiState.isPlaying;
  const hasPlaybackPosition = activeAudioTrack
    ? hqState.currentSec > 0.05
    : midiState.currentSec > 0.05;

  // Track user manual scrolling so auto-follow NEVER fights the user when they scroll up to pause/stop
  const userManualScrollUntilRef = useRef(0);
  const lastFollowedMeasureRef = useRef(0);

  useEffect(() => {
    if (!selectedHymn) return undefined;
    const markManualScroll = () => {
      userManualScrollUntilRef.current = Date.now() + 6000;
    };
    window.addEventListener('wheel', markManualScroll, { passive: true });
    window.addEventListener('touchmove', markManualScroll, { passive: true });
    return () => {
      window.removeEventListener('wheel', markManualScroll);
      window.removeEventListener('touchmove', markManualScroll);
    };
  }, [selectedHymn]);

  // Reset follow tracker when playback stops or hymn changes
  useEffect(() => {
    if (!isAnyPlaying) {
      lastFollowedMeasureRef.current = 0;
    }
  }, [isAnyPlaying, selectedHymnId]);

  // Real-time Verovio SVG Measure Sync Highlight + A-B Loop Range Highlight + Click-to-Seek!
  // IMPORTANT: Depends ONLY on activeMeasure & boolean hasPlaybackPosition (never currentSec at 60fps!)
  useEffect(() => {
    const stageEl = scoreStageRef.current;
    if (!stageEl || svgPages.length === 0) return undefined;

    const svgNS = 'http://www.w3.org/2000/svg';
    const pageEls = stageEl.querySelectorAll('.hymn-sheet-paper');
    let globalMeasureNum = 0;

    // Count measures per page to map global measure numbers accurately in single-page view too
    const pageMeasureOffsets = [];
    if (scoreViewMode === 'page' && currentPage > 1) {
      let countBefore = 0;
      for (let i = 0; i < currentPage - 1 && i < svgPages.length; i += 1) {
        const matches = svgPages[i].match(/class="measure"/g);
        countBefore += matches ? matches.length : 0;
      }
      globalMeasureNum = countBefore;
    }

    const clickCleanups = [];
    let activeElToFollow = null;

    pageEls.forEach((paperEl, pIdx) => {
      const measures = paperEl.querySelectorAll('g.measure');
      pageMeasureOffsets[pIdx] = globalMeasureNum + 1;

      measures.forEach((mEl) => {
        globalMeasureNum += 1;
        const mNum = globalMeasureNum;
        mEl.setAttribute('data-measure-num', String(mNum));

        // Remove any previous highlight rects inside this measure
        mEl.querySelectorAll('rect.hymn-measure-hl-bg, rect.hymn-measure-ab-bg').forEach((r) => r.remove());

        const isCurrent = mNum === activeMeasure && (isAnyPlaying || hasPlaybackPosition);
        const inAbRange =
          Boolean(activeAudioTrack && hqState.abLoop.enabled) &&
          mNum >= hqState.abLoop.startMeasure &&
          mNum <= hqState.abLoop.endMeasure;

        mEl.classList.toggle('hymn-measure-active', isCurrent);

        if (isCurrent || inAbRange) {
          try {
            const bbox = mEl.getBBox();
            if (bbox && bbox.width > 0 && bbox.height > 0) {
              if (inAbRange && !isCurrent) {
                const abRect = document.createElementNS(svgNS, 'rect');
                abRect.setAttribute('class', 'hymn-measure-ab-bg');
                abRect.setAttribute('x', String(bbox.x - 40));
                abRect.setAttribute('y', String(bbox.y - 40));
                abRect.setAttribute('width', String(bbox.width + 80));
                abRect.setAttribute('height', String(bbox.height + 80));
                mEl.insertBefore(abRect, mEl.firstChild);
              }
              if (isCurrent) {
                const hlRect = document.createElementNS(svgNS, 'rect');
                hlRect.setAttribute('class', 'hymn-measure-hl-bg');
                hlRect.setAttribute('x', String(bbox.x - 45));
                hlRect.setAttribute('y', String(bbox.y - 45));
                hlRect.setAttribute('width', String(bbox.width + 90));
                hlRect.setAttribute('height', String(bbox.height + 90));
                mEl.insertBefore(hlRect, mEl.firstChild);
                activeElToFollow = mEl;
              }
            }
          } catch {
            // Ignore SVG getBBox when hidden
          }
        }

        let downX = 0;
        let downY = 0;
        const onPointerDown = (ev) => {
          downX = ev.clientX || 0;
          downY = ev.clientY || 0;
        };
        const onMeasureClick = (ev) => {
          // Ignore touch-scroll drags that end over a measure
          if (Math.hypot((ev.clientX || 0) - downX, (ev.clientY || 0) - downY) > 10) {
            return;
          }
          if (activeAudioTrack) {
            const keepPlaying = Boolean(
              audioPlayerRef.current?.wantPlaying || audioPlayerRef.current?.isPlaying
            );
            audioPlayerRef.current?.seekToMeasure(mNum, keepPlaying);
          } else {
            onNotify?.(`마디 ${mNum} (고음질 음원이 연결된 곡에서 마디 탭 이동을 지원합니다)`);
          }
        };
        mEl.addEventListener('pointerdown', onPointerDown, { passive: true });
        mEl.addEventListener('click', onMeasureClick);
        clickCleanups.push(() => {
          mEl.removeEventListener('pointerdown', onPointerDown);
          mEl.removeEventListener('click', onMeasureClick);
        });
      });
    });

    // Gently keep active measure visible ONLY when measure advances & user has not scrolled manually
    if (
      isAnyPlaying &&
      activeElToFollow &&
      activeMeasure !== lastFollowedMeasureRef.current &&
      Date.now() >= userManualScrollUntilRef.current
    ) {
      lastFollowedMeasureRef.current = activeMeasure;
      const rect = activeElToFollow.getBoundingClientRect();
      const vh = window.innerHeight || 780;
      if (rect.top < 110 || rect.bottom > vh - 120) {
        activeElToFollow.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }

    return () => {
      clickCleanups.forEach((fn) => fn());
    };
  }, [
    svgPages,
    scoreViewMode,
    currentPage,
    activeMeasure,
    isAnyPlaying,
    hasPlaybackPosition,
    activeAudioTrack,
    hqState.abLoop.enabled,
    hqState.abLoop.startMeasure,
    hqState.abLoop.endMeasure,
    onNotify,
  ]);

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

  const handleAddCustomRecording = async (ev) => {
    const file = ev.target.files?.[0];
    ev.target.value = '';
    if (!file || !selectedHymn) return;
    try {
      const saved = await saveCustomHymnRecording({
        hymnId: selectedHymn.hymn_id,
        file,
      });
      const updated = await listCustomHymnRecordings(selectedHymn.hymn_id);
      setCustomRecordings(updated);
      setSelectedTrackId(saved.track_id);
      onNotify?.(`"${saved.label_ko}" 고음질 연주 음원을 기기에 영구 저장했습니다 (오프라인 재생 지원).`);
    } catch {
      onNotify?.('찬송가 음원 파일 저장에 실패했습니다.');
    }
  };

  const handleDeleteCustomRecording = async (trackId, e) => {
    e?.stopPropagation?.();
    if (!selectedHymn) return;
    await deleteCustomHymnRecording(trackId);
    const updated = await listCustomHymnRecordings(selectedHymn.hymn_id);
    setCustomRecordings(updated);
    if (selectedTrackId === trackId) {
      setSelectedTrackId('');
    }
    onNotify?.('등록한 녹음 음원을 삭제했습니다.');
  };

  const handleCacheTrackOffline = async () => {
    if (!activeAudioTrack?.url) return;
    try {
      const res = await fetch(activeAudioTrack.url);
      if (res.ok) {
        onNotify?.(`"${activeAudioTrack.label_ko}" 고음질 음원이 오프라인 캐시에 저장되었습니다.`);
      }
    } catch {
      onNotify?.('오프라인 상태이거나 음원 캐시에 실패했습니다.');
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
  const hqHymnCount = useMemo(
    () => VERIFIED_HYMNS.filter((h) => getHymnAudioTracks(h.hymn_id).length > 0).length,
    []
  );

  const filteredHymns = useMemo(() => {
    const base = searchVerifiedHymns(query);
    if (listFilter === 'hq') {
      return base.filter((h) => getHymnAudioTracks(h.hymn_id).length > 0);
    }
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

  // =========================================================================
  // HYMN DETAIL VIEW (HQ Recorded Performance Audio + Synced Verovio Score + Lyrics + Separate Copyrights)
  // =========================================================================
  if (selectedHymn) {
    const isFav = favoriteIds.includes(selectedHymn.hymn_id);
    const totalPages = Math.max(1, svgPages.length);
    const visiblePages =
      scoreViewMode === 'page'
        ? [{ pageNum: currentPage, svg: svgPages[currentPage - 1] || '' }]
        : svgPages.map((svg, i) => ({ pageNum: i + 1, svg }));
    const measureList = Array.from(
      { length: Math.max(1, hqState.totalMeasures || selectedHymn.score?.measures?.length || 1) },
      (_, i) => i + 1
    );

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
              audioPlayerRef.current?.stop();
              midiPlayerRef.current?.stop();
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

        {/* PRIMARY: High-Quality Real-Instrument Recorded Hymn Audio Player */}
        <section className="hymn-player-card" aria-label="고음질 찬송가 연주 음원 재생기">
          {/* Arrangement Version Switcher + User Studio Recording Upload */}
          <div className="hymn-arrangement-bar">
            {allAudioTracks.map((tr) => {
              const selected = activeAudioTrack?.track_id === tr.track_id;
              return (
                <button
                  key={tr.track_id}
                  id={`hymn-arr-${tr.arrangement_id}`}
                  type="button"
                  className={`hymn-arr-chip ${selected ? 'active' : ''}`}
                  onClick={() => setSelectedTrackId(tr.track_id)}
                >
                  <Headphones size={12} />
                  <span>{tr.short_label || tr.label_ko}</span>
                  {tr.is_custom && (
                    <span
                      role="button"
                      tabIndex={0}
                      aria-label={`${tr.label_ko} 삭제`}
                      style={{ display: 'inline-flex', marginLeft: 2 }}
                      onClick={(e) => handleDeleteCustomRecording(tr.track_id, e)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') handleDeleteCustomRecording(tr.track_id, e);
                      }}
                    >
                      <Trash2 size={11} />
                    </span>
                  )}
                </button>
              );
            })}
            <button
              id="hymn-add-recording-btn"
              type="button"
              className="hymn-arr-chip"
              title="MuseScore 4(MuseSounds)·BBC SO Discover·실연 WAV/MP3/AAC 음원을 기기에 영구 저장"
              onClick={() => customRecordingInputRef.current?.click()}
            >
              <FileUp size={12} /> + 내 음원 (WAV/MP3)
            </button>
            <input
              ref={customRecordingInputRef}
              type="file"
              accept="audio/wav,audio/x-wav,audio/mpeg,audio/mp4,audio/aac,audio/x-m4a,.wav,.mp3,.m4a,.aac"
              style={{ display: 'none' }}
              onChange={handleAddCustomRecording}
            />
          </div>

          {activeAudioTrack ? (
            <>
              {/* CD-Quality Audio Spec & Background MediaSession Indicator */}
              <div className="hymn-hq-spec-row">
                <span className="hymn-hq-badge">
                  <Headphones size={11} />
                  {activeAudioTrack.label_ko} · {(activeAudioTrack.sample_rate_hz / 1000).toFixed(1)}kHz{' '}
                  {activeAudioTrack.bit_depth}-bit {activeAudioTrack.format}
                  {activeAudioTrack.bitrate_kbps ? ` ${activeAudioTrack.bitrate_kbps}kbps` : ''}
                </span>
                {activeAudioTrack.url && (
                  <button
                    type="button"
                    className="btn-ghost"
                    style={{ fontSize: 11.5, padding: '2px 7px' }}
                    onClick={handleCacheTrackOffline}
                  >
                    <Download size={11} /> 오프라인 저장
                  </button>
                )}
              </div>

              {/* Transport Controls */}
              <div className="hymn-player-top">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <button
                    id="hymn-hq-play-btn"
                    type="button"
                    className="btn-primary hymn-play-circle"
                    aria-label={hqState.isPlaying ? '일시정지' : '재생'}
                    onClick={() => audioPlayerRef.current?.togglePlay()}
                  >
                    {hqState.isLoading && !hqState.isPlaying ? (
                      <Loader2 size={18} className="spin" />
                    ) : hqState.isPlaying ? (
                      <Pause size={18} />
                    ) : (
                      <Play size={18} />
                    )}
                  </button>
                  <button
                    id="hymn-hq-stop-btn"
                    type="button"
                    className="icon-btn"
                    title="완전 정지"
                    aria-label="재생 정지"
                    disabled={!hqState.isPlaying && hqState.currentSec < 0.05}
                    onClick={() => audioPlayerRef.current?.stop()}
                  >
                    <Square size={15} fill="currentColor" />
                  </button>
                  <button
                    id="hymn-hq-restart-btn"
                    type="button"
                    className="icon-btn"
                    title="처음부터 재생"
                    aria-label="처음부터 재생"
                    onClick={() => audioPlayerRef.current?.restart()}
                  >
                    <RotateCcw size={16} />
                  </button>
                  <button
                    id="hymn-hq-loop-btn"
                    type="button"
                    className={`icon-btn ${hqState.loop ? 'active' : ''}`}
                    title="전곡 반복 재생"
                    aria-label="전곡 반복 재생"
                    onClick={() => audioPlayerRef.current?.setLoop(!hqState.loop)}
                  >
                    <Repeat size={16} />
                  </button>
                  <button
                    id="hymn-hq-ab-btn"
                    type="button"
                    className={`icon-btn ${hqState.abLoop.enabled ? 'active' : ''}`}
                    title="구간 반복 (A-B)"
                    aria-label="구간 반복 (A-B)"
                    onClick={() =>
                      audioPlayerRef.current?.setAbLoop({ enabled: !hqState.abLoop.enabled })
                    }
                  >
                    <Repeat1 size={16} />
                  </button>
                </div>

                <div className="hymn-player-status">
                  <span className="hymn-measure-badge">
                    마디 {hqState.currentMeasure} / {hqState.totalMeasures}
                  </span>
                  <span className="hymn-time-text">
                    {formatClock(hqState.currentSec)} / {formatClock(hqState.totalSec)}
                  </span>
                </div>
              </div>

              {/* Seek Slider */}
              <input
                type="range"
                min={0}
                max={1}
                step={0.002}
                value={hqState.progress}
                onChange={(e) => audioPlayerRef.current?.seekRatio(Number(e.target.value))}
                aria-label="음원 재생 위치 이동"
                className="hymn-seek-slider"
              />

              {/* A-B Segment Loop Control Bar */}
              <div className={`hymn-ab-loop-bar ${hqState.abLoop.enabled ? 'active' : ''}`}>
                <strong style={{ fontSize: 12 }}>구간 반복 (A–B)</strong>
                <select
                  className="hymn-ab-select"
                  aria-label="구간 반복 시작 마디 A"
                  value={hqState.abLoop.startMeasure}
                  onChange={(e) =>
                    audioPlayerRef.current?.setAbLoop({
                      startMeasure: Number(e.target.value),
                      enabled: true,
                    })
                  }
                >
                  {measureList.map((m) => (
                    <option key={m} value={m}>
                      A: {m}마디
                    </option>
                  ))}
                </select>
                <span>~</span>
                <select
                  className="hymn-ab-select"
                  aria-label="구간 반복 끝 마디 B"
                  value={hqState.abLoop.endMeasure}
                  onChange={(e) =>
                    audioPlayerRef.current?.setAbLoop({
                      endMeasure: Number(e.target.value),
                      enabled: true,
                    })
                  }
                >
                  {measureList
                    .filter((m) => m >= hqState.abLoop.startMeasure)
                    .map((m) => (
                      <option key={m} value={m}>
                        B: {m}마디
                      </option>
                    ))}
                </select>
                <button
                  type="button"
                  className={`pill-btn ${hqState.abLoop.enabled ? 'active' : ''}`}
                  style={{ padding: '3px 9px', fontSize: 11.5, marginLeft: 'auto' }}
                  onClick={() =>
                    audioPlayerRef.current?.setAbLoop({ enabled: !hqState.abLoop.enabled })
                  }
                >
                  {hqState.abLoop.enabled ? '구간 반복 켜짐' : '구간 반복 끄기'}
                </button>
              </div>

              {/* Speed & Volume Sliders */}
              <div className="hymn-mixer-grid audio-hq">
                <label className="hymn-slider-label">
                  <span>
                    <SlidersHorizontal size={12} /> 속도 {hqState.playbackRate.toFixed(2)}x (음정 유지)
                  </span>
                  <input
                    type="range"
                    min={0.75}
                    max={1.25}
                    step={0.05}
                    value={hqState.playbackRate}
                    onChange={(e) => audioPlayerRef.current?.setPlaybackRate(Number(e.target.value))}
                  />
                </label>

                <label className="hymn-slider-label">
                  <span>
                    <Volume2 size={12} /> 음량 {Math.round(hqState.volume * 100)}%
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={hqState.volume}
                    onChange={(e) => audioPlayerRef.current?.setVolume(Number(e.target.value))}
                  />
                </label>
              </div>

              <div style={{ fontSize: 11.5, color: 'var(--text-muted)', lineHeight: 1.45 }}>
                악보 마디를 탭해 위치를 이동할 수 있습니다. · 재생 중 자유롭게 스크롤 가능 (하단 미니 바에서 언제든 정지)
              </div>
            </>
          ) : (
            /* Secondary Fallback Preview for hymns not yet in the 5-hymn recorded audio pilot */
            <>
              <div className="hymn-hq-spec-row">
                <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                  고음질 녹음 음원 준비 예정 곡입니다. 위 <strong>[+ 내 녹음 MP3/AAC]</strong>로 직접 음원을 연결하거나 보조 미리듣기를 이용하실 수 있습니다.
                </span>
              </div>
              <div className="hymn-player-top">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <button
                    id="hymn-midi-play-btn"
                    type="button"
                    className="btn-primary hymn-play-circle"
                    aria-label={midiState.isPlaying ? '일시정지' : '보조 미리듣기 재생'}
                    onClick={() => midiPlayerRef.current?.togglePlay()}
                  >
                    {midiState.isPlaying ? <Pause size={18} /> : <Play size={18} />}
                  </button>
                  <button
                    id="hymn-midi-stop-btn"
                    type="button"
                    className="icon-btn"
                    title="완전 정지"
                    aria-label="재생 정지"
                    disabled={!midiState.isPlaying && midiState.currentSec < 0.05}
                    onClick={() => midiPlayerRef.current?.stop()}
                  >
                    <Square size={15} fill="currentColor" />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label="처음부터 재생"
                    onClick={() => midiPlayerRef.current?.restart()}
                  >
                    <RotateCcw size={16} />
                  </button>
                  <button
                    type="button"
                    className={`icon-btn ${midiState.loop ? 'active' : ''}`}
                    aria-label="반복 재생"
                    onClick={() => midiPlayerRef.current?.setLoop(!midiState.loop)}
                  >
                    <Repeat size={16} />
                  </button>
                </div>
                <div className="hymn-player-status">
                  <span className="hymn-measure-badge">마디 {midiState.currentMeasure}</span>
                  <span className="hymn-time-text">
                    {formatClock(midiState.currentSec)} / {formatClock(midiState.totalSec)}
                  </span>
                </div>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.005}
                value={midiState.progress}
                onChange={(e) => midiPlayerRef.current?.seekRatio(Number(e.target.value))}
                aria-label="보조 미리듣기 위치"
                className="hymn-seek-slider"
              />
            </>
          )}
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

        {/* Verovio Engraved Sheet Music Surface (with live measure highlight & tap-to-seek) */}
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

        {/* SEPARATE COPYRIGHT CARD 1: Audio Recording Provenance & Quality Spec (Policy #10) */}
        {activeAudioTrack && (
          <section className="hymn-info-card">
            <div className="hymn-card-head">
              <h3>연주 음원 정보 및 음원 저작권 출처</h3>
              <span className="hymn-pd-pill">카테고리: 찬송가 연주 (묵상 BGM과 분리)</span>
            </div>
            <dl className="hymn-meta-dl">
              <div>
                <dt>선택 편곡</dt>
                <dd>{activeAudioTrack.label_ko}</dd>
              </div>
              <div>
                <dt>악기 구성</dt>
                <dd>{activeAudioTrack.instruments}</dd>
              </div>
              <div>
                <dt>음질 규격</dt>
                <dd>
                  {(activeAudioTrack.sample_rate_hz / 1000).toFixed(1)}kHz · {activeAudioTrack.bit_depth}-bit CD급 마스터링 · {activeAudioTrack.format}
                  {activeAudioTrack.bitrate_kbps ? ` (${activeAudioTrack.bitrate_kbps}kbps 스테레오)` : ''}
                  {activeAudioTrack.size_bytes ? ` · ${(activeAudioTrack.size_bytes / 1024).toFixed(0)}KB` : ''}
                </dd>
              </div>
              <div>
                <dt>음원 라이선스</dt>
                <dd style={{ color: 'var(--accent)', fontWeight: 700 }}>{activeAudioTrack.audio_license}</dd>
              </div>
              <div>
                <dt>음원 출처</dt>
                <dd>{activeAudioTrack.audio_copyright_source}</dd>
              </div>
            </dl>
            {selectedHymn.hymn_id === 'pd-amazing-grace' && (
              <div
                style={{
                  marginTop: 12,
                  paddingTop: 10,
                  borderTop: '1px dashed var(--border)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-primary)' }}>
                  무료 영화음악급 외부 엔진 연동 파일 (PC 렌더링 후 위 [+ 내 음원]으로 탑재)
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  <a
                    href="./audio/hymns/pro/amazing_grace_musescore4.musicxml"
                    download="amazing_grace_musescore4.musicxml"
                    className="hymn-arr-chip"
                    style={{ textDecoration: 'none' }}
                    title="MuseScore Studio 4 + MuseSounds 무료 True-Legato 13파트 풀 스코어"
                  >
                    <Download size={12} /> MuseScore 4 (MuseSounds) MusicXML
                  </a>
                  <a
                    href="./audio/hymns/pro/amazing_grace_daw_bbcsod.mid"
                    download="amazing_grace_daw_bbcsod.mid"
                    className="hymn-arr-chip"
                    style={{ textDecoration: 'none' }}
                    title="Spitfire BBC SO Discover / Berlin Free Orchestra용 24트랙 CC1+CC11 MIDI"
                  >
                    <Download size={12} /> BBC SO / DAW MIDI (CC1+CC11)
                  </a>
                  <a
                    href="./audio/hymns/pro/amazing_grace_reaper_bbcsod.rpp"
                    download="amazing_grace_reaper_bbcsod.rpp"
                    className="hymn-arr-chip"
                    style={{ textDecoration: 'none' }}
                    title="REAPER 1-클릭 오케스트라 프로젝트 템플릿"
                  >
                    <Download size={12} /> REAPER 프로젝트 (.rpp)
                  </a>
                </div>
              </div>
            )}
          </section>
        )}

        {/* SEPARATE COPYRIGHT CARD 2: Sheet Music & Lyrics Provenance (Policy #10) */}
        <section className="hymn-info-card">
          <div className="hymn-card-head">
            <h3>악보·가사 정보 및 저작권 출처</h3>
            <button
              type="button"
              className="btn-ghost"
              style={{ fontSize: 12, padding: '4px 8px', border: '1px solid var(--border)' }}
              onClick={handleDownloadMusicXml}
            >
              <FileMusic size={13} /> MusicXML 저장
            </button>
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
              <dt>악보 편곡</dt>
              <dd>{selectedHymn.arrangement_information}</dd>
            </div>
            <div>
              <dt>악보 저작권</dt>
              <dd style={{ color: 'var(--accent)', fontWeight: 700 }}>
                퍼블릭 도메인 검증 완료 (오프라인 내장)
              </dd>
            </div>
            <div>
              <dt>악보 출처</dt>
              <dd>{selectedHymn.copyright_source}</dd>
            </div>
          </dl>
          <div className="hymn-engine-credit">
            악보 렌더링 엔진: Verovio {verovioVersion || '6.5.0'} (LGPL-3.0) · 음원 재생: HTML5 Audio + MediaSession API (화면 꺼짐 제어 지원)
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

        {/* Floating Mini Playback Control Bar — always reachable while scrolling sheet music or lyrics */}
        {(isAnyPlaying || hasPlaybackPosition) && (
          <div className="hymn-floating-player" role="region" aria-label="찬송가 재생 빠른 제어">
            <div className="hymn-floating-info">
              <strong className="hymn-floating-title">
                {selectedHymn.hymn_number}장 {selectedHymn.title_ko}
              </strong>
              <span className="hymn-floating-meta">
                마디 {activeMeasure} ·{' '}
                {formatClock(activeAudioTrack ? hqState.currentSec : midiState.currentSec)} /{' '}
                {formatClock(activeAudioTrack ? hqState.totalSec : midiState.totalSec)}
              </span>
            </div>
            <div className="hymn-floating-actions">
              <button
                id="hymn-floating-toggle-btn"
                type="button"
                className="btn-primary hymn-floating-btn"
                aria-label={isAnyPlaying ? '일시정지' : '재생'}
                onClick={() =>
                  activeAudioTrack
                    ? audioPlayerRef.current?.togglePlay()
                    : midiPlayerRef.current?.togglePlay()
                }
              >
                {isAnyPlaying ? <Pause size={15} /> : <Play size={15} />}
                <span>{isAnyPlaying ? '일시정지' : '재생'}</span>
              </button>
              <button
                id="hymn-floating-stop-btn"
                type="button"
                className="btn-secondary hymn-floating-btn"
                aria-label="재생 정지"
                onClick={() =>
                  activeAudioTrack
                    ? audioPlayerRef.current?.stop()
                    : midiPlayerRef.current?.stop()
                }
              >
                <Square size={13} fill="currentColor" />
                <span>정지</span>
              </button>
            </div>
          </div>
        )}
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
              44.1kHz 고음질 피아노·스트링 연주 음원 + Verovio MusicXML 악보 마디 연동 (오프라인)
            </p>
          </div>
          <span className="hymn-pd-pill">
            <Headphones size={13} /> 고음질 {hqHymnCount}곡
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

        {/* Filter Chips: All / HQ Audio / Favorites / Recent */}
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
            className={`pill-btn ${listFilter === 'hq' ? 'active' : ''}`}
            onClick={() => setListFilter('hq')}
          >
            <Headphones size={13} /> 고음질 연주 ({hqHymnCount})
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
            <Info size={13} /> 저작권 안내
          </button>
        </div>

        {auditOpen && (
          <div className="hymn-audit-box">
            <div style={{ fontWeight: 700, marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}>
              <ShieldCheck size={15} style={{ color: 'var(--accent)' }} />
              악보·음원 저작권 분리 검증 및 제외 곡 안내
            </div>
            <p style={{ fontSize: 12.5, lineHeight: 1.55, color: 'var(--text-secondary)', marginBottom: 8 }}>
              악보 데이터(퍼블릭 도메인 원곡 + CC0 자체 직역·4성부 MusicXML)와 연주 음원(44.1kHz/16-bit/192kbps 마스터링 MP3 · FluidR3_GM MIT 실제 악기 샘플 기반 자체 제작)의 저작권과 출처를 곡별로 각각 관리합니다. 찬송가 연주 음원은 묵상 배경음악과 별도 카테고리로 분리 저장됩니다.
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
            const tracks = getHymnAudioTracks(hymn.hymn_id);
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
                    {tracks.length > 0 && (
                      <>
                        <span>·</span>
                        <span className="hymn-hq-badge" style={{ padding: '1px 6px', fontSize: 10.5 }}>
                          <Headphones size={10} /> 44.1kHz MP3 ({tracks.length}편곡)
                        </span>
                      </>
                    )}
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
