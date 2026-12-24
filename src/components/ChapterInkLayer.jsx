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

function drawStrokeOnCtx(ctx, stroke, widthPx, theme) {
  const pts = stroke.points || [];
  if (pts.length === 0) return;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const color = resolveStrokeColor(stroke.color, theme);

  if (stroke.tool === 'highlighter') {
    ctx.globalAlpha = theme === 'dark' ? 0.34 : 0.32;
    ctx.strokeStyle = color;
    ctx.lineWidth = (stroke.width || 3) * 5.2;
  } else {
    ctx.globalAlpha = 0.92;
    ctx.strokeStyle = color;
    ctx.lineWidth = stroke.width || 2.5;
  }

  // Straight underline tool draws a crisp horizontal underline from first point to last X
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
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(pts[0].xr * widthPx, pts[0].y, (ctx.lineWidth || 2.5) / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  // Pressure-sensitive smooth segments for S-Pen & finger handwriting
  for (let i = 1; i < pts.length; i += 1) {
    const p0 = pts[i - 1];
    const p1 = pts[i];
    if (stroke.tool === 'pen') {
      const pressure = typeof p1.p === 'number' && p1.p > 0 ? p1.p : 0.5;
      ctx.lineWidth = Math.max(1.1, (stroke.width || 2.5) * (0.55 + pressure * 1.15));
    }
    ctx.beginPath();
    ctx.moveTo(p0.xr * widthPx, p0.y);
    ctx.lineTo(p1.xr * widthPx, p1.y);
    ctx.stroke();
  }
  ctx.restore();
}

function pointHitsStroke(px, py, stroke, widthPx, radius = 16) {
  const pts = stroke.points || [];
  if (stroke.tool === 'line' && pts.length >= 2) {
    const x1 = pts[0].xr * widthPx;
    const x2 = pts[pts.length - 1].xr * widthPx;
    const y = pts[0].y;
    const minX = Math.min(x1, x2) - radius;
    const maxX = Math.max(x1, x2) + radius;
    return px >= minX && px <= maxX && Math.abs(py - y) <= radius;
  }
  for (let i = 0; i < pts.length; i += 1) {
    const sx = pts[i].xr * widthPx;
    const sy = pts[i].y;
    const dist = Math.hypot(px - sx, py - sy);
    if (dist <= radius) return true;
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
            title="획 지우개"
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
            title="실행 취소"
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

        {/* Finger draw toggle & S-Pen auto indicator */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginLeft: 'auto' }}>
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
        </div>
      </div>
    </div>
  );
}

/**
 * Transparent vector-stroke canvas layered over the chapter verses.
 * Supports:
 * - Galaxy S-Pen auto-draw (pointerType === 'pen') even while finger touch scrolls normally!
 * - Finger/mouse freehand drawing when `drawMode` is enabled.
 */
export default function ChapterInkLayer({
  stageRef,
  strokes,
  theme,
  drawMode,
  sPenAuto,
  tool,
  color,
  width,
  onCommitStrokes,
  onSPenDetected,
}) {
  const canvasRef = useRef(null);
  const activeStrokeRef = useRef(null);
  const strokesRef = useRef(strokes);
  const [size, setSize] = useState({ w: 0, h: 0 });

  useEffect(() => {
    strokesRef.current = strokes;
  }, [strokes]);

  const redraw = useCallback(
    (liveStroke = null) => {
      const canvas = canvasRef.current;
      const stage = stageRef.current;
      if (!canvas || !stage) return;
      const w = stage.clientWidth;
      const h = stage.scrollHeight;
      if (w <= 0 || h <= 0) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);
      }

      const ctx = canvas.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      (strokesRef.current || []).forEach((st) => drawStrokeOnCtx(ctx, st, w, theme));
      if (liveStroke) drawStrokeOnCtx(ctx, liveStroke, w, theme);
    },
    [stageRef, theme]
  );

  // Sync canvas dimensions whenever chapter content resizes (e.g. font size or verse count changes)
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return undefined;

    const updateSize = () => {
      setSize({ w: stage.clientWidth, h: stage.scrollHeight });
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

  useEffect(() => {
    redraw();
  }, [strokes, theme, size, redraw]);

  // Listen at stage level so S-Pen (`pointerType === 'pen'`) works seamlessly while finger still scrolls!
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return undefined;

    const getCoords = (e) => {
      const rect = stage.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const w = Math.max(1, stage.clientWidth);
      return { x, y, xr: x / w, p: typeof e.pressure === 'number' ? e.pressure : 0.5 };
    };

    const shouldCapturePointer = (e) => {
      if (e.pointerType === 'pen' && sPenAuto) return true;
      if (drawMode && (e.pointerType === 'touch' || e.pointerType === 'mouse' || e.pointerType === 'pen')) {
        if (e.pointerType === 'mouse' && e.button !== 0) return false;
        return true;
      }
      return false;
    };

    const onPointerDown = (e) => {
      if (!shouldCapturePointer(e)) return;
      if (e.pointerType === 'pen') {
        onSPenDetected?.();
      }
      e.preventDefault();
      e.stopPropagation();

      const pt = getCoords(e);
      if (tool === 'eraser') {
        const w = stage.clientWidth;
        const remaining = (strokesRef.current || []).filter(
          (st) => !pointHitsStroke(pt.x, pt.y, st, w, 18)
        );
        if (remaining.length !== (strokesRef.current || []).length) {
          onCommitStrokes(remaining);
        }
        activeStrokeRef.current = { erasing: true, pointerId: e.pointerId };
        stage.setPointerCapture?.(e.pointerId);
        return;
      }

      activeStrokeRef.current = {
        pointerId: e.pointerId,
        stroke: {
          id: `st_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          tool,
          color,
          width,
          points: [{ xr: pt.xr, y: pt.y, p: pt.p }],
        },
      };
      stage.setPointerCapture?.(e.pointerId);
      redraw(activeStrokeRef.current.stroke);
    };

    const onPointerMove = (e) => {
      const cur = activeStrokeRef.current;
      if (!cur || cur.pointerId !== e.pointerId) return;
      e.preventDefault();
      const pt = getCoords(e);

      if (cur.erasing) {
        const w = stage.clientWidth;
        const remaining = (strokesRef.current || []).filter(
          (st) => !pointHitsStroke(pt.x, pt.y, st, w, 18)
        );
        if (remaining.length !== (strokesRef.current || []).length) {
          onCommitStrokes(remaining);
        }
        return;
      }

      cur.stroke.points.push({ xr: pt.xr, y: pt.y, p: pt.p });
      redraw(cur.stroke);
    };

    const finishPointer = (e) => {
      const cur = activeStrokeRef.current;
      if (!cur || cur.pointerId !== e.pointerId) return;
      activeStrokeRef.current = null;
      try {
        stage.releasePointerCapture?.(e.pointerId);
      } catch {
        // Ignore if capture already released
      }

      if (!cur.erasing && cur.stroke?.points?.length > 0) {
        onCommitStrokes([...(strokesRef.current || []), cur.stroke]);
      }
    };

    stage.addEventListener('pointerdown', onPointerDown, { passive: false });
    stage.addEventListener('pointermove', onPointerMove, { passive: false });
    stage.addEventListener('pointerup', finishPointer);
    stage.addEventListener('pointercancel', finishPointer);

    return () => {
      stage.removeEventListener('pointerdown', onPointerDown);
      stage.removeEventListener('pointermove', onPointerMove);
      stage.removeEventListener('pointerup', finishPointer);
      stage.removeEventListener('pointercancel', finishPointer);
    };
  }, [stageRef, drawMode, sPenAuto, tool, color, width, onCommitStrokes, onSPenDetected, redraw]);

  return (
    <canvas
      ref={canvasRef}
      className="chapter-ink-canvas"
      style={{
        width: size.w ? `${size.w}px` : '100%',
        height: size.h ? `${size.h}px` : '100%',
        pointerEvents: 'none',
      }}
      aria-hidden="true"
    />
  );
}
