/* High-Quality Real-Audio Hymn Performance Player (HTML5 <audio> + MediaSession API).
   - Plays mastered 44.1kHz / 16-bit MP3 or AAC(M4A) hymn performance tracks offline
     (bundled arrangements + user's own IndexedDB studio recordings).
   - Integrates `navigator.mediaSession` with artwork, metadata, position state, and lock-screen /
     headphone controls so Android/Samsung Internet keeps playing cleanly with the screen OFF.
   - Real-time 60fps measure synchronization (`currentMeasure`), measure seek (`seekToMeasure`),
     full-track loop, and A-B measure/time segment loop (`abLoop`). */

export class HymnAudioPlayer {
  constructor(callbacks = {}) {
    this.callbacks = callbacks;
    this.audio = null;
    this.objectUrl = '';
    this.track = null;
    this.hymn = null;

    this.isPlaying = false;
    this.wantPlaying = false;
    this.playToken = 0;
    this.isLoading = false;
    this.loop = false;
    this.playbackRate = 1.0;
    this.volume = 0.9;
    this.durationSec = 0;
    this.currentSec = 0;
    this.currentMeasure = 1;

    // A-B segment repeat (measure-based & time-based)
    this.abLoop = {
      enabled: false,
      startMeasure: 1,
      endMeasure: 4,
      startSec: 0,
      endSec: 0,
    };

    this.rafId = 0;
    this.lastPosStateTs = 0;
    this.lastEmitTs = 0;
    this.lastEmittedMeasure = 1;
  }

  _ensureAudioElement() {
    if (this.audio) return this.audio;
    const el = new Audio();
    el.preload = 'auto';
    el.crossOrigin = 'anonymous';
    el.volume = this.volume;
    el.playbackRate = this.playbackRate;
    if ('preservesPitch' in el) el.preservesPitch = true;

    el.addEventListener('loadedmetadata', () => {
      if (Number.isFinite(el.duration) && el.duration > 0) {
        this.durationSec = el.duration;
      }
      this.isLoading = false;
      this._syncAbTimesFromMeasures();
      this._updateMediaSessionPosition();
      this._emitState();
    });

    el.addEventListener('canplay', () => {
      this.isLoading = false;
      this._emitState();
    });

    el.addEventListener('playing', () => {
      // Guard against delayed browser 'playing' event firing after user already pressed pause/stop
      if (!this.wantPlaying) {
        try {
          el.pause();
        } catch {
          // Ignore
        }
        this.isPlaying = false;
        this.isLoading = false;
        this._stopTick();
        this._emitState();
        return;
      }
      this.isPlaying = true;
      this.isLoading = false;
      this._updateMediaSessionPlaybackState('playing');
      this._startTick();
      this._emitState();
    });

    el.addEventListener('pause', () => {
      this.isPlaying = false;
      this.wantPlaying = false;
      this.isLoading = false;
      this._stopTick();
      this._updateMediaSessionPlaybackState('paused');
      this._emitState();
    });

    el.addEventListener('ended', () => {
      if (this.loop && this.wantPlaying) {
        el.currentTime = this.abLoop.enabled ? this.abLoop.startSec : 0;
        el.play().catch(() => {});
        return;
      }
      this.isPlaying = false;
      this.wantPlaying = false;
      this._stopTick();
      this.currentSec = 0;
      this.currentMeasure = 1;
      el.currentTime = 0;
      this._updateMediaSessionPlaybackState('none');
      this._emitState();
    });

    el.addEventListener('error', () => {
      this.isPlaying = false;
      this.wantPlaying = false;
      this.isLoading = false;
      this._stopTick();
      this.callbacks.onError?.('고음질 음원 파일을 재생하지 못했습니다. 오프라인 캐시 상태를 확인해 주세요.');
      this._emitState();
    });

    this.audio = el;
    return el;
  }

  _revokeObjectUrl() {
    if (this.objectUrl) {
      try {
        URL.revokeObjectURL(this.objectUrl);
      } catch {
        // Ignore
      }
      this.objectUrl = '';
    }
  }

  loadTrack(hymn, track, autoPlay = false) {
    this.playToken += 1;
    this.wantPlaying = false;
    this._stopTick();
    this._revokeObjectUrl();

    this.hymn = hymn || null;
    this.track = track || null;
    this.isPlaying = false;
    this.currentSec = 0;
    this.currentMeasure = 1;
    this.lastEmittedMeasure = 1;
    this.durationSec = Number(track?.duration_sec) || 0;

    const totalMeasures = this.getTotalMeasures();
    this.abLoop = {
      enabled: false,
      startMeasure: 1,
      endMeasure: Math.min(4, totalMeasures),
      startSec: 0,
      endSec: 0,
    };

    if (!track) {
      if (this.audio) {
        this.audio.pause();
        this.audio.removeAttribute('src');
        this.audio.load();
      }
      this.isLoading = false;
      this._emitState();
      return;
    }

    const el = this._ensureAudioElement();
    el.pause();
    el.playbackRate = this.playbackRate;
    el.volume = this.volume;

    let srcUrl = track.url || '';
    if (track.blob instanceof Blob) {
      this.objectUrl = URL.createObjectURL(track.blob);
      srcUrl = this.objectUrl;
    }

    this.isLoading = true;
    el.src = srcUrl;
    el.load();
    this._syncAbTimesFromMeasures();
    this._configureMediaSession();
    this._emitState();

    if (autoPlay) {
      this.play();
    }
  }

  getTotalMeasures() {
    if (Array.isArray(this.track?.measure_timings) && this.track.measure_timings.length > 0) {
      let maxM = 1;
      for (let i = 0; i < this.track.measure_timings.length; i += 1) {
        const m = Number(this.track.measure_timings[i]?.measure) || 1;
        if (m > maxM) maxM = m;
      }
      return maxM;
    }
    return Math.max(1, this.hymn?.score?.measures?.length || 1);
  }

  _resolveMeasureTiming(measureNum) {
    const totalM = this.getTotalMeasures();
    const clampedM = Math.max(1, Math.min(totalM, Math.floor(Number(measureNum) || 1)));
    const timings = this.track?.measure_timings;
    if (Array.isArray(timings) && timings.length > 0) {
      const hit = timings.find((m) => m.measure === clampedM) || timings[clampedM - 1];
      if (hit) return hit;
    }
    // Proportional fallback for user-uploaded custom studio recordings without per-measure map
    const dur = Math.max(1, this.durationSec || 30);
    const step = dur / totalM;
    return {
      measure: clampedM,
      startSec: (clampedM - 1) * step,
      endSec: clampedM * step,
    };
  }

  _computeMeasureAtSec(sec) {
    const timings = this.track?.measure_timings;
    if (Array.isArray(timings) && timings.length > 0) {
      let cur = timings[0].measure;
      for (let i = 0; i < timings.length; i += 1) {
        if (sec + 0.04 >= timings[i].startSec) {
          cur = timings[i].measure;
        } else {
          break;
        }
      }
      return cur;
    }
    const totalM = this.getTotalMeasures();
    const dur = Math.max(0.1, this.durationSec || 30);
    return Math.max(1, Math.min(totalM, Math.floor((sec / dur) * totalM) + 1));
  }

  _syncAbTimesFromMeasures() {
    const startT = this._resolveMeasureTiming(this.abLoop.startMeasure);
    const endT = this._resolveMeasureTiming(this.abLoop.endMeasure);
    this.abLoop.startSec = Math.max(0, startT.startSec);
    this.abLoop.endSec = Math.max(this.abLoop.startSec + 0.5, endT.endSec);
  }

  _configureMediaSession() {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator) || !this.hymn || !this.track) {
      return;
    }
    try {
      const ms = navigator.mediaSession;
      if (typeof window !== 'undefined' && 'MediaMetadata' in window) {
        ms.metadata = new window.MediaMetadata({
          title: `${this.hymn.hymn_number}장 ${this.hymn.title_ko}`,
          artist: `${this.track.label_ko} · ${this.hymn.composer}`,
          album: '말씀 성경 · 고음질 찬송가',
          artwork: [
            { src: './icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: './icon-512.png', sizes: '512x512', type: 'image/png' },
          ],
        });
      }

      const safeSet = (action, handler) => {
        try {
          ms.setActionHandler(action, handler);
        } catch {
          // Action not supported on this browser version
        }
      };

      safeSet('play', () => this.play());
      safeSet('pause', () => this.pause());
      safeSet('stop', () => this.stop());
      safeSet('seekto', (details) => {
        if (typeof details?.seekTime === 'number') {
          this.seekSec(details.seekTime);
        }
      });
      safeSet('seekbackward', (details) => {
        const offset = details?.seekOffset || 5;
        this.seekSec(Math.max(0, this.currentSec - offset));
      });
      safeSet('seekforward', (details) => {
        const offset = details?.seekOffset || 5;
        this.seekSec(Math.min(this.durationSec || 0, this.currentSec + offset));
      });
      safeSet('previoustrack', this.callbacks.onPrevTrack ? () => this.callbacks.onPrevTrack() : null);
      safeSet('nexttrack', this.callbacks.onNextTrack ? () => this.callbacks.onNextTrack() : null);
    } catch {
      // Ignore MediaSession errors on restricted WebViews
    }
  }

  _updateMediaSessionPlaybackState(state) {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.playbackState = state;
      this._updateMediaSessionPosition();
    } catch {
      // Ignore
    }
  }

  _updateMediaSessionPosition() {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      if (
        typeof navigator.mediaSession.setPositionState === 'function' &&
        Number.isFinite(this.durationSec) &&
        this.durationSec > 0
      ) {
        navigator.mediaSession.setPositionState({
          duration: this.durationSec,
          playbackRate: this.playbackRate,
          position: Math.max(0, Math.min(this.durationSec, this.currentSec)),
        });
      }
    } catch {
      // Ignore invalid position state
    }
  }

  _startTick() {
    this._stopTick();
    this.lastEmitTs = 0;
    const tick = (now) => {
      if (!this.audio || !this.isPlaying || !this.wantPlaying) return;
      const t = this.audio.currentTime || 0;
      const dur = Number.isFinite(this.audio.duration) && this.audio.duration > 0
        ? this.audio.duration
        : this.durationSec;
      this.durationSec = dur;

      // Enforce A-B segment loop smoothly at 60fps
      if (this.abLoop.enabled && this.abLoop.endSec > this.abLoop.startSec + 0.25) {
        if (t >= this.abLoop.endSec - 0.04) {
          this.audio.currentTime = this.abLoop.startSec;
          this.currentSec = this.abLoop.startSec;
          this.currentMeasure = this.abLoop.startMeasure;
          this.lastEmittedMeasure = this.currentMeasure;
          this.lastEmitTs = now;
          this._emitState();
          this.rafId = requestAnimationFrame(tick);
          return;
        }
      }

      this.currentSec = t;
      this.currentMeasure = this._computeMeasureAtSec(t);

      if (now - this.lastPosStateTs > 1000) {
        this.lastPosStateTs = now;
        this._updateMediaSessionPosition();
      }

      // Throttle React state emits to ~8Hz (or immediately on measure transition)
      // so mobile scrolling and pause taps never drop under 60fps re-renders
      if (this.currentMeasure !== this.lastEmittedMeasure || now - this.lastEmitTs >= 120) {
        this.lastEmittedMeasure = this.currentMeasure;
        this.lastEmitTs = now;
        this._emitState();
      }
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  _stopTick() {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }

  play() {
    if (!this.track) return;
    const el = this._ensureAudioElement();
    const token = ++this.playToken;
    this.wantPlaying = true;
    this.isPlaying = true;
    if (this.abLoop.enabled) {
      if (el.currentTime < this.abLoop.startSec || el.currentTime >= this.abLoop.endSec - 0.1) {
        el.currentTime = this.abLoop.startSec;
      }
    }
    el.playbackRate = this.playbackRate;
    el.volume = this.volume;
    this._emitState();

    const p = el.play();
    if (p && typeof p.then === 'function') {
      p.then(() => {
        if (token !== this.playToken || !this.wantPlaying) {
          try {
            el.pause();
          } catch {
            // Ignore
          }
        }
      }).catch((err) => {
        if (token !== this.playToken) return;
        this.wantPlaying = false;
        this.isPlaying = false;
        this.isLoading = false;
        this._stopTick();
        if (err?.name !== 'AbortError') {
          this.callbacks.onError?.('오디오 재생이 차단되었거나 음원을 불러오지 못했습니다.');
        }
        this._emitState();
      });
    }
  }

  pause() {
    this.playToken += 1;
    this.wantPlaying = false;
    this.isPlaying = false;
    this.isLoading = false;
    this._stopTick();
    if (this.audio) {
      try {
        this.audio.pause();
      } catch {
        // Ignore
      }
    }
    this._updateMediaSessionPlaybackState('paused');
    this._emitState();
  }

  togglePlay() {
    const active = this.wantPlaying || this.isPlaying || Boolean(this.audio && !this.audio.paused);
    if (active) {
      this.pause();
    } else {
      this.play();
    }
  }

  restart() {
    if (!this.track) return;
    const el = this._ensureAudioElement();
    const targetSec = this.abLoop.enabled ? this.abLoop.startSec : 0;
    el.currentTime = targetSec;
    this.currentSec = targetSec;
    this.currentMeasure = this._computeMeasureAtSec(targetSec);
    this._emitState();
    this.play();
  }

  stop() {
    this.playToken += 1;
    this.wantPlaying = false;
    this._stopTick();
    if (this.audio) {
      try {
        this.audio.pause();
        this.audio.currentTime = 0;
      } catch {
        // Ignore
      }
    }
    this.isPlaying = false;
    this.isLoading = false;
    this.currentSec = 0;
    this.currentMeasure = 1;
    this.lastEmittedMeasure = 1;
    this._updateMediaSessionPlaybackState('none');
    this._emitState();
  }

  seekSec(sec) {
    if (!this.audio || !this.track) return;
    const dur = Math.max(0.1, this.durationSec || this.audio.duration || 0);
    const target = Math.max(0, Math.min(dur, Number(sec) || 0));
    try {
      this.audio.currentTime = target;
    } catch {
      // Ignore if not yet ready
    }
    this.currentSec = target;
    this.currentMeasure = this._computeMeasureAtSec(target);
    this._updateMediaSessionPosition();
    this._emitState();
  }

  seekRatio(ratio) {
    const dur = this.durationSec || this.audio?.duration || 0;
    this.seekSec(Math.max(0, Math.min(1, Number(ratio) || 0)) * dur);
  }

  seekToMeasure(measureNum, autoPlay = false) {
    const timing = this._resolveMeasureTiming(measureNum);
    this.seekSec(timing.startSec);
    if (autoPlay && !this.isPlaying) {
      this.play();
    }
  }

  setLoop(enabled) {
    this.loop = Boolean(enabled);
    this._emitState();
  }

  setAbLoop({ enabled, startMeasure, endMeasure }) {
    const totalM = this.getTotalMeasures();
    const nextStart =
      typeof startMeasure === 'number'
        ? Math.max(1, Math.min(totalM, Math.floor(startMeasure)))
        : this.abLoop.startMeasure;
    const nextEnd =
      typeof endMeasure === 'number'
        ? Math.max(nextStart, Math.min(totalM, Math.floor(endMeasure)))
        : Math.max(nextStart, this.abLoop.endMeasure);
    this.abLoop = {
      ...this.abLoop,
      enabled: typeof enabled === 'boolean' ? enabled : this.abLoop.enabled,
      startMeasure: nextStart,
      endMeasure: nextEnd,
    };
    this._syncAbTimesFromMeasures();
    if (this.abLoop.enabled && this.isPlaying) {
      if (this.currentSec < this.abLoop.startSec || this.currentSec >= this.abLoop.endSec) {
        this.seekSec(this.abLoop.startSec);
      }
    }
    this._emitState();
  }

  setPlaybackRate(rate) {
    const clamped = Math.max(0.75, Math.min(1.25, Number(rate) || 1.0));
    this.playbackRate = clamped;
    if (this.audio) {
      this.audio.playbackRate = clamped;
    }
    this._updateMediaSessionPosition();
    this._emitState();
  }

  setVolume(vol) {
    const clamped = Math.max(0, Math.min(1, Number(vol)));
    this.volume = clamped;
    if (this.audio) {
      this.audio.volume = clamped;
    }
    this._emitState();
  }

  dispose() {
    this._stopTick();
    if (this.audio) {
      this.audio.pause();
      this.audio.removeAttribute('src');
      this.audio.load();
      this.audio = null;
    }
    this._revokeObjectUrl();
    this._updateMediaSessionPlaybackState('none');
  }

  _emitState() {
    this.callbacks.onState?.({
      isPlaying: this.isPlaying,
      isLoading: this.isLoading,
      currentSec: this.currentSec,
      totalSec: this.durationSec,
      progress: this.durationSec > 0 ? Math.min(1, this.currentSec / this.durationSec) : 0,
      currentMeasure: this.currentMeasure,
      totalMeasures: this.getTotalMeasures(),
      loop: this.loop,
      abLoop: { ...this.abLoop },
      playbackRate: this.playbackRate,
      volume: this.volume,
    });
  }
}
