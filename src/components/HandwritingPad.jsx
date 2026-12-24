import React, { useEffect, useRef, useState } from 'react';
import { Eraser, PenTool, Trash2 } from 'lucide-react';

const PAD_COLORS = [
  { id: '#221f1b', label: '먹빛' },
  { id: '#c93c32', label: '빨강' },
  { id: '#2b6cb0', label: '파랑' },
  { id: '#2f7a53', label: '초록' },
];

const PAD_WIDTH = 720;
const PAD_HEIGHT = 260;

function isSPenBarrelButton(e) {
  const ev = e?.nativeEvent || e;
  if (!ev || ev.pointerType !== 'pen') return false;
  return (
    ev.button === 5 ||
    ev.button === 2 ||
    ev.button === 1 ||
    (typeof ev.buttons === 'number' &&
      ((ev.buttons & 32) !== 0 || (ev.buttons & 2) !== 0 || (ev.buttons & 4) !== 0))
  );
}

/**
 * Compact Galaxy S-Pen & finger handwriting canvas for verse meditation notes.
 * Uses getCoalescedEvents(), quadratic Bezier smoothing, S-Pen barrel button -> eraser,
 * and skips self-echo resets on pointerup.
 */
export default function HandwritingPad({ initialDataUrl = '', onChangeDataUrl }) {
  const canvasRef = useRef(null);
  const drawingRef = useRef(false);
  const activePointerIdRef = useRef(null);
  const activeErasingRef = useRef(false);
  const hoverBarrelUntilRef = useRef(0);
  const hoverZeroSinceRef = useRef(0);
  const contextArmedUntilRef = useRef(0);
  const lastPtRef = useRef(null);
  const lastMidRef = useRef(null);
  const smoothPRef = useRef(0.5);
  const initializedRef = useRef(false);
  const lastEmittedUrlRef = useRef(null);

  const [inkColor, setInkColor] = useState('#221f1b');
  const [isEraser, setIsEraser] = useState(false);

  // Initialize crisp canvas once and only reload when an EXTERNAL initialDataUrl changes
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    // Skip if this update came from our own pointerup export (prevents blinking/erasing between strokes!)
    if (initializedRef.current && initialDataUrl === lastEmittedUrlRef.current) {
      return;
    }

    if (!initializedRef.current) {
      canvas.width = PAD_WIDTH;
      canvas.height = PAD_HEIGHT;
      initializedRef.current = true;
    }

    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, PAD_WIDTH, PAD_HEIGHT);

    if (initialDataUrl) {
      const img = new Image();
      img.onload = () => {
        ctx.clearRect(0, 0, PAD_WIDTH, PAD_HEIGHT);
        ctx.drawImage(img, 0, 0, PAD_WIDTH, PAD_HEIGHT);
      };
      img.src = initialDataUrl;
    }
    lastEmittedUrlRef.current = initialDataUrl;
  }, [initialDataUrl]);

  // Prevent mobile browsers from hijacking fast finger/S-Pen strokes inside the note pad
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const blockTouchScroll = (e) => {
      if (e.cancelable) e.preventDefault();
    };
    canvas.addEventListener('touchstart', blockTouchScroll, { passive: false });
    canvas.addEventListener('touchmove', blockTouchScroll, { passive: false });
    return () => {
      canvas.removeEventListener('touchstart', blockTouchScroll);
      canvas.removeEventListener('touchmove', blockTouchScroll);
    };
  }, []);

  const getCanvasPoint = (ev, rect) => {
    const scaleX = PAD_WIDTH / Math.max(1, rect.width);
    const scaleY = PAD_HEIGHT / Math.max(1, rect.height);
    return {
      x: (ev.clientX - rect.left) * scaleX,
      y: (ev.clientY - rect.top) * scaleY,
      p: typeof ev.pressure === 'number' && ev.pressure > 0 ? ev.pressure : 0.5,
    };
  };

  const getStrokeWidth = (pointerType, p, erasingNow) => {
    if (erasingNow) return 26;
    if (pointerType === 'pen') return Math.max(1.8, 2.4 + p * 4.2);
    return 3.4;
  };

  const handlePointerDown = (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (e.cancelable) e.preventDefault();
    e.stopPropagation();

    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      canvas.setPointerCapture?.(e.pointerId);
    } catch {
      // Ignore capture errors
    }

    const now = performance.now();
    const erasingNow =
      isEraser ||
      isSPenBarrelButton(e) ||
      (e.pointerType === 'pen' &&
        (now <= hoverBarrelUntilRef.current || now <= contextArmedUntilRef.current));
    activeErasingRef.current = erasingNow;

    const rect = canvas.getBoundingClientRect();
    const pt = getCanvasPoint(e, rect);
    drawingRef.current = true;
    activePointerIdRef.current = e.pointerId;
    lastPtRef.current = pt;
    lastMidRef.current = pt;
    smoothPRef.current = pt.p;

    // Immediate dot on tap/pen-down so punctuation & short strokes never vanish
    const ctx = canvas.getContext('2d');
    ctx.save();
    if (erasingNow) {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = '#000';
    } else {
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = inkColor;
    }
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, getStrokeWidth(e.pointerType, pt.p, erasingNow) / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  const handlePointerMove = (e) => {
    if (!drawingRef.current) {
      // Flicker-proof Android Chrome S-Pen hover side button detection
      if (e.pointerType === 'pen') {
        const now = performance.now();
        if (e.pressure === 0 && (e.buttons > 0 || isSPenBarrelButton(e))) {
          hoverBarrelUntilRef.current = now + 1100;
          hoverZeroSinceRef.current = 0;
        } else if (e.pressure === 0 && e.buttons === 0) {
          if (!hoverZeroSinceRef.current) hoverZeroSinceRef.current = now;
          if (
            now - hoverZeroSinceRef.current >= 450 &&
            now > contextArmedUntilRef.current
          ) {
            hoverBarrelUntilRef.current = 0;
          }
        }
      }
      return;
    }
    if (activePointerIdRef.current !== e.pointerId) return;
    if (e.cancelable) e.preventDefault();

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const rect = canvas.getBoundingClientRect();

    const erasingNow = activeErasingRef.current || isSPenBarrelButton(e);
    activeErasingRef.current = erasingNow;

    const nativeEv = e.nativeEvent || e;
    const coalesced =
      typeof nativeEv.getCoalescedEvents === 'function' ? nativeEv.getCoalescedEvents() : null;
    const samples = coalesced && coalesced.length > 0 ? coalesced : [e];

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (erasingNow) {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.strokeStyle = '#000';
    } else {
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = inkColor;
    }

    for (let i = 0; i < samples.length; i += 1) {
      const pt = getCanvasPoint(samples[i], rect);
      const prev = lastPtRef.current || pt;
      const dx = pt.x - prev.x;
      const dy = pt.y - prev.y;
      if (dx * dx + dy * dy < 1.2) continue;

      smoothPRef.current = smoothPRef.current * 0.65 + pt.p * 0.35;
      const mid = { x: (prev.x + pt.x) / 2, y: (prev.y + pt.y) / 2 };
      const prevMid = lastMidRef.current || prev;

      ctx.lineWidth = getStrokeWidth(e.pointerType, smoothPRef.current, erasingNow);
      ctx.beginPath();
      ctx.moveTo(prevMid.x, prevMid.y);
      ctx.quadraticCurveTo(prev.x, prev.y, mid.x, mid.y);
      ctx.stroke();

      lastPtRef.current = pt;
      lastMidRef.current = mid;
    }
    ctx.restore();
  };

  const handlePointerUp = (e) => {
    if (!drawingRef.current || activePointerIdRef.current !== e.pointerId) return;
    drawingRef.current = false;
    activePointerIdRef.current = null;
    const erasingNow = activeErasingRef.current;
    activeErasingRef.current = false;
    hoverBarrelUntilRef.current = 0;

    const canvas = canvasRef.current;
    if (canvas) {
      try {
        canvas.releasePointerCapture?.(e.pointerId);
      } catch {
        // Ignore
      }
      // Draw final smooth tail to last pointer coordinate
      if (lastPtRef.current && lastMidRef.current) {
        const ctx = canvas.getContext('2d');
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.globalCompositeOperation = erasingNow ? 'destination-out' : 'source-over';
        ctx.strokeStyle = erasingNow ? '#000' : inkColor;
        ctx.lineWidth = getStrokeWidth(e.pointerType, smoothPRef.current, erasingNow);
        ctx.beginPath();
        ctx.moveTo(lastMidRef.current.x, lastMidRef.current.y);
        ctx.lineTo(lastPtRef.current.x, lastPtRef.current.y);
        ctx.stroke();
        ctx.restore();
      }
      const nextUrl = canvas.toDataURL('image/png');
      lastEmittedUrlRef.current = nextUrl;
      onChangeDataUrl(nextUrl);
    }

    lastPtRef.current = null;
    lastMidRef.current = null;
  };

  const handleClear = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    lastEmittedUrlRef.current = '';
    onChangeDataUrl('');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {PAD_COLORS.map((c) => (
            <button
              key={c.id}
              type="button"
              className={`swatch-btn ${!isEraser && inkColor === c.id ? 'active' : ''}`}
              style={{ width: 20, height: 20, backgroundColor: c.id }}
              aria-label={`${c.label} 펜`}
              onClick={() => {
                setIsEraser(false);
                setInkColor(c.id);
              }}
            />
          ))}
          <button
            type="button"
            className={`ink-tool-btn ${!isEraser ? 'active' : ''}`}
            style={{ padding: '3px 7px', fontSize: 11.5 }}
            onClick={() => setIsEraser(false)}
          >
            <PenTool size={12} />
            펜
          </button>
          <button
            type="button"
            className={`ink-tool-btn ${isEraser ? 'active' : ''}`}
            style={{ padding: '3px 7px', fontSize: 11.5 }}
            onClick={() => setIsEraser(true)}
          >
            <Eraser size={12} />
            지우개
          </button>
        </div>

        <button type="button" className="btn-ghost-danger" style={{ padding: '4px 8px', fontSize: 12 }} onClick={handleClear}>
          <Trash2 size={13} />
          지우기
        </button>
      </div>

      <canvas
        ref={canvasRef}
        className="handwriting-pad-canvas"
        onContextMenu={(e) => {
          e.preventDefault();
          const until = performance.now() + 2200;
          hoverBarrelUntilRef.current = until;
          contextArmedUntilRef.current = until;
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      />
      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
        갤럭시 S펜(필압 지원 · 가운데 버튼 누르면 지우개) 또는 손가락으로 손글씨 메모를 남겨보세요.
      </div>
    </div>
  );
}
