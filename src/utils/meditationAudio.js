/* Meditation Background Music Engine:
   - Plays verified royalty-free (CC BY 4.0, Kevin MacLeod / incompetech.com) studio piano,
     classical, and serene ambient MP3 recordings via HTML5 Audio with smooth fade-in/fade-out
     and automatic voice ducking.
   - Supports user's own local MP3/M4A/WAV audio files on device.
   - Includes built-in 100% offline procedural ambient tracks (Dawn Rain & Worship Pad) and
     automatically falls back to offline ambience if the network is unavailable. */

const INCOMPETECH_BASE = 'https://incompetech.com/music/royalty-free/mp3-royaltyfree/';
const LAST_BGM_PREF_KEY = 'medpub_bgm_track_v1';

export const MEDITATION_BGM_TRACKS = [
  {
    id: 'amazing-grace-orchestra',
    type: 'mp3',
    name: '놀라운 은혜 · 시네마틱 오케스트라 (오프라인 내장)',
    artist: 'Public Domain 찬송 · VSCO-2-CE CC0 샘플 자체 연주',
    duration: '4:20',
    desc: '저작권 없는 전통 찬송가 Amazing Grace 웅장한 오케스트라 기악 연주',
    icon: '🎻',
    url: './audio/hymns/pd-amazing-grace__orchestra.mp3',
  },
  {
    id: 'nearer-my-god-piano-strings',
    type: 'mp3',
    name: '내 주를 가까이하게 함은 · 피아노 & 스트링 (오프라인 내장)',
    artist: 'Public Domain 찬송 (Lowell Mason, 1856) · 자체 기악 연주',
    duration: '1:58',
    desc: '조용하고 따뜻한 묵상용 피아노·현악 편곡 (100% 오프라인)',
    icon: '🎹',
    url: './audio/hymns/pd-nearer-my-god__piano_strings.mp3',
  },
  {
    id: 'what-a-friend-piano-strings',
    type: 'mp3',
    name: '죄짐 맡은 우리 구주 · 피아노 & 스트링 (오프라인 내장)',
    artist: 'Public Domain 찬송 (Charles Converse, 1868) · 자체 기악 연주',
    duration: '1:54',
    desc: '위로와 평안이 흐르는 피아노·현악 기악 반주 (100% 오프라인)',
    icon: '🕊️',
    url: './audio/hymns/pd-what-a-friend__piano_strings.mp3',
  },
  {
    id: 'holy-holy-holy-piano-strings',
    type: 'mp3',
    name: '거룩 거룩 거룩 · 피아노 & 스트링 (오프라인 내장)',
    artist: 'Public Domain 찬송 (John B. Dykes, 1861) · 자체 기악 연주',
    duration: '1:50',
    desc: '경건하고 깊은 예배 묵상 기악 반주 (100% 오프라인)',
    icon: '✨',
    url: './audio/hymns/pd-holy-holy-holy__piano_strings.mp3',
  },
  {
    id: 'impromptu-1',
    type: 'mp3',
    name: '고요한 피아노 즉흥곡 1',
    artist: 'Kevin MacLeod (CC BY 4.0)',
    duration: '3:33',
    desc: '따뜻하고 잔잔한 묵상 솔로 피아노',
    icon: '🎼',
    url: `${INCOMPETECH_BASE}Meditation%20Impromptu%2001.mp3`,
  },
  {
    id: 'gymnopedie-1',
    type: 'mp3',
    name: '짐노페디 1번 (에릭 사티)',
    artist: 'Erik Satie · Kevin MacLeod',
    duration: '3:07',
    desc: '새벽 기도와 묵상에 어울리는 클래식 피아노',
    icon: '🌙',
    url: `${INCOMPETECH_BASE}Gymnopedie%20No%201.mp3`,
  },
  {
    id: 'at-rest',
    type: 'mp3',
    name: '주님 안의 쉼 (At Rest)',
    artist: 'Kevin MacLeod',
    duration: '3:27',
    desc: '온유하고 깊은 평안이 흐르는 느린 선율',
    icon: '🕊️',
    url: `${INCOMPETECH_BASE}At%20Rest.mp3`,
  },
  {
    id: 'calmant',
    type: 'mp3',
    name: '잔잔한 평온 (Calmant)',
    artist: 'Kevin MacLeod',
    duration: '3:24',
    desc: '여백과 고요함이 어우러진 피아노 앰비언트',
    icon: '✨',
    url: `${INCOMPETECH_BASE}Calmant.mp3`,
  },
  {
    id: 'higher',
    type: 'mp3',
    name: '은혜의 순간 (Higher)',
    artist: 'Kevin MacLeod',
    duration: '2:55',
    desc: '감사와 위로가 번지는 따뜻한 서정 피아노',
    icon: '🌅',
    url: `${INCOMPETECH_BASE}Touching%20Moments%20Two%20-%20Higher.mp3`,
  },
  {
    id: 'canon-d',
    type: 'mp3',
    name: '파헬벨 캐논 변주곡',
    artist: 'Pachelbel · Kevin MacLeod',
    duration: '5:56',
    desc: '온화하고 영원한 울림의 클래식 명곡',
    icon: '🎻',
    url: `${INCOMPETECH_BASE}Canon%20in%20D%20Major.mp3`,
  },
  {
    id: 'impromptu-2',
    type: 'mp3',
    name: '고요한 피아노 즉흥곡 2',
    artist: 'Kevin MacLeod',
    duration: '4:09',
    desc: '마음이 차분히 가라앉는 깊은 묵상 피아노',
    icon: '🎼',
    url: `${INCOMPETECH_BASE}Meditation%20Impromptu%2002.mp3`,
  },
  {
    id: 'morning',
    type: 'mp3',
    name: '이른 새벽의 빛 (Morning)',
    artist: 'Kevin MacLeod',
    duration: '1:32',
    desc: '맑고 가볍게 하루를 여는 새벽 묵상곡',
    icon: '🌿',
    url: `${INCOMPETECH_BASE}Morning.mp3`,
  },
  {
    id: 'rain',
    type: 'synth',
    name: '새벽 빗소리',
    artist: '오프라인 내장',
    duration: '무한',
    desc: '네트워크 없이도 재생되는 부드러운 빗소리',
    icon: '🌧️',
  },
  {
    id: 'pad',
    type: 'synth',
    name: '고요한 예배 패드',
    artist: '오프라인 내장',
    duration: '무한',
    desc: '네트워크 없이도 재생되는 따뜻한 워십 화음',
    icon: '🎶',
  },
  {
    id: 'none',
    type: 'none',
    name: '무음 (끄기)',
    artist: '',
    duration: '',
    desc: '고요한 침묵 속에서 말씀만 묵상',
    icon: '🔇',
  },
];

export const PIXABAY_MEDITATION_LINKS = [
  {
    id: 'px-piano',
    label: '🎹 Pixabay 피아노 묵상',
    url: 'https://pixabay.com/music/search/meditation%20piano/',
  },
  {
    id: 'px-worship',
    label: '🙏 Pixabay 찬양·워십',
    url: 'https://pixabay.com/music/search/christian%20piano/',
  },
  {
    id: 'px-calm',
    label: '🌿 Pixabay 평안·자연',
    url: 'https://pixabay.com/music/search/peaceful%20ambient/',
  },
];

export function loadSavedMeditationBgmId() {
  try {
    const saved = window.localStorage.getItem(LAST_BGM_PREF_KEY);
    if (
      saved &&
      (saved.startsWith('userbgm_') || MEDITATION_BGM_TRACKS.some((t) => t.id === saved))
    ) {
      return saved;
    }
  } catch {
    // Ignore storage errors
  }
  return 'nearer-my-god-piano-strings';
}

export function saveMeditationBgmId(trackId) {
  try {
    if (trackId) {
      window.localStorage.setItem(LAST_BGM_PREF_KEY, trackId);
    }
  } catch {
    // Ignore storage errors
  }
}

const PAD_CHORDS = [
  [130.81, 196.0, 246.94, 329.63],
  [174.61, 220.0, 261.63, 329.63],
  [146.83, 220.0, 261.63, 329.63],
  [196.0, 246.94, 293.66, 392.0],
];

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
    // HTML5 Audio state (real MP3 & custom local files)
    this.audioEl = null;
    this.fadeTimer = null;
    this.customObjectUrl = '';
    this.customName = '';

    // Web Audio fallback / offline nature & worship pad state
    this.ctx = null;
    this.masterGain = null;
    this.reverbInput = null;
    this.timers = [];
    this.nodes = [];

    this.activeTrack = 'none';
    this.baseVolume = 0.32;
    this.ducked = false;
    this.isPlaying = false;
  }

  setCustomAudioFile(file) {
    if (!file) return null;
    if (this.customObjectUrl) {
      try {
        URL.revokeObjectURL(this.customObjectUrl);
      } catch {
        // Ignore
      }
    }
    this.customObjectUrl = URL.createObjectURL(file);
    this.customName = file.name.replace(/\.[^.]+$/, '');
    return { url: this.customObjectUrl, name: this.customName };
  }

  getTargetLinearVolume() {
    const clamped = Math.max(0, Math.min(1, this.baseVolume));
    return clamped * (this.ducked ? 0.2 : 1.0);
  }

  clearHtmlFade() {
    if (this.fadeTimer) {
      clearInterval(this.fadeTimer);
      this.fadeTimer = null;
    }
  }

  stopHtmlAudio(fadeMs = 0) {
    this.clearHtmlFade();
    const el = this.audioEl;
    if (!el) return;
    if (fadeMs <= 0) {
      try {
        el.pause();
        el.removeAttribute('src');
        el.load();
      } catch {
        // Ignore
      }
      this.audioEl = null;
      return;
    }
    const startVol = el.volume || 0;
    const steps = Math.max(4, Math.round(fadeMs / 35));
    let step = 0;
    this.fadeTimer = setInterval(() => {
      step += 1;
      const ratio = Math.max(0, 1 - step / steps);
      try {
        el.volume = Math.max(0, Math.min(1, startVol * ratio));
      } catch {
        // Ignore readonly volume on iOS
      }
      if (step >= steps) {
        this.clearHtmlFade();
        try {
          el.pause();
          el.removeAttribute('src');
          el.load();
        } catch {
          // Ignore
        }
        if (this.audioEl === el) this.audioEl = null;
      }
    }, 35);
  }

  rampHtmlVolume(targetVol, durationMs = 700) {
    const el = this.audioEl;
    if (!el) return;
    this.clearHtmlFade();
    const clampedTarget = Math.max(0, Math.min(1, targetVol));
    const startVol = typeof el.volume === 'number' ? el.volume : 0;
    if (durationMs <= 30 || Math.abs(clampedTarget - startVol) < 0.01) {
      try {
        el.volume = clampedTarget;
      } catch {
        // Ignore
      }
      return;
    }
    const steps = Math.max(4, Math.round(durationMs / 35));
    let step = 0;
    this.fadeTimer = setInterval(() => {
      step += 1;
      const t = Math.min(1, step / steps);
      try {
        el.volume = Math.max(0, Math.min(1, startVol + (clampedTarget - startVol) * t));
      } catch {
        // Ignore
      }
      if (step >= steps) {
        this.clearHtmlFade();
      }
    }, 35);
  }

  ensureSynthContext() {
    if (this.ctx && this.ctx.state !== 'closed') {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    const ctx = new AudioCtx();

    const masterGain = ctx.createGain();
    masterGain.gain.value = 0.0001;

    const masterFilter = ctx.createBiquadFilter();
    masterFilter.type = 'lowpass';
    masterFilter.frequency.value = 2200;
    masterFilter.Q.value = 0.5;

    const reverbInput = ctx.createGain();
    reverbInput.gain.value = 1.0;

    reverbInput.connect(masterFilter);
    masterFilter.connect(masterGain);
    masterGain.connect(ctx.destination);

    this.ctx = ctx;
    this.masterGain = masterGain;
    this.reverbInput = reverbInput;
    return ctx;
  }

  applySynthGain(rampSec = 0.45) {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const target = Math.max(0.0001, this.getTargetLinearVolume() * 0.55);
    try {
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(Math.max(0.0001, this.masterGain.gain.value), now);
      this.masterGain.gain.linearRampToValueAtTime(target, now + rampSec);
    } catch {
      this.masterGain.gain.value = target;
    }
  }

  clearSynthSources() {
    this.timers.forEach((t) => clearInterval(t));
    this.timers = [];
    this.nodes.forEach((node) => {
      try {
        if (typeof node.stop === 'function') node.stop();
      } catch {
        // Ignore
      }
      try {
        node.disconnect();
      } catch {
        // Ignore
      }
    });
    this.nodes = [];
  }

  startPadSynth() {
    const ctx = this.ensureSynthContext();
    if (!ctx || !this.reverbInput) return;

    const padFilter = ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.value = 720;
    padFilter.Q.value = 0.7;

    const padGain = ctx.createGain();
    padGain.gain.value = 0.16;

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
      oscB.frequency.value = freq * 1.003;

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
    this.applySynthGain(1.0);
  }

  startRainSynth() {
    const ctx = this.ensureSynthContext();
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
    this.applySynthGain(1.0);
  }

  setVolume(vol) {
    this.baseVolume = Math.max(0, Math.min(1, Number(vol) || 0));
    if (!this.isPlaying) return;
    if (this.audioEl) {
      this.rampHtmlVolume(this.getTargetLinearVolume(), 160);
    } else {
      this.applySynthGain(0.25);
    }
  }

  setDucked(isDucked) {
    this.ducked = Boolean(isDucked);
    if (!this.isPlaying) return;
    if (this.audioEl) {
      this.rampHtmlVolume(this.getTargetLinearVolume(), 420);
    } else {
      this.applySynthGain(0.45);
    }
  }

  start(trackId = 'impromptu-1', volume = this.baseVolume, callbacks = {}) {
    this.baseVolume = Math.max(0, Math.min(1, Number(volume) || 0));
    this.activeTrack = trackId || 'none';
    this.stopHtmlAudio(0);
    this.clearSynthSources();

    if (this.activeTrack === 'none') {
      this.isPlaying = false;
      return;
    }

    this.isPlaying = true;

    // 1. User's persisted Pixabay / local Blob track from IndexedDB
    if (callbacks.blob) {
      if (this.customObjectUrl) {
        try {
          URL.revokeObjectURL(this.customObjectUrl);
        } catch {
          // Ignore
        }
      }
      this.customObjectUrl = URL.createObjectURL(callbacks.blob);
      this.startHtmlAudioUrl(this.customObjectUrl, callbacks, false);
      return;
    }

    // 1b. Legacy transient custom file
    if (this.activeTrack === 'custom' && this.customObjectUrl) {
      this.startHtmlAudioUrl(this.customObjectUrl, callbacks, false);
      return;
    }

    const track = MEDITATION_BGM_TRACKS.find((t) => t.id === this.activeTrack);
    if (!track) {
      this.startPadSynth();
      return;
    }

    // 2. Built-in offline procedural ambience
    if (track.type === 'synth') {
      if (track.id === 'rain') {
        this.startRainSynth();
      } else {
        this.startPadSynth();
      }
      callbacks.onReady?.();
      return;
    }

    // 3. Royalty-free MP3 streaming (with seamless offline fallback!)
    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    if (isOffline) {
      this.startPadSynth();
      callbacks.onFallback?.('오프라인 상태여서 내장 고요한 예배 패드로 자동 전환했습니다.');
      return;
    }

    this.startHtmlAudioUrl(track.url, callbacks, true);
  }

  startHtmlAudioUrl(url, callbacks = {}, allowOfflineFallback = true) {
    const audio = new Audio();
    audio.loop = true;
    audio.preload = 'auto';
    audio.src = url;
    try {
      audio.volume = 0.01;
    } catch {
      // Ignore
    }

    this.audioEl = audio;
    let settled = false;

    const triggerFallback = (msg) => {
      if (settled || !this.isPlaying || this.audioEl !== audio) return;
      settled = true;
      this.stopHtmlAudio(0);
      if (allowOfflineFallback) {
        this.startPadSynth();
        callbacks.onFallback?.(
          msg || '배경음악 연결이 원활하지 않아 오프라인 예배 패드로 자동 전환했습니다.'
        );
      } else {
        this.isPlaying = false;
        callbacks.onError?.('선택한 음악 파일을 재생할 수 없습니다.');
      }
    };

    audio.addEventListener(
      'playing',
      () => {
        if (this.audioEl !== audio) return;
        settled = true;
        this.rampHtmlVolume(this.getTargetLinearVolume(), 1000);
        callbacks.onReady?.();
      },
      { once: true }
    );

    audio.addEventListener(
      'error',
      () => {
        triggerFallback();
      },
      { once: true }
    );

    callbacks.onLoading?.();
    const playPromise = audio.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch((err) => {
        if (err?.name === 'AbortError') return;
        triggerFallback();
      });
    }
  }

  fadeOutAndStop() {
    this.isPlaying = false;
    if (this.audioEl) {
      this.stopHtmlAudio(480);
    }
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      try {
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.setValueAtTime(Math.max(0.0001, this.masterGain.gain.value), now);
        this.masterGain.gain.linearRampToValueAtTime(0.0001, now + 0.48);
      } catch {
        // Ignore
      }
      setTimeout(() => {
        if (!this.isPlaying) {
          this.clearSynthSources();
        }
      }, 540);
    } else {
      this.clearSynthSources();
    }
  }

  dispose() {
    this.isPlaying = false;
    this.stopHtmlAudio(0);
    this.clearSynthSources();
    if (this.customObjectUrl) {
      try {
        URL.revokeObjectURL(this.customObjectUrl);
      } catch {
        // Ignore
      }
      this.customObjectUrl = '';
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
      this.masterGain = null;
      this.reverbInput = null;
    }
  }
}
