import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Eraser,
  Highlighter,
  Minus,
  PenTool,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';

const INK_COLORS = [
  { id: 'ink', label: '먹빛', light: '#24201b', dark: '#f0e9de' },
  { id: 'red', label: '빨강', light: '#c93c32', dark: '#f2786d' },
  { id: 'blue', label: '파랑', light: '#2b6cb0', dark: '#6eb4f7' },
  { id: 'amber', label: '금빛', light: '#b7791f', dark: '#eab949' },
  { id: 'green', label: '초록', light: '#2f7a53', dark: '#6cc494' },
];

function resolveStrokeColor(colorId, theme) {
  const found = INK_COLORS.find((c) => c.id === colorId) || INK_COLORS[0];
  return theme === 'dark' ? found.dark : found.light;
}

function computeSafeDpr(heightPx) {
  const raw = Math.min(window.devicePixelRatio || 1, 2);
  // Keep canvas pixel height under 8192px so mobile GPUs never drop or lag tall chapters
  const maxByHeight = heightPx > 0 ? 8192 / heightPx : raw;
  return Math.max(0.75, Math.min(raw, maxByHeight));
}

function getPenWidth(baseWidth, pressure) {
  const p = typeof pressure === 'number' && pressure > 0 ? pressure : 0.5;
  return Math.max(1.15, (baseWidth || 2.5) * (0.55 + p * 1.05));
}

/**
 * Draw a complete stroke cleanly with quadratic Bezier midpoint smoothing.
 * Highlighter uses a single unified path so translucent ink has no dark overlapping joints.
 */
function drawStrokeOnCtx(ctx, stroke, widthPx, theme) {
  const pts = stroke.points || [];
  if (pts.length === 0) return;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const color = resolveStrokeColor(stroke.color, theme);

  if (stroke.tool === 'highlighter') {
    ctx.globalAlpha = theme === 'dark' ? 0.34 : 0.3;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = (stroke.width || 3) * 5.2;
  } else {
    ctx.globalAlpha = 0.94;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = stroke.width || 2.5;
  }

  // Straight underline tool: crisp horizontal underline from start point to current X
  if (stroke.tool === 'line' && pts.length >= 2) {
    const first = pts[0];
    const last = pts[pts.length - 1];
    ctx.beginPath();
    ctx.moveTo(first.xr * widthPx, first.y);
    ctx.lineTo(last.xr * widthPx, first.y);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (pts.length === 1) {
    const r = (stroke.tool === 'pen' ? getPenWidth(stroke.width, pts[0].p) : ctx.lineWidth) / 2;
    ctx.beginPath();
    ctx.arc(pts[0].xr * widthPx, pts[0].y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  // Highlighter: single continuous Bezier path (uniform alpha, no overlapping dots)
  if (stroke.tool === 'highlighter') {
    ctx.beginPath();
    ctx.moveTo(pts[0].xr * widthPx, pts[0].y);
    for (let i = 1; i < pts.length - 1; i += 1) {
      const p1x = pts[i].xr * widthPx;
      const p1y = pts[i].y;
      const midX = (p1x + pts[i + 1].xr * widthPx) / 2;
      const midY = (p1y + pts[i + 1].y) / 2;
      ctx.quadraticCurveTo(p1x, p1y, midX, midY);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last.xr * widthPx, last.y);
    ctx.stroke();
    ctx.restore();
    return;
  }

  // Pen: smooth quadratic Bezier segments with gently smoothed pressure width
  let prevMidX = pts[0].xr * widthPx;
  let prevMidY = pts[0].y;
  let smoothP = typeof pts[0].p === 'number' && pts[0].p > 0 ? pts[0].p : 0.5;

  for (let i = 1; i < pts.length; i += 1) {
    const p1x = pts[i].xr * widthPx;
    const p1y = pts[i].y;
    const rawP = typeof pts[i].p === 'number' && pts[i].p > 0 ? pts[i].p : 0.5;
    smoothP = smoothP * 0.65 + rawP * 0.35;

    const prevX = pts[i - 1].xr * widthPx;
    const prevY = pts[i - 1].y;
    const nextMidX = i === pts.length - 1 ? p1x : (prevX + p1x) / 2;
    const nextMidY = i === pts.length - 1 ? p1y : (prevY + p1y) / 2;

    ctx.lineWidth = getPenWidth(stroke.width, smoothP);
    ctx.beginPath();
    ctx.moveTo(prevMidX, prevMidY);
    ctx.quadraticCurveTo(prevX, prevY, nextMidX, nextMidY);
    ctx.stroke();

    prevMidX = nextMidX;
    prevMidY = nextMidY;
  }
  ctx.restore();
}

/**
 * Draw ONLY the latest incremental Bezier segment of an active pen stroke onto the live canvas.
 * O(1) cost per pointer event -> zero lag even on long chapters with 240Hz Galaxy S-Pen!
 */
function drawIncrementalPenSegment(ctx, prevMid, ctrlPt, nextMid, color, baseWidth, smoothP) {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.globalAlpha = 0.94;
  ctx.strokeStyle = color;
  ctx.lineWidth = getPenWidth(baseWidth, smoothP);
  ctx.beginPath();
  ctx.moveTo(prevMid.x, prevMid.y);
  ctx.quadraticCurveTo(ctrlPt.x, ctrlPt.y, nextMid.x, nextMid.y);
  ctx.stroke();
  ctx.restore();
}

function isSPenBarrelButton(e) {
  if (!e || e.pointerType !== 'pen') return false;
  return (
    e.button === 5 ||
    e.button === 2 ||
    e.button === 1 ||
    (typeof e.buttons === 'number' &&
      ((e.buttons & 32) !== 0 || (e.buttons & 2) !== 0 || (e.buttons & 4) !== 0))
  );
}

function drawEraserCursor(ctx, x, y, radius = 20) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(201, 60, 50, 0.14)';
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = 'rgba(201, 60, 50, 0.85)';
  ctx.stroke();
  ctx.restore();
}

function distToSegmentSq(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 0.0001) {
    const ox = px - x1;
    const oy = py - y1;
    return ox * ox + oy * oy;
  }
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  const projX = x1 + t * dx;
  const projY = y1 + t * dy;
  const ox = px - projX;
  const oy = py - projY;
  return ox * ox + oy * oy;
}

function pointHitsStroke(px, py, stroke, widthPx, radius = 24) {
  const pts = stroke.points || [];
  if (pts.length === 0) return false;
  const extraHalfWidth =
    stroke.tool === 'highlighter' ? ((stroke.width || 3) * 5.2) / 2 : (stroke.width || 2.5) / 2;
  const hitR = radius + extraHalfWidth;
  const hitRSq = hitR * hitR;

  if (stroke.tool === 'line' && pts.length >= 2) {
    const x1 = pts[0].xr * widthPx;
    const x2 = pts[pts.length - 1].xr * widthPx;
    const y = pts[0].y;
    return distToSegmentSq(px, py, x1, y, x2, y) <= hitRSq;
  }

  if (pts.length === 1) {
    const sx = pts[0].xr * widthPx;
    const sy = pts[0].y;
    return (px - sx) * (px - sx) + (py - sy) * (py - sy) <= hitRSq;
  }

  for (let i = 0; i < pts.length - 1; i += 1) {
    const x1 = pts[i].xr * widthPx;
    const y1 = pts[i].y;
    const x2 = pts[i + 1].xr * widthPx;
    const y2 = pts[i + 1].y;
    if (distToSegmentSq(px, py, x1, y1, x2, y2) <= hitRSq) return true;
  }
  return false;
}

/**
 * Floating ink toolbar for Galaxy S-Pen & touch drawing directly over Scripture chapters.
 */
export function InkToolbar({
  drawMode,
  sPenAuto,
  tool,
  color,
  width,
  strokeCount,
  diagOpen,
  diagText,
  onToggleDiag,
  onToggleDrawMode,
  onToggleSPenAuto,
  onChangeTool,
  onChangeColor,
  onChangeWidth,
  onUndo,
  onClearAll,
  onClose,
}) {
  return (
    <div className="ink-toolbar" role="region" aria-label="S펜 및 손필기 도구">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <button
            id="ink-tool-pen"
            type="button"
            className={`ink-tool-btn ${tool === 'pen' ? 'active' : ''}`}
            onClick={() => onChangeTool('pen')}
            title="손글씨 · 자유 펜 (S펜 필압 지원)"
          >
            <PenTool size={14} />
            <span>펜</span>
          </button>
          <button
            id="ink-tool-line"
            type="button"
            className={`ink-tool-btn ${tool === 'line' ? 'active' : ''}`}
            onClick={() => onChangeTool('line')}
            title="직선 밑줄"
          >
            <Minus size={14} />
            <span>밑줄</span>
          </button>
          <button
            id="ink-tool-highlighter"
            type="button"
            className={`ink-tool-btn ${tool === 'highlighter' ? 'active' : ''}`}
            onClick={() => onChangeTool('highlighter')}
            title="손 형광펜"
          >
            <Highlighter size={14} />
            <span>형광펜</span>
          </button>
          <button
            id="ink-tool-eraser"
            type="button"
            className={`ink-tool-btn ${tool === 'eraser' ? 'active' : ''}`}
            onClick={() => onChangeTool('eraser')}
            title="획 지우개 (두 손가락 탭으로 실행취소 가능)"
          >
            <Eraser size={14} />
            <span>지우개</span>
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <button
            type="button"
            className="icon-btn"
            style={{ width: 30, height: 30 }}
            disabled={strokeCount === 0}
            title="실행 취소 (두 손가락 탭)"
            aria-label="필기 실행 취소"
            onClick={onUndo}
          >
            <RotateCcw size={15} />
          </button>
          <button
            type="button"
            className="icon-btn"
            style={{ width: 30, height: 30, color: 'var(--danger)' }}
            disabled={strokeCount === 0}
            title="이 장 필기 모두 지우기"
            aria-label="이 장 필기 모두 지우기"
            onClick={onClearAll}
          >
            <Trash2 size={15} />
          </button>
          <button
            type="button"
            className="icon-btn"
            style={{ width: 30, height: 30 }}
            aria-label="필기 도구 닫기"
            onClick={onClose}
          >
            <X size={16} />
          </button>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginTop: 8 }}>
        {/* Ink colors */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
          {INK_COLORS.map((c) => (
            <button
              key={c.id}
              type="button"
              className={`swatch-btn ${color === c.id ? 'active' : ''}`}
              style={{ width: 22, height: 22, backgroundColor: c.light }}
              aria-label={`${c.label} 잉크`}
              onClick={() => onChangeColor(c.id)}
            />
          ))}
        </div>

        {/* Thickness */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          {[
            { v: 1.8, label: '얇게' },
            { v: 3, label: '보통' },
            { v: 5, label: '굵게' },
          ].map((opt) => (
            <button
              key={opt.v}
              type="button"
              className={`ink-tool-btn ${width === opt.v ? 'active' : ''}`}
              style={{ padding: '4px 8px', fontSize: 11.5 }}
              onClick={() => onChangeWidth(opt.v)}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {/* Finger draw toggle, S-Pen auto, and optional S-Pen button diagnostics */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginLeft: 'auto', flexWrap: 'wrap' }}>
          <button
            id="ink-finger-draw-toggle"
            type="button"
            className={`ink-tool-btn ${drawMode ? 'active' : ''}`}
            onClick={onToggleDrawMode}
          >
            {drawMode ? '손가락 필기 ON' : '손가락 스크롤'}
          </button>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11.5, color: 'var(--text-secondary)', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={sPenAuto}
              onChange={(e) => onToggleSPenAuto(e.target.checked)}
              style={{ accentColor: 'var(--accent)' }}
            />
            S펜 자동
          </label>
          <button
            id="ink-spen-diag-btn"
            type="button"
            className={`ink-tool-btn ${diagOpen ? 'active' : ''}`}
            style={{ padding: '3px 7px', fontSize: 11 }}
            onClick={onToggleDiag}
            title="S펜 버튼 신호 확인"
          >
            버튼확인
          </button>
        </div>
      </div>

      {diagOpen && (
        <div
          style={{
            marginTop: 7,
            padding: '6px 9px',
            borderRadius: 8,
            backgroundColor: 'var(--bg-subtle)',
            border: '1px solid var(--border)',
            fontSize: 11.5,
            color: 'var(--text-secondary)',
            fontFamily: 'monospace',
          }}
        >
          {diagText || 'S펜을 화면 가까이 대고 가운데 버튼을 눌러보세요 (두 손가락 탭 = 실행취소)'}
        </div>
      )}
    </div>
  );
}

/**
 * Dual-canvas vector ink overlay over Scripture chapters:
 * - baseCanvasRef: holds committed strokes (only redrawn on stroke commit / theme / resize)
 * - liveCanvasRef: incremental O(1) Bezier drawing during pointermove with getCoalescedEvents()
 * - Galaxy S-Pen hover pre-locks touch-action: none BEFORE tip touches screen, eliminating Android pointercancel!
 */
export default function ChapterInkLayer({
  stageRef,
  strokes,
  theme,
  drawMode,
  inkModeActive = false,
  sPenAuto,
  tool,
  color,
  width,
  diagOpen = false,
  onDiagEvent,
  onToggleEraserByButton,
  onTwoFingerUndo,
  onCommitStrokes,
  onSPenDetected,
}) {
  const baseCanvasRef = useRef(null);
  const liveCanvasRef = useRef(null);
  const activeStrokeRef = useRef(null);
  const strokesRef = useRef(strokes);
  const propsRef = useRef({
    theme,
    drawMode,
    inkModeActive,
    sPenAuto,
    tool,
    color,
    width,
    diagOpen,
    onDiagEvent,
    onToggleEraserByButton,
    onTwoFingerUndo,
    onCommitStrokes,
    onSPenDetected,
  });
  const [size, setSize] = useState({ w: 0, h: 0 });

  useEffect(() => {
    strokesRef.current = strokes;
  }, [strokes]);

  useEffect(() => {
    propsRef.current = {
      theme,
      drawMode,
      inkModeActive,
      sPenAuto,
      tool,
      color,
      width,
      diagOpen,
      onDiagEvent,
      onToggleEraserByButton,
      onTwoFingerUndo,
      onCommitStrokes,
      onSPenDetected,
    };
  }, [
    theme,
    drawMode,
    inkModeActive,
    sPenAuto,
    tool,
    color,
    width,
    diagOpen,
    onDiagEvent,
    onToggleEraserByButton,
    onTwoFingerUndo,
    onCommitStrokes,
    onSPenDetected,
  ]);

  const syncCanvasDimensions = useCallback((canvas, w, h) => {
    if (!canvas || w <= 0 || h <= 0) return null;
    const dpr = computeSafeDpr(h);
    const pw = Math.max(1, Math.floor(w * dpr));
    const ph = Math.max(1, Math.floor(h * dpr));
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    const ctx = canvas.getContext('2d', { alpha: true });
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return ctx;
  }, []);

  const redrawBase = useCallback(() => {
    const stage = stageRef.current;
    const baseCanvas = baseCanvasRef.current;
    if (!stage || !baseCanvas) return;
    const list = strokesRef.current || [];
    if (list.length === 0) {
      baseCanvas.style.visibility = 'hidden';
      if (baseCanvas.width !== 0 || baseCanvas.height !== 0) {
        baseCanvas.width = 0;
        baseCanvas.height = 0;
      }
      return;
    }
    const w = stage.clientWidth;
    const h = stage.scrollHeight;
    if (w <= 0 || h <= 0) return;

    baseCanvas.style.visibility = 'visible';
    const ctx = syncCanvasDimensions(baseCanvas, w, h);
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);
    const currentTheme = propsRef.current.theme;
    list.forEach((st) => drawStrokeOnCtx(ctx, st, w, currentTheme));
  }, [stageRef, syncCanvasDimensions]);

  // Keep canvas sizes matched to chapter content without interrupting an active stroke
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return undefined;

    const updateSize = () => {
      if (activeStrokeRef.current) return;
      const w = stage.clientWidth;
      const h = stage.scrollHeight;
      setSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
    };
    updateSize();

    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateSize) : null;
    ro?.observe(stage);
    window.addEventListener('resize', updateSize);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', updateSize);
    };
  }, [stageRef]);

  // Redraw committed base canvas ONLY when strokes, theme, or chapter dimensions change
  useEffect(() => {
    redrawBase();
    const liveCanvas = liveCanvasRef.current;
    if (liveCanvas && !activeStrokeRef.current) {
      liveCanvas.style.visibility = 'hidden';
      if (liveCanvas.width !== 0 || liveCanvas.height !== 0) {
        liveCanvas.width = 0;
        liveCanvas.height = 0;
      }
    }
  }, [strokes, theme, size, redrawBase]);

  // Hide hover eraser ring immediately if user switches away from eraser tool
  useEffect(() => {
    if (tool !== 'eraser' && !activeStrokeRef.current) {
      const liveCanvas = liveCanvasRef.current;
      if (liveCanvas && liveCanvas.style.visibility !== 'hidden') {
        const ctx = liveCanvas.getContext('2d');
        ctx?.clearRect(0, 0, liveCanvas.width, liveCanvas.height);
        liveCanvas.style.visibility = 'hidden';
      }
    }
  }, [tool]);

  // Attach pointer & touch listeners ONCE per stage mount (never torn down mid-stroke!)
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return undefined;

    let penHovering = false;
    let penDetectedDuringStroke = false;
    let barrelPressed = false;
    let hoverZeroSince = 0;
    let lastBarrelToggleTs = 0;
    let lastDiagTs = 0;
    let twoFingerStartTs = 0;
    let twoFingerMoved = false;

    const reportDiag = (evName, e, extra = '') => {
      if (!propsRef.current.diagOpen || !propsRef.current.onDiagEvent) return;
      const now = performance.now();
      if (evName === 'hover' && now - lastDiagTs < 120) return;
      lastDiagTs = now;
      const pType = e?.pointerType || '-';
      const btn = typeof e?.button === 'number' ? e.button : '-';
      const btns = typeof e?.buttons === 'number' ? e.buttons : '-';
      const pres = typeof e?.pressure === 'number' ? e.pressure.toFixed(2) : '-';
      propsRef.current.onDiagEvent(
        `${evName} | type:${pType} btn:${btn} btns:${btns} p:${pres}${extra ? ` (${extra})` : ''}`
      );
    };

    const clearTextSelection = () => {
      try {
        window.getSelection?.()?.removeAllRanges?.();
      } catch {
        // Ignore selection errors
      }
    };

    const showHoverEraserRing = (x, y) => {
      const liveCanvas = liveCanvasRef.current;
      if (!liveCanvas) return;
      const w = Math.max(1, stage.clientWidth);
      const h = Math.max(1, stage.scrollHeight);
      liveCanvas.style.visibility = 'visible';
      const liveCtx = syncCanvasDimensions(liveCanvas, w, h);
      if (liveCtx) {
        liveCtx.clearRect(0, 0, w, h);
        drawEraserCursor(liveCtx, x, y, 22);
      }
    };

    const hideHoverEraserRing = () => {
      if (activeStrokeRef.current) return;
      const liveCanvas = liveCanvasRef.current;
      if (liveCanvas && liveCanvas.style.visibility !== 'hidden') {
        const ctx = liveCanvas.getContext('2d');
        ctx?.clearRect(0, 0, liveCanvas.width, liveCanvas.height);
        liveCanvas.style.visibility = 'hidden';
      }
    };

    const triggerEraserToggle = (reason, e, showRingAtPoint = true) => {
      const now = performance.now();
      if (now - lastBarrelToggleTs < 380) return;
      lastBarrelToggleTs = now;
      const wasEraser = propsRef.current.tool === 'eraser';
      propsRef.current.onToggleEraserByButton?.();
      reportDiag(reason, e, wasEraser ? '펜 복귀' : '지우개 선택됨');
      if (
        !wasEraser &&
        showRingAtPoint &&
        typeof e?.clientX === 'number' &&
        typeof e?.clientY === 'number'
      ) {
        const rect = stage.getBoundingClientRect();
        showHoverEraserRing(e.clientX - rect.left, e.clientY - rect.top);
      } else if (wasEraser) {
        hideHoverEraserRing();
      }
    };

    const setPenTouchLock = (locked) => {
      if (locked) {
        stage.style.touchAction = 'none';
        stage.classList.add('spen-mode-no-select');
        document.body.classList.add('spen-mode-no-select');
        clearTextSelection();
      } else {
        if (!propsRef.current.drawMode) {
          stage.style.touchAction = '';
        }
        if (!propsRef.current.inkModeActive) {
          stage.classList.remove('spen-mode-no-select');
          document.body.classList.remove('spen-mode-no-select');
        }
      }
    };

    const getCoordsFromEvent = (ev, rect, w) => {
      const x = ev.clientX - rect.left;
      const y = ev.clientY - rect.top;
      const p = typeof ev.pressure === 'number' && ev.pressure > 0 ? ev.pressure : 0.5;
      return { x, y, xr: x / w, p };
    };

    const shouldCapturePointer = (e) => {
      const { sPenAuto: autoPen, drawMode: fingerMode } = propsRef.current;
      if (e.pointerType === 'pen' && autoPen) return true;
      if (fingerMode && (e.pointerType === 'touch' || e.pointerType === 'mouse' || e.pointerType === 'pen')) {
        if (e.pointerType === 'mouse' && e.button !== 0) return false;
        return true;
      }
      return false;
    };

    // Suppress browser context menus, text selection popups, and drag menus across the entire window
    // whenever S-Pen is hovering or handwriting/ink mode is active.
    const onSelectOrContextGuard = (e) => {
      if (
        propsRef.current.inkModeActive ||
        propsRef.current.drawMode ||
        penHovering ||
        activeStrokeRef.current
      ) {
        if (e.cancelable) e.preventDefault();
        e.stopPropagation();
        clearTextSelection();
        if (e.type === 'contextmenu' && (penHovering || propsRef.current.inkModeActive)) {
          barrelPressed = true;
          hoverZeroSince = 0;
          triggerEraserToggle('contextmenu', e, true);
        }
      }
    };

    // Galaxy S-Pen hover detection: lock touch-action BEFORE nib hits glass!
    const onPointerEnterOrHover = (e) => {
      if (e.pointerType === 'pen' && propsRef.current.sPenAuto) {
        if (!penHovering) {
          penHovering = true;
          setPenTouchLock(true);
        }
      } else if (e.pointerType === 'touch' && !propsRef.current.drawMode && !activeStrokeRef.current) {
        penHovering = false;
        barrelPressed = false;
        hoverZeroSince = 0;
        hideHoverEraserRing();
        setPenTouchLock(false);
      }
    };

    const onPointerLeave = (e) => {
      if (e.pointerType === 'pen' && !activeStrokeRef.current) {
        penHovering = false;
        barrelPressed = false;
        hoverZeroSince = 0;
        hideHoverEraserRing();
        setPenTouchLock(false);
      }
    };

    // Touch guard + quick two-finger tap Undo (Procreate/GoodNotes style) while in ink mode
    const onTouchStartGuard = (e) => {
      const { drawMode: fingerMode, inkModeActive: inkOn, sPenAuto: autoPen } = propsRef.current;
      if ((inkOn || fingerMode) && e.touches && e.touches.length === 2) {
        twoFingerStartTs = performance.now();
        twoFingerMoved = false;
      } else if (e.touches && e.touches.length > 2) {
        twoFingerStartTs = 0;
      }
      const firstTouch = e.touches && e.touches[0];
      const isStylus = firstTouch && firstTouch.touchType === 'stylus';
      if (fingerMode || activeStrokeRef.current || (autoPen && (isStylus || penHovering))) {
        if (e.cancelable) e.preventDefault();
      }
    };

    const onTouchMoveGuard = (e) => {
      if (twoFingerStartTs) twoFingerMoved = true;
      const { drawMode: fingerMode, sPenAuto: autoPen } = propsRef.current;
      const firstTouch = e.touches && e.touches[0];
      const isStylus = firstTouch && firstTouch.touchType === 'stylus';
      if (fingerMode || activeStrokeRef.current || (autoPen && (isStylus || penHovering))) {
        if (e.cancelable) e.preventDefault();
      }
    };

    const onTouchEndGuard = (e) => {
      if (twoFingerStartTs && !twoFingerMoved && (!e.touches || e.touches.length === 0)) {
        const dt = performance.now() - twoFingerStartTs;
        twoFingerStartTs = 0;
        if (dt <= 280 && (strokesRef.current || []).length > 0) {
          propsRef.current.onTwoFingerUndo?.();
        }
      } else if (!e.touches || e.touches.length === 0) {
        twoFingerStartTs = 0;
      }
    };

    const onPointerDown = (e) => {
      if (!shouldCapturePointer(e)) {
        if (e.pointerType === 'touch' && !propsRef.current.drawMode) {
          penHovering = false;
          barrelPressed = false;
          hoverZeroSince = 0;
          hideHoverEraserRing();
          setPenTouchLock(false);
        }
        return;
      }

      if (e.pointerType === 'pen') {
        penHovering = true;
        penDetectedDuringStroke = true;
        setPenTouchLock(true);
      } else {
        clearTextSelection();
      }

      if (e.cancelable) e.preventDefault();
      e.stopPropagation();

      const { tool: curTool, color: curColor, width: curWidth, theme: curTheme, onCommitStrokes: commit } = propsRef.current;
      const rect = stage.getBoundingClientRect();
      const w = Math.max(1, stage.clientWidth);
      const h = Math.max(1, stage.scrollHeight);
      const pt = getCoordsFromEvent(e, rect, w);

      const liveCanvas = liveCanvasRef.current;
      const barrelEraser = isSPenBarrelButton(e);
      if (barrelEraser && curTool !== 'eraser') {
        barrelPressed = true;
        triggerEraserToggle('down-btn', e, false);
      }

      if (e.pointerType === 'pen') {
        reportDiag('down', e, curTool === 'eraser' || barrelEraser ? '지우개 동작' : curTool);
      }

      if (curTool === 'eraser' || barrelEraser) {
        const currentList = strokesRef.current || [];
        const remaining = currentList.filter((st) => !pointHitsStroke(pt.x, pt.y, st, w, 26));
        if (remaining.length !== currentList.length) {
          strokesRef.current = remaining;
          redrawBase();
          commit(remaining);
        }
        let liveCtx = null;
        if (liveCanvas) {
          liveCanvas.style.visibility = 'visible';
          liveCtx = syncCanvasDimensions(liveCanvas, w, h);
          if (liveCtx) {
            liveCtx.clearRect(0, 0, w, h);
            drawEraserCursor(liveCtx, pt.x, pt.y, 22);
          }
        }
        activeStrokeRef.current = {
          erasing: true,
          barrelEraser,
          pointerId: e.pointerId,
          liveCtx,
          stageW: w,
          stageH: h,
        };
        try {
          stage.setPointerCapture?.(e.pointerId);
        } catch {
          // Ignore capture errors on synthetic events
        }
        return;
      }

      if (!liveCanvas) return;
      liveCanvas.style.visibility = 'visible';
      const liveCtx = syncCanvasDimensions(liveCanvas, w, h);
      if (!liveCtx) return;
      liveCtx.clearRect(0, 0, w, h);

      const stroke = {
        id: `st_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        tool: curTool,
        color: curColor,
        width: curWidth,
        points: [{ xr: pt.xr, y: pt.y, p: pt.p }],
      };

      const resolvedColor = resolveStrokeColor(curColor, curTheme);

      // Draw initial dot immediately for crisp instant feedback
      if (curTool === 'pen') {
        liveCtx.save();
        liveCtx.fillStyle = resolvedColor;
        liveCtx.globalAlpha = 0.94;
        liveCtx.beginPath();
        liveCtx.arc(pt.x, pt.y, getPenWidth(curWidth, pt.p) / 2, 0, Math.PI * 2);
        liveCtx.fill();
        liveCtx.restore();
      } else {
        drawStrokeOnCtx(liveCtx, stroke, w, curTheme);
      }

      activeStrokeRef.current = {
        pointerId: e.pointerId,
        stroke,
        liveCtx,
        stageW: w,
        stageH: h,
        resolvedColor,
        lastPt: { x: pt.x, y: pt.y },
        lastMid: { x: pt.x, y: pt.y },
        smoothP: pt.p,
        bbox: { minX: pt.x, minY: pt.y, maxX: pt.x, maxY: pt.y },
      };

      try {
        stage.setPointerCapture?.(e.pointerId);
      } catch {
        // Ignore capture errors
      }
    };

    const onPointerMove = (e) => {
      const cur = activeStrokeRef.current;
      if (!cur) {
        if (e.pointerType === 'pen') {
          if (propsRef.current.sPenAuto && !penHovering) {
            penHovering = true;
            setPenTouchLock(true);
          }
          const now = performance.now();
          const rect = stage.getBoundingClientRect();
          const hx = e.clientX - rect.left;
          const hy = e.clientY - rect.top;

          // Android Chrome maps S-Pen side button during hover to `pressure === 0 && buttons > 0`!
          // Pressing the button toggles the real Eraser tool (edge-triggered so holding never flickers).
          if (e.pressure === 0 && (e.buttons > 0 || isSPenBarrelButton(e))) {
            hoverZeroSince = 0;
            if (!barrelPressed) {
              barrelPressed = true;
              triggerEraserToggle('hover-btn', e, true);
            } else if (propsRef.current.tool === 'eraser') {
              showHoverEraserRing(hx, hy);
            }
          } else if (e.pressure === 0 && e.buttons === 0) {
            reportDiag('hover', e);
            if (!hoverZeroSince) hoverZeroSince = now;
            if (now - hoverZeroSince >= 180) {
              barrelPressed = false;
            }
            if (propsRef.current.tool === 'eraser') {
              showHoverEraserRing(hx, hy);
            } else {
              hideHoverEraserRing();
            }
          }
        }
        return;
      }
      if (cur.pointerId !== e.pointerId) return;
      if (e.cancelable) e.preventDefault();

      const rect = stage.getBoundingClientRect();
      const w = Math.max(1, stage.clientWidth);
      const coalesced =
        typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : null;
      const samples = coalesced && coalesced.length > 0 ? coalesced : [e];

      // Allow pressing S-Pen side button mid-stroke to switch immediately to eraser
      if (!cur.erasing && isSPenBarrelButton(e)) {
        cur.erasing = true;
        cur.barrelEraser = true;
        cur.stroke = null;
        if (cur.liveCtx) {
          cur.liveCtx.clearRect(0, 0, cur.stageW, cur.stageH);
        }
      }

      if (cur.erasing) {
        let list = strokesRef.current || [];
        let changed = false;
        let lastPt = null;
        for (let i = 0; i < samples.length; i += 1) {
          const pt = getCoordsFromEvent(samples[i], rect, w);
          lastPt = pt;
          const next = list.filter((st) => !pointHitsStroke(pt.x, pt.y, st, w, 26));
          if (next.length !== list.length) {
            list = next;
            changed = true;
          }
        }
        if (cur.liveCtx && lastPt) {
          cur.liveCtx.clearRect(0, 0, cur.stageW, cur.stageH);
          drawEraserCursor(cur.liveCtx, lastPt.x, lastPt.y, 22);
        }
        if (changed) {
          // Update ref & redraw base canvas synchronously so fast drags never resurrect erased strokes!
          strokesRef.current = list;
          redrawBase();
          propsRef.current.onCommitStrokes(list);
        }
        return;
      }

      const { stroke, liveCtx, resolvedColor } = cur;
      const isPen = stroke.tool === 'pen';
      let addedAny = false;

      for (let i = 0; i < samples.length; i += 1) {
        const pt = getCoordsFromEvent(samples[i], rect, w);
        const dx = pt.x - cur.lastPt.x;
        const dy = pt.y - cur.lastPt.y;
        // Skip micro-jitter (< 1.2px) to keep Bezier curves silky smooth & storage compact
        if (dx * dx + dy * dy < 1.44) continue;

        addedAny = true;
        stroke.points.push({ xr: pt.xr, y: pt.y, p: pt.p });

        cur.bbox.minX = Math.min(cur.bbox.minX, pt.x);
        cur.bbox.minY = Math.min(cur.bbox.minY, pt.y);
        cur.bbox.maxX = Math.max(cur.bbox.maxX, pt.x);
        cur.bbox.maxY = Math.max(cur.bbox.maxY, pt.y);

        if (isPen) {
          cur.smoothP = cur.smoothP * 0.65 + pt.p * 0.35;
          const mid = {
            x: (cur.lastPt.x + pt.x) / 2,
            y: (cur.lastPt.y + pt.y) / 2,
          };
          drawIncrementalPenSegment(
            liveCtx,
            cur.lastMid,
            cur.lastPt,
            mid,
            resolvedColor,
            stroke.width,
            cur.smoothP
          );
          cur.lastMid = mid;
        }
        cur.lastPt = { x: pt.x, y: pt.y };
      }

      // For straight underline or translucent highlighter, redraw ONLY the dirty bounding box on liveCanvas
      if (addedAny && !isPen) {
        const pad = (stroke.width || 3) * 6 + 16;
        const cx = Math.max(0, Math.floor(cur.bbox.minX - pad));
        const cy = Math.max(0, Math.floor(cur.bbox.minY - pad));
        const cw = Math.min(cur.stageW - cx, Math.ceil(cur.bbox.maxX - cur.bbox.minX + pad * 2));
        const ch = Math.min(cur.stageH - cy, Math.ceil(cur.bbox.maxY - cur.bbox.minY + pad * 2));
        liveCtx.clearRect(cx, cy, Math.max(1, cw), Math.max(1, ch));
        drawStrokeOnCtx(liveCtx, stroke, w, propsRef.current.theme);
      }
    };

    const finishPointer = (e) => {
      const cur = activeStrokeRef.current;
      if (!cur || cur.pointerId !== e.pointerId) return;
      activeStrokeRef.current = null;
      barrelPressed = false;
      hoverZeroSince = 0;
      try {
        stage.releasePointerCapture?.(e.pointerId);
      } catch {
        // Ignore if capture already released
      }

      if (!cur.erasing && cur.stroke?.points?.length > 0) {
        // Finish final tail segment for pen stroke
        if (cur.stroke.tool === 'pen' && cur.stroke.points.length >= 2) {
          drawIncrementalPenSegment(
            cur.liveCtx,
            cur.lastMid,
            cur.lastPt,
            cur.lastPt,
            cur.resolvedColor,
            cur.stroke.width,
            cur.smoothP
          );
        }

        // Paint finished stroke immediately onto baseCanvas so there is zero flash before React commits
        const baseCanvas = baseCanvasRef.current;
        if (baseCanvas) {
          baseCanvas.style.visibility = 'visible';
          const baseCtx = syncCanvasDimensions(baseCanvas, cur.stageW, cur.stageH);
          if (baseCtx) {
            drawStrokeOnCtx(baseCtx, cur.stroke, cur.stageW, propsRef.current.theme);
          }
        }

        // Clear and hide liveCanvas immediately after stroke finishes
        const liveCanvas = liveCanvasRef.current;
        if (liveCanvas) {
          cur.liveCtx.clearRect(0, 0, cur.stageW, cur.stageH);
          liveCanvas.style.visibility = 'hidden';
        }

        propsRef.current.onCommitStrokes([...(strokesRef.current || []), cur.stroke]);
      } else {
        const liveCanvas = liveCanvasRef.current;
        if (liveCanvas) {
          cur.liveCtx?.clearRect(0, 0, cur.stageW, cur.stageH);
          liveCanvas.style.visibility = 'hidden';
        }
      }

      // Open InkToolbar AFTER the stroke finishes so layout never shifts mid-stroke!
      if (penDetectedDuringStroke) {
        penDetectedDuringStroke = false;
        propsRef.current.onSPenDetected?.();
      }
    };

    stage.addEventListener('pointerenter', onPointerEnterOrHover);
    stage.addEventListener('pointerleave', onPointerLeave);
    stage.addEventListener('pointerdown', onPointerDown, { passive: false });
    stage.addEventListener('pointermove', onPointerMove, { passive: false });
    stage.addEventListener('pointerup', finishPointer);
    stage.addEventListener('pointercancel', finishPointer);
    stage.addEventListener('touchstart', onTouchStartGuard, { passive: false });
    stage.addEventListener('touchmove', onTouchMoveGuard, { passive: false });
    stage.addEventListener('touchend', onTouchEndGuard, { passive: true });
    stage.addEventListener('touchcancel', onTouchEndGuard, { passive: true });
    window.addEventListener('selectstart', onSelectOrContextGuard, true);
    window.addEventListener('contextmenu', onSelectOrContextGuard, true);
    window.addEventListener('dragstart', onSelectOrContextGuard, true);
    window.addEventListener('auxclick', onSelectOrContextGuard, true);

    return () => {
      stage.style.touchAction = '';
      stage.classList.remove('spen-mode-no-select');
      document.body.classList.remove('spen-mode-no-select');
      stage.removeEventListener('pointerenter', onPointerEnterOrHover);
      stage.removeEventListener('pointerleave', onPointerLeave);
      stage.removeEventListener('pointerdown', onPointerDown);
      stage.removeEventListener('pointermove', onPointerMove);
      stage.removeEventListener('pointerup', finishPointer);
      stage.removeEventListener('pointercancel', finishPointer);
      stage.removeEventListener('touchstart', onTouchStartGuard);
      stage.removeEventListener('touchmove', onTouchMoveGuard);
      stage.removeEventListener('touchend', onTouchEndGuard);
      stage.removeEventListener('touchcancel', onTouchEndGuard);
      window.removeEventListener('selectstart', onSelectOrContextGuard, true);
      window.removeEventListener('contextmenu', onSelectOrContextGuard, true);
      window.removeEventListener('dragstart', onSelectOrContextGuard, true);
      window.removeEventListener('auxclick', onSelectOrContextGuard, true);
    };
  }, [stageRef, syncCanvasDimensions, redrawBase]);

  const canvasStyle = {
    width: size.w ? `${size.w}px` : '100%',
    height: size.h ? `${size.h}px` : '100%',
    pointerEvents: 'none',
    visibility: 'hidden',
  };

  return (
    <>
      <canvas
        ref={baseCanvasRef}
        className="chapter-ink-canvas"
        style={canvasStyle}
        aria-hidden="true"
      />
      <canvas
        ref={liveCanvasRef}
        className="chapter-ink-canvas chapter-ink-canvas-live"
        style={canvasStyle}
        aria-hidden="true"
      />
    </>
  );
}
