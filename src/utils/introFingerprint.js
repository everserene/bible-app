/* Pure-JS On-Device Intro & Melody Fingerprinter (0 MB external AI model, ~1 KB per song in IndexedDB):
   1) Radix-2 FFT -> 12-semitone Pitch-Class Chroma extraction (110Hz..2200Hz, ~8 fps)
   2) Key-invariant (12 semitone shifts) + tempo-tolerant sliding-window cosine matcher
   3) Built-in public-domain hymn intro/melody matching (computed directly from publicHymns.js notes/chords)
   4) Personal sheet vault 6-second intro fingerprint registration & instant (<20ms) offline matching */

import { PUBLIC_HYMNS } from '../data/publicHymns.js';

const FFT_SIZE = 2048;
const HOP_SIZE = 512; // 32ms @ 16kHz -> 31.25 fps
const TARGET_FPS = 8; // compact 8 frames/sec -> ~96 bytes/sec (~768 bytes for 8s)

const NOTE_SEMITONE = {
  C: 0,
  'C#': 1,
  Db: 1,
  D: 2,
  'D#': 3,
  Eb: 3,
  E: 4,
  F: 5,
  'F#': 6,
  Gb: 6,
  G: 7,
  'G#': 8,
  Ab: 8,
  A: 9,
  'A#': 10,
  Bb: 10,
  B: 11,
};

// Precomputed Hann window & bit-reversal table for fast 2048-pt FFT
const HANN = new Float32Array(FFT_SIZE);
for (let i = 0; i < FFT_SIZE; i += 1) {
  HANN[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (FFT_SIZE - 1)));
}

const BIT_REV = new Uint16Array(FFT_SIZE);
{
  const bits = Math.round(Math.log2(FFT_SIZE));
  for (let i = 0; i < FFT_SIZE; i += 1) {
    let x = i;
    let r = 0;
    for (let b = 0; b < bits; b += 1) {
      r = (r << 1) | (x & 1);
      x >>= 1;
    }
    BIT_REV[i] = r;
  }
}

const COS_LUT = new Float32Array(FFT_SIZE / 2);
const SIN_LUT = new Float32Array(FFT_SIZE / 2);
for (let i = 0; i < FFT_SIZE / 2; i += 1) {
  const angle = (-2 * Math.PI * i) / FFT_SIZE;
  COS_LUT[i] = Math.cos(angle);
  SIN_LUT[i] = Math.sin(angle);
}

function fft2048(re, im) {
  for (let i = 0; i < FFT_SIZE; i += 1) {
    const j = BIT_REV[i];
    if (j > i) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }

  for (let size = 2; size <= FFT_SIZE; size <<= 1) {
    const half = size >> 1;
    const step = FFT_SIZE / size;
    for (let i = 0; i < FFT_SIZE; i += size) {
      let lutIdx = 0;
      for (let j = 0; j < half; j += 1) {
        const wr = COS_LUT[lutIdx];
        const wi = SIN_LUT[lutIdx];
        lutIdx += step;
        const k = i + j;
        const l = k + half;
        const tRe = wr * re[l] - wi * im[l];
        const tIm = wr * im[l] + wi * re[l];
        re[l] = re[k] - tRe;
        im[l] = im[k] - tIm;
        re[k] += tRe;
        im[k] += tIm;
      }
    }
  }
}

/**
 * Extract compact 12-semitone Pitch-Class Chroma fingerprint (~8 fps) from 16kHz mono Float32Array.
 * Returns { version: 1, fps: 8, numFrames, durationSec, frames: number[] (0..255 quantized) }.
 */
export function extractChromaSignature(pcm, sampleRate = 16000) {
  if (!pcm || pcm.length < FFT_SIZE) return null;

  const totalRawFrames = Math.floor((pcm.length - FFT_SIZE) / HOP_SIZE) + 1;
  if (totalRawFrames < 4) return null;

  // Precompute bin -> pitch class mapping for musical range 110Hz..2200Hz
  const minBin = Math.max(1, Math.floor((110 * FFT_SIZE) / sampleRate));
  const maxBin = Math.min(FFT_SIZE / 2 - 1, Math.ceil((2200 * FFT_SIZE) / sampleRate));
  const binPc = new Int8Array(maxBin + 1);
  const binWeight = new Float32Array(maxBin + 1);
  const pcWeightSum = new Float32Array(12);
  for (let b = minBin; b <= maxBin; b += 1) {
    const freq = (b * sampleRate) / FFT_SIZE;
    const midi = 69 + 12 * Math.log2(freq / 440);
    const nearest = Math.round(midi);
    const dist = Math.abs(midi - nearest);
    const pc = ((nearest % 12) + 12) % 12;
    binPc[b] = pc;
    // Slight preference for mid-register melody/chords (200Hz..1200Hz) & in-tune centers
    const tuneW = Math.max(0.25, 1 - dist * 1.4);
    const regW = freq >= 200 && freq <= 1200 ? 1.15 : 0.8;
    const w = tuneW * regW;
    binWeight[b] = w;
    pcWeightSum[pc] += w;
  }

  const re = new Float32Array(FFT_SIZE);
  const im = new Float32Array(FFT_SIZE);
  const rawChroma = [];
  const rawEnergy = [];

  for (let f = 0; f < totalRawFrames; f += 1) {
    const offset = f * HOP_SIZE;
    for (let i = 0; i < FFT_SIZE; i += 1) {
      re[i] = pcm[offset + i] * HANN[i];
      im[i] = 0;
    }
    fft2048(re, im);

    const vec = new Float32Array(12);
    let energy = 0;
    for (let b = minBin; b <= maxBin; b += 1) {
      const mag = Math.sqrt(re[b] * re[b] + im[b] * im[b]);
      // Log compression prevents one loud overtone from dominating the whole chord/melody
      const val = Math.log1p(mag * 4) * binWeight[b];
      vec[binPc[b]] += val;
      energy += mag;
    }
    // Divide by per-pitch-class bin weight sum so broadband noise yields a flat chroma instead of bin-count bias
    for (let p = 0; p < 12; p += 1) {
      if (pcWeightSum[p] > 0) vec[p] /= pcWeightSum[p];
    }
    rawChroma.push(vec);
    rawEnergy.push(energy);
  }

  // Trim leading/trailing near-silence frames so intro alignment starts right where music begins
  let peakE = 0;
  for (let i = 0; i < rawEnergy.length; i += 1) {
    if (rawEnergy[i] > peakE) peakE = rawEnergy[i];
  }
  if (peakE < 1e-4) return null;

  const activeThresh = peakE * 0.14;
  let startIdx = 0;
  while (startIdx < rawEnergy.length - 4 && rawEnergy[startIdx] < activeThresh) startIdx += 1;
  let endIdx = rawEnergy.length - 1;
  while (endIdx > startIdx + 4 && rawEnergy[endIdx] < activeThresh) endIdx -= 1;

  // Pool raw ~31.25fps frames down to TARGET_FPS (8fps) for compact, jitter-resistant storage
  const rawFps = sampleRate / HOP_SIZE;
  const poolSize = Math.max(1, rawFps / TARGET_FPS);
  const activeCount = endIdx - startIdx + 1;
  const outCount = Math.max(4, Math.round(activeCount / poolSize));
  const flatFrames = new Array(outCount * 12);
  let tonalitySum = 0;

  for (let i = 0; i < outCount; i += 1) {
    const a = startIdx + Math.floor(i * poolSize);
    const b = Math.min(endIdx + 1, Math.max(a + 1, startIdx + Math.floor((i + 1) * poolSize)));
    const pooled = new Float32Array(12);
    for (let r = a; r < b; r += 1) {
      const v = rawChroma[r];
      for (let p = 0; p < 12; p += 1) pooled[p] += v[p];
    }

    // Measure harmonic tonality (peak-to-mean contrast) before floor subtraction to reject broadband noise
    let minVal = Infinity;
    let maxVal = 0;
    let sumVal = 0;
    for (let p = 0; p < 12; p += 1) {
      const val = pooled[p];
      if (val < minVal) minVal = val;
      if (val > maxVal) maxVal = val;
      sumVal += val;
    }
    const meanVal = sumVal / 12;
    const frameTonality = meanVal > 1e-6 ? Math.min(1, (maxVal - meanVal) / (meanVal * 2.2)) : 0;
    tonalitySum += frameTonality;

    // Subtract frame floor to sharpen pitch-class contrast (makes melody/harmony stand out!)
    let normSq = 0;
    for (let p = 0; p < 12; p += 1) {
      pooled[p] = Math.max(0, pooled[p] - minVal * 0.9);
      normSq += pooled[p] * pooled[p];
    }
    const norm = Math.sqrt(normSq) || 1;
    const base = i * 12;
    for (let p = 0; p < 12; p += 1) {
      flatFrames[base + p] = Math.max(0, Math.min(255, Math.round((pooled[p] / norm) * 255)));
    }
  }

  return {
    version: 1,
    fps: TARGET_FPS,
    numFrames: outCount,
    durationSec: Number((outCount / TARGET_FPS).toFixed(2)),
    tonality: Number((tonalitySum / outCount).toFixed(3)),
    frames: flatFrames,
    createdAt: Date.now(),
  };
}

function parsePitchToPc(pitch) {
  const m = String(pitch || '').match(/^([A-G][#b]?)\d+$/);
  if (!m) return -1;
  return NOTE_SEMITONE[m[1]] ?? -1;
}

function parseChordPcs(chord) {
  const m = String(chord || '').match(/^([A-G][#b]?)(m|dim|aug)?(7)?/);
  if (!m) return [];
  const root = NOTE_SEMITONE[m[1]];
  if (root == null) return [];
  const qual = m[2] || '';
  const third = qual === 'm' || qual === 'dim' ? 3 : 4;
  const fifth = qual === 'dim' ? 6 : qual === 'aug' ? 8 : 7;
  const pcs = [root, (root + third) % 12, (root + fifth) % 12];
  if (m[3] === '7') pcs.push((root + 10) % 12);
  return pcs;
}

/**
 * Convert a built-in hymn's sheet notation (notes + chord symbols + BPM) into a synthetic 8fps chroma sequence.
 */
function buildHymnChromaSignature(hymn) {
  const bpm = hymn.bpm || 90;
  const secPerBeat = 60 / bpm;
  const frames = [];

  for (const measure of hymn.measures || []) {
    const chordPcs = parseChordPcs(measure.chord);
    for (const note of measure.notes || []) {
      const durBeats = Number(note.dur) || 1;
      const numFrames = Math.max(1, Math.round(durBeats * secPerBeat * TARGET_FPS));
      const melodyPc = parsePitchToPc(note.pitch);

      const vec = new Float32Array(12);
      if (melodyPc >= 0) {
        vec[melodyPc] += 1.0;
        // Add subtle 3rd harmonic (+7 semitones) weight to match real acoustic piano/voice timbre
        vec[(melodyPc + 7) % 12] += 0.22;
      }
      for (const cpc of chordPcs) {
        vec[cpc] += 0.42;
      }
      let normSq = 0;
      for (let p = 0; p < 12; p += 1) normSq += vec[p] * vec[p];
      const norm = Math.sqrt(normSq) || 1;
      const q = new Array(12);
      for (let p = 0; p < 12; p += 1) q[p] = Math.round((vec[p] / norm) * 255);

      for (let f = 0; f < numFrames; f += 1) {
        for (let p = 0; p < 12; p += 1) frames.push(q[p]);
      }
    }
  }

  return {
    version: 1,
    fps: TARGET_FPS,
    numFrames: Math.floor(frames.length / 12),
    frames,
  };
}

let cachedPublicChroma = null;
function getPublicHymnChromas() {
  if (!cachedPublicChroma) {
    cachedPublicChroma = PUBLIC_HYMNS.map((hymn) => ({
      hymn,
      sig: buildHymnChromaSignature(hymn),
    }));
  }
  return cachedPublicChroma;
}

/**
 * Compute mean-centered Pearson correlation between two chroma signatures across sliding time offsets,
 * all 12 semitone transpositions, and optional tempo scaling factors.
 * Using zero-mean Pearson correlation prevents flat/broadband noise from getting high positive cosine scores.
 */
function compareChromaSignatures(querySig, refSig, { tempoScales = [1.0], allowTranspose = true } = {}) {
  if (!querySig?.frames?.length || !refSig?.frames?.length) return { score: 0, shift: 0 };
  const qFrames = querySig.frames;
  const rFrames = refSig.frames;
  const qLen = Math.floor(qFrames.length / 12);
  const rLen = Math.floor(rFrames.length / 12);
  if (qLen < 6 || rLen < 6) return { score: 0, shift: 0 };

  const shifts = allowTranspose ? [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] : [0];
  let bestScore = 0;
  let bestShift = 0;

  for (const scale of tempoScales) {
    const scaledQLen = Math.max(6, Math.round(qLen * scale));
    const overlapTarget = Math.min(scaledQLen, rLen);
    if (overlapTarget < 8) continue;

    // Slide query across reference (and allow starting up to 25% before/after edges)
    const minLag = -Math.floor(overlapTarget * 0.25);
    const maxLag = Math.max(0, rLen - Math.floor(overlapTarget * 0.75));
    const lagStep = Math.max(1, Math.floor(overlapTarget / 24));

    for (let lag = minLag; lag <= maxLag; lag += lagStep) {
      const rStart = Math.max(0, lag);
      const qStart = Math.max(0, -lag);
      const span = Math.min(rLen - rStart, scaledQLen - qStart);
      if (span < Math.max(8, Math.floor(overlapTarget * 0.6))) continue;

      for (const shift of shifts) {
        let simSum = 0;
        let samplesUsed = 0;
        const step = span > 36 ? 2 : 1;

        for (let t = 0; t < span; t += step) {
          const qi = Math.min(qLen - 1, Math.floor((qStart + t) / scale));
          const ri = rStart + t;
          const qBase = qi * 12;
          const rBase = ri * 12;

          let qSum = 0;
          let rSum = 0;
          for (let p = 0; p < 12; p += 1) {
            qSum += qFrames[qBase + p];
            rSum += rFrames[rBase + p];
          }
          const qMean = qSum / 12;
          const rMean = rSum / 12;

          let dot = 0;
          let qSq = 0;
          let rSq = 0;
          for (let p = 0; p < 12; p += 1) {
            const qv = qFrames[qBase + ((p + shift) % 12)] - qMean;
            const rv = rFrames[rBase + p] - rMean;
            dot += qv * rv;
            qSq += qv * qv;
            rSq += rv * rv;
          }
          if (qSq > 1e-3 && rSq > 1e-3) {
            simSum += dot / Math.sqrt(qSq * rSq);
            samplesUsed += 1;
          }
        }

        if (samplesUsed >= 6) {
          // Slight bonus for exact original key (shift === 0) on studio recordings
          const rawScore = simSum / samplesUsed;
          const bonus = shift === 0 ? 0.015 : 0;
          const total = rawScore + bonus;
          if (total > bestScore) {
            bestScore = total;
            bestShift = shift;
          }
        }
      }
    }
  }

  return { score: Math.max(0, Math.min(1, bestScore)), shift: bestShift };
}

/**
 * Instantly (<20ms, 100% offline) match a recorded intro/melody PCM against:
 * 1) User's personal sheets with registered `introPrint` (priority — works for ANY CCM!)
 * 2) Built-in public-domain classic hymns (12 songs — works for piano intros / humming!)
 */
export function matchIntroLocally(pcm16k, customSheets = [], sampleRate = 16000) {
  const querySig = extractChromaSignature(pcm16k, sampleRate);
  if (!querySig || querySig.numFrames < 8) return null;

  // Reject pure broadband noise / static hiss with no clear musical pitches
  if (typeof querySig.tonality === 'number' && querySig.tonality < 0.22) {
    return null;
  }

  // 1. Check user-registered custom sheet intro fingerprints first
  const sheetsWithIntro = (customSheets || []).filter(
    (s) => s?.introPrint?.frames && s.introPrint.frames.length >= 96
  );
  if (sheetsWithIntro.length > 0) {
    const scored = sheetsWithIntro
      .map((sheet) => {
        const res = compareChromaSignatures(querySig, sheet.introPrint, {
          tempoScales: [0.92, 1.0, 1.09],
          allowTranspose: true,
        });
        return { sheet, ...res };
      })
      .sort((a, b) => b.score - a.score);

    const top = scored[0];
    const second = scored[1];
    const margin = second ? top.score - second.score : 0.15;
    if (top.score >= 0.58 && margin >= 0.06) {
      return {
        type: 'custom',
        item: top.sheet,
        score: Math.round(top.score * 100),
        semitoneShift: top.shift,
        matchMethod: 'intro-fingerprint',
      };
    }
  }

  // 2. Check built-in public-domain classic hymns (12 songs)
  const publicScored = getPublicHymnChromas()
    .map(({ hymn, sig }) => {
      const res = compareChromaSignatures(querySig, sig, {
        tempoScales: [0.82, 0.94, 1.0, 1.12, 1.25],
        allowTranspose: true,
      });
      return { hymn, ...res };
    })
    .sort((a, b) => b.score - a.score);

  const topPub = publicScored[0];
  const secondPub = publicScored[1];
  const pubMargin = secondPub ? topPub.score - secondPub.score : 0.15;

  // Require both strong zero-mean chroma correlation and clear margin over 2nd hymn
  if (topPub && topPub.score >= 0.5 && pubMargin >= 0.06) {
    return {
      type: 'public',
      item: topPub.hymn,
      score: Math.round(topPub.score * 100),
      semitoneShift: topPub.shift,
      matchMethod: 'hymn-chroma',
    };
  }

  return null;
}

export function estimateIntroBytes(introPrint) {
  if (!introPrint?.frames) return 0;
  // Approximate JSON size in IndexedDB
  return Math.round(introPrint.frames.length * 3.5);
}
