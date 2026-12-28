import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Minus, Play, Plus, Square } from 'lucide-react';

const NOTE_SEMITONES = {
  C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5,
  'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11,
};

const SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const DIATONIC_INDEX = { C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6 };

function pitchToMidi(pitchStr) {
  const m = String(pitchStr || '').match(/^([A-G][#b]?)(\d)$/);
  if (!m) return 60;
  const semi = NOTE_SEMITONES[m[1]] ?? 0;
  const oct = parseInt(m[2], 10);
  return (oct + 1) * 12 + semi;
}

function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function midiToStaffInfo(midi, useFlats) {
  const oct = Math.floor(midi / 12) - 1;
  const semi = ((midi % 12) + 12) % 12;
  const name = (useFlats ? FLAT_NAMES : SHARP_NAMES)[semi];
  const letter = name[0];
  const accidental = name.length > 1 ? name[1] : '';
  // Diatonic step relative to E4 (bottom line of treble clef = step 0)
  const step = (oct - 4) * 7 + DIATONIC_INDEX[letter] - DIATONIC_INDEX.E;
  return { step, accidental, label: `${name}${oct}` };
}

function transposeChord(chord, semitones) {
  if (!chord || semitones === 0) return chord;
  const m = chord.match(/^([A-G][#b]?)(.*)$/);
  if (!m) return chord;
  const baseSemi = NOTE_SEMITONES[m[1]];
  if (baseSemi === undefined) return chord;
  const nextSemi = (((baseSemi + semitones) % 12) + 12) % 12;
  const useFlats = [1, 3, 5, 8, 10].includes(nextSemi);
  const nextRoot = (useFlats ? FLAT_NAMES : SHARP_NAMES)[nextSemi];
  return `${nextRoot}${m[2]}`;
}

export default function SheetMusicSvg({ hymn }) {
  const [transpose, setTranspose] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [activeNoteIdx, setActiveNoteIdx] = useState(-1);
  const playbackRef = useRef({
    ctx: null,
    masterGain: null,
    oscs: [],
    timers: [],
    active: false,
  });

  const stopPlayback = () => {
    const pb = playbackRef.current;
    pb.active = false;
    pb.timers.forEach((t) => clearTimeout(t));
    pb.timers = [];

    const ctx = pb.ctx;
    const now = ctx ? ctx.currentTime : 0;

    if (pb.masterGain && ctx) {
      try {
        pb.masterGain.gain.cancelScheduledValues(now);
        pb.masterGain.gain.setValueAtTime(0, now);
        pb.masterGain.disconnect();
      } catch {
        // Ignore
      }
    }
    pb.masterGain = null;

    if (pb.oscs.length > 0) {
      pb.oscs.forEach((osc) => {
        try {
          osc.stop(now);
        } catch {
          // Ignore already stopped
        }
        try {
          osc.disconnect();
        } catch {
          // Ignore
        }
      });
      pb.oscs = [];
    }

    if (ctx) {
      pb.ctx = null;
      try {
        if (ctx.state === 'running') {
          ctx.suspend().catch(() => {});
        }
        ctx.close().catch(() => {});
      } catch {
        // Ignore
      }
    }

    setPlaying(false);
    setActiveNoteIdx(-1);
  };

  useEffect(() => () => stopPlayback(), [hymn.id]);

  const transposedKey = transposeChord(hymn.key, transpose);
  const useFlats = ['F', 'Bb', 'Eb', 'Ab', 'Db'].includes(transposedKey);

  // Split measures into rows of 4 measures for crisp mobile/desktop readability
  const rows = useMemo(() => {
    const out = [];
    const perRow = 4;
    let globalNoteIndex = 0;
    for (let i = 0; i < hymn.measures.length; i += perRow) {
      const slice = hymn.measures.slice(i, i + perRow).map((m) => ({
        ...m,
        chord: transposeChord(m.chord, transpose),
        notes: m.notes.map((n) => {
          const midi = pitchToMidi(n.pitch) + transpose;
          const idx = globalNoteIndex;
          globalNoteIndex += 1;
          return {
            ...n,
            midi,
            globalIdx: idx,
            staff: midiToStaffInfo(midi, useFlats),
          };
        }),
      }));
      out.push(slice);
    }
    return out;
  }, [hymn.measures, transpose, useFlats]);

  const handleTogglePlay = () => {
    // Always inspect live ref (not potentially stale React state) to prevent double-tap zombie AudioContexts
    if (playbackRef.current.active || playbackRef.current.ctx) {
      stopPlayback();
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    // Defensive cleanup before creating a fresh AudioContext
    stopPlayback();

    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(1, ctx.currentTime);
    masterGain.connect(ctx.destination);

    playbackRef.current.ctx = ctx;
    playbackRef.current.masterGain = masterGain;
    playbackRef.current.oscs = [];
    playbackRef.current.active = true;
    setPlaying(true);

    const secPerBeat = 60 / (hymn.bpm || 92);
    let cursorSec = 0.08;
    const timers = [];
    const oscs = [];

    const allNotes = rows.flatMap((r) => r.flatMap((m) => m.notes));
    allNotes.forEach((note) => {
      const durSec = Math.max(0.18, note.dur * secPerBeat);
      const startTime = ctx.currentTime + cursorSec;

      const osc = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const gain = ctx.createGain();
      const freq = midiToFreq(note.midi);

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, startTime);
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(freq * 2, startTime);

      gain.gain.setValueAtTime(0.001, startTime);
      gain.gain.linearRampToValueAtTime(0.22, startTime + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.001, startTime + durSec * 0.94);

      osc.connect(gain);
      osc2.connect(gain);
      gain.connect(masterGain);

      osc.start(startTime);
      osc2.start(startTime);
      osc.stop(startTime + durSec);
      osc2.stop(startTime + durSec);
      oscs.push(osc, osc2);

      timers.push(
        setTimeout(() => {
          if (playbackRef.current.active) {
            setActiveNoteIdx(note.globalIdx);
          }
        }, Math.round(cursorSec * 1000))
      );
      cursorSec += durSec;
    });

    timers.push(
      setTimeout(() => {
        if (playbackRef.current.ctx === ctx) {
          stopPlayback();
        }
      }, Math.round((cursorSec + 0.15) * 1000))
    );
    playbackRef.current.oscs = oscs;
    playbackRef.current.timers = timers;
  };

  const viewW = 760;
  const lineGap = 11;
  const staffTopBase = 48; // top line (F5 = step 8)
  const stepToY = (step) => staffTopBase + (8 - step) * (lineGap / 2);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* Transpose & Melody Preview Bar (sticky while scrolling so Stop is always reachable) */}
      <div
        style={{
          position: 'sticky',
          top: 58,
          zIndex: 15,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          flexWrap: 'wrap',
          padding: '10px 14px',
          borderRadius: 12,
          backgroundColor: playing ? 'var(--bg-surface)' : 'var(--bg-subtle)',
          border: playing ? '1px solid var(--accent)' : '1px solid var(--border)',
          boxShadow: playing ? '0 4px 14px rgba(0,0,0,0.14)' : 'none',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 12.5, color: 'var(--text-secondary)', fontWeight: 600 }}>
            키(Key): <strong style={{ color: 'var(--accent)', fontSize: 14 }}>{transposedKey}</strong>
          </span>
          <button
            type="button"
            className="btn-secondary"
            style={{ padding: '4px 8px' }}
            aria-label="반음 내리기"
            onClick={() => {
              stopPlayback();
              setTranspose((t) => Math.max(-5, t - 1));
            }}
          >
            <Minus size={13} />
          </button>
          <button
            type="button"
            className="btn-secondary"
            style={{ padding: '4px 8px', fontSize: 11.5 }}
            onClick={() => {
              stopPlayback();
              setTranspose(0);
            }}
          >
            원키
          </button>
          <button
            type="button"
            className="btn-secondary"
            style={{ padding: '4px 8px' }}
            aria-label="반음 올리기"
            onClick={() => {
              stopPlayback();
              setTranspose((t) => Math.min(5, t + 1));
            }}
          >
            <Plus size={13} />
          </button>
        </div>

        <button
          id="sheet-play-melody-btn"
          type="button"
          className={playing ? 'btn-secondary' : 'btn-primary'}
          style={{ padding: '7px 13px', fontSize: 12.5 }}
          onClick={handleTogglePlay}
        >
          {playing ? <Square size={13} fill="currentColor" /> : <Play size={14} fill="currentColor" />}
          {playing ? '재생 정지' : '멜로디 미리듣기'}
        </button>
      </div>

      {/* Staff Rows */}
      <div
        style={{
          backgroundColor: 'var(--bg-surface)',
          border: '1px solid var(--border)',
          borderRadius: 14,
          padding: '16px 12px',
          overflowX: 'auto',
        }}
      >
        {rows.map((rowMeasures, rIdx) => {
          const leftPad = rIdx === 0 ? 78 : 48;
          const usableW = viewW - leftPad - 18;
          const measureW = usableW / rowMeasures.length;

          return (
            <svg
              key={rIdx}
              viewBox={`0 0 ${viewW} 136`}
              style={{ width: '100%', minWidth: 520, height: 'auto', display: 'block', marginBottom: 4 }}
              role="img"
              aria-label={`${hymn.titleKo} 악보 ${rIdx + 1}단`}
            >
              {/* 5 Staff Lines */}
              {[0, 1, 2, 3, 4].map((lineIdx) => (
                <line
                  key={lineIdx}
                  x1={12}
                  y1={staffTopBase + lineIdx * lineGap}
                  x2={viewW - 12}
                  y2={staffTopBase + lineIdx * lineGap}
                  stroke="var(--border-strong)"
                  strokeWidth="1.2"
                />
              ))}

              {/* Treble Clef */}
              <text
                x={18}
                y={staffTopBase + lineGap * 3.55}
                fontSize="44"
                fill="var(--text-primary)"
                fontFamily="Georgia, serif"
              >
                𝄞
              </text>

              {/* Time Signature on first row */}
              {rIdx === 0 && (
                <>
                  <text
                    x={52}
                    y={staffTopBase + lineGap * 1.75}
                    fontSize="16"
                    fontWeight="700"
                    fill="var(--text-primary)"
                  >
                    {hymn.timeSig.split('/')[0]}
                  </text>
                  <text
                    x={52}
                    y={staffTopBase + lineGap * 3.7}
                    fontSize="16"
                    fontWeight="700"
                    fill="var(--text-primary)"
                  >
                    {hymn.timeSig.split('/')[1]}
                  </text>
                </>
              )}

              {/* Measures & Notes */}
              {rowMeasures.map((m, mIdx) => {
                const mx = leftPad + mIdx * measureW;
                const noteStepX = measureW / Math.max(1, m.notes.length);

                return (
                  <g key={mIdx}>
                    {/* Barline at end of measure */}
                    <line
                      x1={mx + measureW}
                      y1={staffTopBase}
                      x2={mx + measureW}
                      y2={staffTopBase + lineGap * 4}
                      stroke="var(--text-muted)"
                      strokeWidth={rIdx === rows.length - 1 && mIdx === rowMeasures.length - 1 ? 2.6 : 1.2}
                    />

                    {/* Chord Symbol above measure */}
                    {m.chord && (
                      <text
                        x={mx + 12}
                        y={22}
                        fontSize="14"
                        fontWeight="700"
                        fill="var(--accent)"
                      >
                        {m.chord}
                      </text>
                    )}

                    {/* Notes inside measure */}
                    {m.notes.map((n, nIdx) => {
                      const nx = mx + 18 + nIdx * noteStepX;
                      const ny = stepToY(n.staff.step);
                      const isHollow = n.dur >= 2;
                      const isDotted = n.dur === 1.5 || n.dur === 3;
                      const isWhole = n.dur >= 4;
                      const stemDown = n.staff.step >= 4;
                      const isActive = activeNoteIdx === n.globalIdx;
                      const noteColor = isActive ? 'var(--accent)' : 'var(--text-primary)';

                      return (
                        <g key={nIdx}>
                          {/* Ledger line for C4 / lower notes */}
                          {n.staff.step <= -2 && (
                            <line
                              x1={nx - 10}
                              y1={stepToY(-2)}
                              x2={nx + 10}
                              y2={stepToY(-2)}
                              stroke="var(--text-muted)"
                              strokeWidth="1.2"
                            />
                          )}
                          {/* Accidental */}
                          {n.staff.accidental && (
                            <text
                              x={nx - 14}
                              y={ny + 4}
                              fontSize="13"
                              fontWeight="700"
                              fill={noteColor}
                            >
                              {n.staff.accidental === '#' ? '♯' : '♭'}
                            </text>
                          )}
                          {/* Notehead */}
                          <ellipse
                            cx={nx}
                            cy={ny}
                            rx={6.2}
                            ry={4.6}
                            transform={`rotate(-18 ${nx} ${ny})`}
                            fill={isHollow ? 'var(--bg-surface)' : noteColor}
                            stroke={noteColor}
                            strokeWidth="1.9"
                          />
                          {/* Augmentation Dot */}
                          {isDotted && <circle cx={nx + 10.5} cy={ny - 1.5} r={2} fill={noteColor} />}
                          {/* Stem */}
                          {!isWhole && (
                            <line
                              x1={stemDown ? nx - 5.5 : nx + 5.5}
                              y1={ny}
                              x2={stemDown ? nx - 5.5 : nx + 5.5}
                              y2={stemDown ? ny + 28 : ny - 28}
                              stroke={noteColor}
                              strokeWidth="1.6"
                            />
                          )}
                          {/* Eighth flag */}
                          {n.dur <= 0.5 && (
                            <path
                              d={
                                stemDown
                                  ? `M${nx - 5.5} ${ny + 28} Q${nx + 3} ${ny + 20} ${nx + 2} ${ny + 13}`
                                  : `M${nx + 5.5} ${ny - 28} Q${nx + 14} ${ny - 20} ${nx + 12} ${ny - 13}`
                              }
                              fill="none"
                              stroke={noteColor}
                              strokeWidth="1.8"
                            />
                          )}
                          {/* Lyric */}
                          {n.lyric && (
                            <text
                              x={nx}
                              y={122}
                              textAnchor="middle"
                              fontSize="11.5"
                              fill="var(--text-secondary)"
                            >
                              {n.lyric}
                            </text>
                          )}
                        </g>
                      );
                    })}
                  </g>
                );
              })}
            </svg>
          );
        })}
      </div>
    </div>
  );
}
