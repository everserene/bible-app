/* Offline Polyphonic Web Audio API Hymn Player (Melody + Piano Accompaniment).
   - Driven directly by `extractHymnPlaybackEvents(hymn)` from the exact same SATB note
     timeline used to compile the MusicXML score and Standard MIDI binary (100% note sync!).
   - Independent real-time volume sliders for Melody (Soprano) and Accompaniment (Alto/Tenor/Bass).
   - Supports play, pause, resume, restart, seek, loop, and tempo scaling (0.6x ~ 1.4x).
   - Warm acoustic piano synthesis using harmonic partials + velocity-shaped lowpass envelope
     so playback works 100% offline with zero external soundfont downloads. */

import { extractHymnPlaybackEvents } from './hymnSchema.js';

function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export class HymnMidiPlayer {
  constructor(callbacks = {}) {
    this.callbacks = callbacks;
    this.ctx = null;
    this.melodyGain = null;
    this.accompGain = null;
    this.masterGain = null;

    this.timeline = null;
    this.hymnId = '';
    this.isPlaying = false;
    this.loop = false;
    this.tempoRate = 1.0; // 0.6 .. 1.4
    this.melodyVolume = 0.85;
    this.accompVolume = 0.65;

    // Song-beat clock anchored to AudioContext.currentTime
    this.songBeatOffset = 0;
    this.playAnchorAudioTime = 0;
    this.scheduledIdx = 0;
    this.schedulerTimer = null;
    this.activeVoices = new Set();
  }

  loadHymn(hymn) {
    this.stop(true);
    this.hymnId = hymn?.hymn_id || '';
    this.timeline = hymn ? extractHymnPlaybackEvents(hymn) : null;
    this.songBeatOffset = 0;
    this.scheduledIdx = 0;
    this._emitState();
  }

  _ensureAudioContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) throw new Error('Web Audio API를 지원하지 않는 브라우저입니다.');
      this.ctx = new AudioCtx();

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.82;

      // Gentle master warm tone filter
      const masterFilter = this.ctx.createBiquadFilter();
      masterFilter.type = 'lowpass';
      masterFilter.frequency.value = 4600;
      masterFilter.Q.value = 0.6;

      this.melodyGain = this.ctx.createGain();
      this.melodyGain.gain.value = this.melodyVolume;

      this.accompGain = this.ctx.createGain();
      this.accompGain.gain.value = this.accompVolume;

      this.melodyGain.connect(masterFilter);
      this.accompGain.connect(masterFilter);
      masterFilter.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  _getCurrentBeats() {
    if (!this.timeline) return 0;
    if (!this.isPlaying || !this.ctx) return this.songBeatOffset;
    const elapsedAudioSec = Math.max(0, this.ctx.currentTime - this.playAnchorAudioTime);
    const beatsPerSec = this.tempoRate / this.timeline.secPerQuarter;
    return this.songBeatOffset + elapsedAudioSec * beatsPerSec;
  }

  _silenceActiveVoices() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.activeVoices.forEach((voice) => {
      try {
        voice.gain.gain.cancelScheduledValues(now);
        voice.gain.gain.setValueAtTime(0.0001, now);
        voice.oscs.forEach((o) => {
          try {
            o.stop(now);
          } catch {
            // Ignore already stopped
          }
          try {
            o.disconnect();
          } catch {
            // Ignore
          }
        });
        try {
          voice.gain.disconnect();
        } catch {
          // Ignore
        }
      } catch {
        // Ignore cleanup errors
      }
    });
    this.activeVoices.clear();
  }

  _schedulePianoNote(ev, startAudioTime, durAudioSec) {
    if (!this.ctx) return;
    const freq = midiToFreq(ev.midi);
    const dest = ev.role === 'melody' ? this.melodyGain : this.accompGain;
    const peakGain = (ev.role === 'melody' ? 0.28 : 0.16) * (ev.velocity || 0.75);

    const noteGain = this.ctx.createGain();
    const noteFilter = this.ctx.createBiquadFilter();
    noteFilter.type = 'lowpass';
    const brightFreq = Math.min(5800, freq * (ev.role === 'melody' ? 5.2 : 3.6));
    noteFilter.frequency.setValueAtTime(brightFreq, startAudioTime);
    noteFilter.frequency.exponentialRampToValueAtTime(
      Math.max(420, freq * 1.8),
      startAudioTime + Math.max(0.18, durAudioSec * 0.85)
    );

    // Acoustic piano hammer attack + natural exponential decay + soft release
    const releaseSec = Math.min(0.24, Math.max(0.08, durAudioSec * 0.22));
    const endTime = startAudioTime + Math.max(0.06, durAudioSec);
    noteGain.gain.setValueAtTime(0.0001, startAudioTime);
    noteGain.gain.linearRampToValueAtTime(peakGain, startAudioTime + 0.014);
    noteGain.gain.exponentialRampToValueAtTime(
      Math.max(0.001, peakGain * 0.42),
      startAudioTime + Math.max(0.12, durAudioSec * 0.65)
    );
    noteGain.gain.setValueAtTime(Math.max(0.001, peakGain * 0.35), Math.max(startAudioTime + 0.05, endTime - 0.03));
    noteGain.gain.exponentialRampToValueAtTime(0.0001, endTime + releaseSec);

    // Fundamental (triangle) + subtle 2nd & 3rd harmonics (sine) for warm upright piano timbre
    const osc1 = this.ctx.createOscillator();
    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, startAudioTime);

    const osc2 = this.ctx.createOscillator();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(freq * 2, startAudioTime);
    const g2 = this.ctx.createGain();
    g2.gain.value = ev.role === 'melody' ? 0.26 : 0.16;

    const osc3 = this.ctx.createOscillator();
    osc3.type = 'sine';
    osc3.frequency.setValueAtTime(freq * 3, startAudioTime);
    const g3 = this.ctx.createGain();
    g3.gain.value = ev.role === 'melody' ? 0.07 : 0.04;

    osc1.connect(noteFilter);
    osc2.connect(g2);
    g2.connect(noteFilter);
    osc3.connect(g3);
    g3.connect(noteFilter);
    noteFilter.connect(noteGain);
    noteGain.connect(dest);

    const stopAt = endTime + releaseSec + 0.03;
    osc1.start(startAudioTime);
    osc2.start(startAudioTime);
    osc3.start(startAudioTime);
    osc1.stop(stopAt);
    osc2.stop(stopAt);
    osc3.stop(stopAt);

    const voiceObj = { gain: noteGain, oscs: [osc1, osc2, osc3] };
    this.activeVoices.add(voiceObj);
    osc1.onended = () => {
      this.activeVoices.delete(voiceObj);
      try {
        noteGain.disconnect();
        noteFilter.disconnect();
      } catch {
        // Ignore
      }
    };
  }

  _tickScheduler() {
    if (!this.isPlaying || !this.timeline || !this.ctx) return;

    const nowAudio = this.ctx.currentTime;
    const secPerBeat = this.timeline.secPerQuarter / this.tempoRate;
    const curBeats = this._getCurrentBeats();
    const lookaheadBeats = 0.24 / secPerBeat; // schedule 240ms ahead with sample accuracy
    const events = this.timeline.events;

    while (
      this.scheduledIdx < events.length &&
      events[this.scheduledIdx].startBeats <= curBeats + lookaheadBeats
    ) {
      const ev = events[this.scheduledIdx];
      this.scheduledIdx += 1;
      if (ev.startBeats + ev.durationBeats < curBeats - 0.05) continue;
      const offsetBeats = Math.max(0, ev.startBeats - curBeats);
      const startAt = nowAudio + offsetBeats * secPerBeat;
      const durSec = Math.max(0.06, ev.durationBeats * secPerBeat * 0.96);
      this._schedulePianoNote(ev, startAt, durSec);
    }

    if (curBeats >= this.timeline.totalBeats + 0.15) {
      if (this.loop) {
        this.songBeatOffset = 0;
        this.playAnchorAudioTime = nowAudio + 0.12;
        this.scheduledIdx = 0;
      } else {
        this.isPlaying = false;
        this.songBeatOffset = 0;
        this.scheduledIdx = 0;
        if (this.schedulerTimer) {
          clearInterval(this.schedulerTimer);
          this.schedulerTimer = null;
        }
      }
    }

    this._emitState();
  }

  play() {
    if (!this.timeline || this.timeline.events.length === 0) return;
    this._ensureAudioContext();
    if (this.isPlaying) return;

    if (this.masterGain && this.ctx) {
      this.masterGain.gain.cancelScheduledValues(this.ctx.currentTime);
      this.masterGain.gain.setValueAtTime(0.82, this.ctx.currentTime);
    }

    if (this.songBeatOffset >= this.timeline.totalBeats - 0.1) {
      this.songBeatOffset = 0;
    }

    this.isPlaying = true;
    this.playAnchorAudioTime = this.ctx.currentTime + 0.03;
    this.scheduledIdx = this.timeline.events.findIndex(
      (ev) => ev.startBeats >= this.songBeatOffset - 0.01
    );
    if (this.scheduledIdx < 0) this.scheduledIdx = this.timeline.events.length;

    this._tickScheduler();
    if (this.schedulerTimer) clearInterval(this.schedulerTimer);
    this.schedulerTimer = setInterval(() => this._tickScheduler(), 110);
    this._emitState();
  }

  pause() {
    if (this.isPlaying) {
      this.songBeatOffset = Math.min(
        this.timeline?.totalBeats || 0,
        this._getCurrentBeats()
      );
    }
    this.isPlaying = false;
    if (this.schedulerTimer) {
      clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    if (this.masterGain && this.ctx) {
      try {
        this.masterGain.gain.cancelScheduledValues(this.ctx.currentTime);
        this.masterGain.gain.setValueAtTime(0, this.ctx.currentTime);
      } catch {
        // Ignore
      }
    }
    this._silenceActiveVoices();
    if (this.ctx && this.ctx.state === 'running') {
      this.ctx.suspend().catch(() => {});
    }
    this._emitState();
  }

  togglePlay() {
    if (this.isPlaying) {
      this.pause();
    } else {
      this.play();
    }
  }

  restart() {
    this.pause();
    this.songBeatOffset = 0;
    this.scheduledIdx = 0;
    this._emitState();
    this.play();
  }

  seekRatio(ratio) {
    if (!this.timeline) return;
    const clamped = Math.max(0, Math.min(1, Number(ratio) || 0));
    const wasPlaying = this.isPlaying;
    if (wasPlaying) {
      this.pause();
    }
    this.songBeatOffset = clamped * this.timeline.totalBeats;
    this.scheduledIdx = this.timeline.events.findIndex(
      (ev) => ev.startBeats >= this.songBeatOffset - 0.01
    );
    if (this.scheduledIdx < 0) this.scheduledIdx = this.timeline.events.length;
    this._emitState();
    if (wasPlaying) {
      this.play();
    }
  }

  setTempoRate(rate) {
    const clamped = Math.max(0.6, Math.min(1.4, Number(rate) || 1.0));
    if (this.isPlaying && this.ctx) {
      // Re-anchor song beat cleanly so changing tempo mid-song never jumps!
      this.songBeatOffset = this._getCurrentBeats();
      this.playAnchorAudioTime = this.ctx.currentTime;
    }
    this.tempoRate = clamped;
    this._emitState();
  }

  setLoop(enabled) {
    this.loop = Boolean(enabled);
    this._emitState();
  }

  setMelodyVolume(vol) {
    this.melodyVolume = Math.max(0, Math.min(1, Number(vol)));
    if (this.melodyGain && this.ctx) {
      this.melodyGain.gain.setTargetAtTime(this.melodyVolume, this.ctx.currentTime, 0.02);
    }
    this._emitState();
  }

  setAccompVolume(vol) {
    this.accompVolume = Math.max(0, Math.min(1, Number(vol)));
    if (this.accompGain && this.ctx) {
      this.accompGain.gain.setTargetAtTime(this.accompVolume, this.ctx.currentTime, 0.02);
    }
    this._emitState();
  }

  stop(silent = false) {
    this.isPlaying = false;
    this.songBeatOffset = 0;
    this.scheduledIdx = 0;
    if (this.schedulerTimer) {
      clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    if (this.masterGain && this.ctx) {
      try {
        this.masterGain.gain.cancelScheduledValues(this.ctx.currentTime);
        this.masterGain.gain.setValueAtTime(0, this.ctx.currentTime);
      } catch {
        // Ignore
      }
    }
    this._silenceActiveVoices();
    if (this.ctx && this.ctx.state === 'running') {
      this.ctx.suspend().catch(() => {});
    }
    if (!silent) this._emitState();
  }

  dispose() {
    this.stop(true);
    if (this.ctx) {
      try {
        this.ctx.close();
      } catch {
        // Ignore
      }
      this.ctx = null;
    }
  }

  _emitState() {
    if (!this.callbacks.onState) return;
    const totalBeats = this.timeline?.totalBeats || 0;
    const curBeats = Math.min(totalBeats, this._getCurrentBeats());
    const secPerBeat = this.timeline ? this.timeline.secPerQuarter / this.tempoRate : 0.65;
    let currentMeasure = 1;
    if (this.timeline?.events?.length) {
      for (let i = 0; i < this.timeline.events.length; i += 1) {
        if (this.timeline.events[i].startBeats <= curBeats + 0.05) {
          currentMeasure = this.timeline.events[i].measure;
        } else {
          break;
        }
      }
    }
    this.callbacks.onState({
      isPlaying: this.isPlaying,
      currentSec: curBeats * secPerBeat,
      totalSec: totalBeats * secPerBeat,
      progress: totalBeats > 0 ? curBeats / totalBeats : 0,
      currentMeasure,
      tempoRate: this.tempoRate,
      loop: this.loop,
      melodyVolume: this.melodyVolume,
      accompVolume: this.accompVolume,
    });
  }
}
