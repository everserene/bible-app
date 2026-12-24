import React, { useEffect, useRef, useState } from 'react';
import { Eraser, PenTool, Trash2 } from 'lucide-react';

const PAD_COLORS = [
  { id: '#221f1b', label: '먹빛' },
  { id: '#c93c32', label: '빨강' },
  { id: '#2b6cb0', label: '파랑' },
  { id: '#2f7a53', label: '초록' },
];

/**
 * Compact Galaxy S-Pen & finger handwriting canvas for verse meditation notes.
 * Exports a transparent PNG data URL saved alongside or instead of typed note text.
 */
export default function HandwritingPad({ initialDataUrl = '', onChangeDataUrl }) {
  const canvasRef = useRef(null);
  const drawingRef = useRef(false);
  const lastPtRef = useRef(null);
  const [inkColor, setInkColor] = useState('#221f1b');
  const [isEraser, setIsEraser] = useState(false);

  // Initialize crisp canvas and restore any existing handwritten note image
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const width = 560;
    const height = 210;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, width, height);

    if (initialDataUrl) {
      const img = new Image();
      img.onload = () => {
        ctx.drawImage(img, 0, 0, width, height);
      };
      img.src = initialDataUrl;
    }
  }, [initialDataUrl]);

  const getCanvasPoint = (e) => {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / Math.max(1, rect.width);
    const scaleY = canvas.height / Math.max(1, rect.height);
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
      p: typeof e.pressure === 'number' && e.pressure > 0 ? e.pressure : 0.5,
    };
  };

  const handlePointerDown = (e) => {
    e.preventDefault();
    const canvas = canvasRef.current;
    canvas?.setPointerCapture?.(e.pointerId);
    drawingRef.current = true;
    lastPtRef.current = getCanvasPoint(e);
  };

  const handlePointerMove = (e) => {
    if (!drawingRef.current) return;
    e.preventDefault();
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    const pt = getCanvasPoint(e);
    const prev = lastPtRef.current || pt;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (isEraser) {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.lineWidth = 18;
    } else {
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = inkColor;
      // S-Pen pressure-sensitive stroke width
      ctx.lineWidth = e.pointerType === 'pen' ? Math.max(1.4, 2.2 + pt.p * 3.2) : 2.8;
    }
    ctx.beginPath();
    ctx.moveTo(prev.x, prev.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    ctx.restore();

    lastPtRef.current = pt;
  };

  const handlePointerUp = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    lastPtRef.current = null;
    const canvas = canvasRef.current;
    if (canvas) {
      onChangeDataUrl(canvas.toDataURL('image/png'));
    }
  };

  const handleClear = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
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
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      />
      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
        갤럭시 S펜(필압 지원) 또는 손가락으로 자유롭게 손글씨 묵상 메모를 남겨보세요.
      </div>
    </div>
  );
}
