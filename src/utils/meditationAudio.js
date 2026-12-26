/* Procedural Ambient Worship & Nature BGM Engine for Daily Meditation:
   - 100% offline Web Audio API synthesis (0 external MP3 downloads, 0 copyright issues)
   - Smooth fade-in/fade-out, live volume control, and automatic soft ducking during voice confession
   - 4 peaceful soundscapes + silent option */

export const MEDITATION_BGM_TRACKS = [
  {
    id: 'piano',
    name: '피아노 묵상',
    desc: '따뜻하고 잔잔한 펠트 피아노 아르페지오',
    icon: '🎹',
  },
  {
    id: 'pad',
    name: '고요한 예배 패드',
    desc: '깊고 포근하게 흐르는 앰비언트 워십 화음',
    icon: '🎻',
  },
  {
    id: 'rain',
    name: '새벽 빗소리',
    desc: '부드러운 빗소리와 은은한 평안의 울림',
    icon: '🌧️',
  },
  {
    id: 'stream',
    name: '잔잔한 시냇물',
    desc: '맑은 물소리와 여린 하프 멜로디',
    icon: '🌿',
  },
  {
    id: 'none',
    name: '무음 (배경음악 끄기)',
    desc: '고요한 침묵 속에서 말씀만 묵상',
    icon: '🔇',
  },
];

// Soft warm major-7th / add9 chord progressions in Hz (C major / Fmaj7 / Am7 / G6)
const PIANO_CHORDS = [
  [130.81, 196.0, 246.94, 293.66, 329.63, 392.0], // Cmaj9
  [174.61, 220.0, 261.63, 329.63, 392.0, 440.0], // Fmaj9
  [110.0, 164.81, 196.0, 246.94, 261.63, 329.63], // Am9
  [196.0, 246.94, 293.66, 329.63, 392.0, 440.0], // G6/9
];

const PAD_CHORDS = [
  [130.81, 196.0, 246.94, 329.63], // Cmaj7
  [174.61, 220.0, 261.63, 329.63], // Fmaj7
  [146.83, 220.0, 261.63, 329.63], // Dm9
  [196.0, 246.94, 293.66, 392.0], // Gsus/G
];

const PENTATONIC_BELLS = [329.63, 392.0, 440.0, 523.25, 587.33, 659.25, 783.99];

function createPinkNoiseBuffer(ctx, durationSec = 4) {
  const length = Math.floor(ctx.sampleRate * durationSec);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch += 1) {
    const out = buffer.getChannelData(ch);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.969 * b2 + white * 0.153852;
      b3 = 0.8665 * b3 + white * 0.3104856;
      b4 = 0.55 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.016898;
      out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.045;
      b6 = white * 0.115926;
    }
  }
  return buffer;
}

export class MeditationAudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.reverbInput = null;
    this.activeTrack = 'none';
    this.baseVolume = 0.3;
    this.ducked = false;
    this.isPlaying = false;
    this.timers = [];
    this.nodes = [];
  }

  ensureContext() {
    if (this.ctx && this.ctx.state !== 'closed') {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    const ctx = new AudioCtx();

    // Warm master bus with gentle low-pass + stereo ambient delay tail
    const masterGain = ctx.createGain();
    masterGain.gain.value = 0.0001;

    const masterFilter = ctx.createBiquadFilter();
    masterFilter.type = 'lowpass';
    masterFilter.frequency.value = 2400;
    masterFilter.Q.value = 0.5;

    // Subtle stereo feedback delay for warm chapel ambience
    const delayL = ctx.createDelay(1.0);
    const delayR = ctx.createDelay(1.0);
    delayL.delayTime.value = 0.38;
    delayR.delayTime.value = 0.52;

    const fbL = ctx.createGain();
    const fbR = ctx.createGain();
    fbL.gain.value = 0.36;
    fbR.gain.value = 0.36;

    const wetFilter = ctx.createBiquadFilter();
    wetFilter.type = 'lowpass';
    wetFilter.frequency.value = 1400;

    const wetGain = ctx.createGain();
    wetGain.gain.value = 0.32;

    const reverbInput = ctx.createGain();
    reverbInput.gain.value = 1.0;

    // Dry path
    reverbInput.connect(masterFilter);
    // Wet ambient path
    reverbInput.connect(delayL);
    reverbInput.connect(delayR);
    delayL.connect(fbL);
    fbL.connect(wetFilter);
    delayR.connect(fbR);
    fbR.connect(wetFilter);
    wetFilter.connect(delayR);
    wetFilter.connect(wetGain);
    wetGain.connect(masterFilter);

    masterFilter.connect(masterGain);
    masterGain.connect(ctx.destination);

    this.ctx = ctx;
    this.masterGain = masterGain;
    this.reverbInput = reverbInput;
    return ctx;
  }

  getTargetGain() {
    const clamped = Math.max(0, Math.min(1, this.baseVolume));
    return clamped * (this.ducked ? 0.22 : 1.0) * 0.55;
  }

  applyGain(rampSec = 0.45) {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const target = Math.max(0.0001, this.getTargetGain());
    try {
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(Math.max(0.0001, this.masterGain.gain.value), now);
      this.masterGain.gain.linearRampToValueAtTime(target, now + rampSec);
    } catch {
      this.masterGain.gain.value = target;
    }
  }

  setVolume(vol) {
    this.baseVolume = Math.max(0, Math.min(1, Number(vol) || 0));
    if (this.isPlaying) {
      this.applyGain(0.25);
    }
  }

  setDucked(isDucked) {
    this.ducked = Boolean(isDucked);
    if (this.isPlaying) {
      this.applyGain(0.5);
    }
  }

  clearActiveSources() {
    this.timers.forEach((t) => clearInterval(t));
    this.timers = [];
    this.nodes.forEach((node) => {
      try {
        if (typeof node.stop === 'function') node.stop();
      } catch {
        // Ignore already stopped
      }
      try {
        node.disconnect();
      } catch {
        // Ignore
      }
    });
    this.nodes = [];
  }

  playFeltPianoNote(freq, durationSec = 4.2, gainPeak = 0.14) {
    if (!this.ctx || !this.reverbInput || !this.isPlaying) return;
    const now = this.ctx.currentTime;

    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    osc1.type = 'triangle';
    osc2.type = 'sine';
    osc1.frequency.setValueAtTime(freq, now);
    osc2.frequency.setValueAtTime(freq * 2, now);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(1600, freq * 3.8), now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(320, freq * 1.4), now + durationSec);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(gainPeak, now + 0.055);
    env.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    const harmonicGain = this.ctx.createGain();
    harmonicGain.gain.value = 0.18;

    osc1.connect(filter);
    osc2.connect(harmonicGain);
    harmonicGain.connect(filter);
    filter.connect(env);
    env.connect(this.reverbInput);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + durationSec + 0.08);
    osc2.stop(now + durationSec + 0.08);
  }

  startPianoTrack() {
    let chordIdx = 0;
    let stepIdx = 0;
    const pattern = [0, 2, 3, 4, 2, 5, 4, 3];

    const triggerStep = () => {
      if (!this.isPlaying) return;
      const chord = PIANO_CHORDS[chordIdx % PIANO_CHORDS.length];
      if (stepIdx % 8 === 0) {
        // Warm left-hand bass root + fifth
        this.playFeltPianoNote(chord[0], 6.5, 0.15);
        this.playFeltPianoNote(chord[1], 5.6, 0.085);
      }
      const noteFreq = chord[pattern[stepIdx % pattern.length]];
      if (noteFreq) {
        this.playFeltPianoNote(noteFreq, 3.8, 0.095);
      }
      stepIdx += 1;
      if (stepIdx % 8 === 0) {
        chordIdx = (chordIdx + 1) % PIANO_CHORDS.length;
      }
    };

    triggerStep();
    this.timers.push(setInterval(triggerStep, 1150));
  }

  startPadTrack() {
    const ctx = this.ctx;
    if (!ctx || !this.reverbInput) return;

    const padFilter = ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.value = 720;
    padFilter.Q.value = 0.7;

    const padGain = ctx.createGain();
    padGain.gain.value = 0.16;

    // Gentle LFO breathing on the pad filter
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.value = 0.09;
    lfoGain.gain.value = 220;
    lfo.connect(lfoGain);
    lfoGain.connect(padFilter.frequency);
    lfo.start();

    padFilter.connect(padGain);
    padGain.connect(this.reverbInput);
    this.nodes.push(padFilter, padGain, lfo, lfoGain);

    const voices = PAD_CHORDS[0].map((freq, idx) => {
      const oscA = ctx.createOscillator();
      const oscB = ctx.createOscillator();
      oscA.type = idx === 0 ? 'sine' : 'triangle';
      oscB.type = 'sine';
      oscA.frequency.value = freq;
      oscB.frequency.value = freq * 1.003; // Gentle warm chorusing

      const vGain = ctx.createGain();
      vGain.gain.value = idx === 0 ? 0.34 : 0.19;
      oscA.connect(vGain);
      oscB.connect(vGain);
      vGain.connect(padFilter);
      oscA.start();
      oscB.start();
      this.nodes.push(oscA, oscB, vGain);
      return { oscA, oscB };
    });

    let chordIdx = 0;
    const shiftChord = () => {
      if (!this.isPlaying || !this.ctx) return;
      chordIdx = (chordIdx + 1) % PAD_CHORDS.length;
      const chord = PAD_CHORDS[chordIdx];
      const now = this.ctx.currentTime;
      voices.forEach((v, i) => {
        const target = chord[i] || chord[0];
        v.oscA.frequency.linearRampToValueAtTime(target, now + 2.4);
        v.oscB.frequency.linearRampToValueAtTime(target * 1.003, now + 2.4);
      });
    };
    this.timers.push(setInterval(shiftChord, 7500));
  }

  startRainTrack() {
    const ctx = this.ctx;
    if (!ctx || !this.reverbInput) return;

    const noiseBuf = createPinkNoiseBuffer(ctx, 4.5);
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;

    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 1150;
    band.Q.value = 0.45;

    const rainGain = ctx.createGain();
    rainGain.gain.value = 0.42;

    src.connect(band);
    band.connect(rainGain);
    rainGain.connect(this.reverbInput);
    src.start();
    this.nodes.push(src, band, rainGain);

    // Faint warm major drone beneath the gentle rain
    [130.81, 196.0, 329.63].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const g = ctx.createGain();
      g.gain.value = idx === 0 ? 0.045 : 0.025;
      osc.connect(g);
      g.connect(this.reverbInput);
      osc.start();
      this.nodes.push(osc, g);
    });
  }

  startStreamTrack() {
    const ctx = this.ctx;
    if (!ctx || !this.reverbInput) return;

    const noiseBuf = createPinkNoiseBuffer(ctx, 4.0);
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;

    const waterFilter = ctx.createBiquadFilter();
    waterFilter.type = 'bandpass';
    waterFilter.frequency.value = 680;
    waterFilter.Q.value = 1.2;

    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.value = 0.35;
    lfoGain.gain.value = 190;
    lfo.connect(lfoGain);
    lfoGain.connect(waterFilter.frequency);
    lfo.start();

    const waterGain = ctx.createGain();
    waterGain.gain.value = 0.32;

    src.connect(waterFilter);
    waterFilter.connect(waterGain);
    waterGain.connect(this.reverbInput);
    src.start();
    this.nodes.push(src, waterFilter, lfo, lfoGain, waterGain);

    // Sparse gentle pentatonic harp droplets
    let step = 0;
    const chime = () => {
      if (!this.isPlaying) return;
      const freq = PENTATONIC_BELLS[(step * 3 + 1) % PENTATONIC_BELLS.length];
      this.playFeltPianoNote(freq, 4.5, 0.065);
      step += 1;
    };
    chime();
    this.timers.push(setInterval(chime, 2600));
  }

  start(trackId = 'piano', volume = this.baseVolume) {
    this.baseVolume = Math.max(0, Math.min(1, Number(volume) || 0));
    this.activeTrack = trackId || 'none';
    this.clearActiveSources();

    if (this.activeTrack === 'none') {
      this.isPlaying = false;
      this.fadeOutAndStop();
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx) return;

    this.isPlaying = true;
    if (this.activeTrack === 'piano') {
      this.startPianoTrack();
    } else if (this.activeTrack === 'pad') {
      this.startPadTrack();
    } else if (this.activeTrack === 'rain') {
      this.startRainTrack();
    } else if (this.activeTrack === 'stream') {
      this.startStreamTrack();
    }

    this.applyGain(1.1);
  }

  fadeOutAndStop() {
    this.isPlaying = false;
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      try {
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.setValueAtTime(Math.max(0.0001, this.masterGain.gain.value), now);
        this.masterGain.gain.linearRampToValueAtTime(0.0001, now + 0.55);
      } catch {
        // Ignore
      }
      setTimeout(() => {
        if (!this.isPlaying) {
          this.clearActiveSources();
        }
      }, 620);
    } else {
      this.clearActiveSources();
    }
  }

  dispose() {
    this.isPlaying = false;
    this.clearActiveSources();
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
      this.masterGain = null;
      this.reverbInput = null;
    }
  }
}
