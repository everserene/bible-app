/* Offline On-Device Whisper Follow-Reading STT Engine:
   - Activates automatically when offline (!navigator.onLine), when cloud SpeechRecognition hits
     repeated network errors, or on browsers without Web SpeechRecognition.
   - Reuses the already-cached On-Device Whisper WASM model (`transformers-cache`, 0 extra MB).
   - Uses continuous 16kHz mic capture + adaptive RMS VAD + overlapping 2.8s speech windows +
     suffix/prefix overlap deduplication to feed sequential Korean text into ChapterReadingTracker. */

import {
  checkOnDeviceWhisperCached,
  getOnDeviceWorkerStatus,
  requestPersistentModelStorage,
  transcribePraiseOnDevice,
  warmupOnDeviceWhisper,
} from './onDevicePraiseAi.js';

const TARGET_SAMPLE_RATE = 16000;
const RING_SECONDS = 3.2;
const RING_CAPACITY = Math.round(TARGET_SAMPLE_RATE * RING_SECONDS);

/**
 * Downsample mono Float32 PCM from `sourceRate` (e.g. 48000 / 44100 Hz) to 16000 Hz.
 */
export function downsampleTo16k(input, sourceRate) {
  if (!input || input.length === 0) return new Float32Array(0);
  if (!sourceRate || sourceRate === TARGET_SAMPLE_RATE) {
    return new Float32Array(input);
  }
  const ratio = sourceRate / TARGET_SAMPLE_RATE;
  const outLen = Math.max(1, Math.floor(input.length / ratio));
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i += 1) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const s0 = input[idx] || 0;
    const s1 = input[Math.min(input.length - 1, idx + 1)] || 0;
    out[i] = s0 + (s1 - s0) * frac;
  }
  return out;
}

/**
 * Remove overlapping suffix/prefix duplication between consecutive overlapping Whisper windows.
 * Example: prev="태초에 하나님이 천지를", next="천지를 창조하시니라" -> "창조하시니라".
 */
export function stripOverlapPrefix(prevText, nextText) {
  const prevRaw = String(prevText || '').trim();
  const nextRaw = String(nextText || '').trim();
  if (!nextRaw) return '';
  if (!prevRaw) return nextRaw;

  // Build compacted Hangul/alphanumeric views with index maps back into nextRaw
  const prevCompact = prevRaw.replace(/[^\p{L}\p{N}]+/gu, '').toLowerCase();
  if (!prevCompact) return nextRaw;

  const nextChars = [];
  const nextOrigIdx = [];
  for (let i = 0; i < nextRaw.length; i += 1) {
    const ch = nextRaw[i];
    if (/[\p{L}\p{N}]/u.test(ch)) {
      nextChars.push(ch.toLowerCase());
      nextOrigIdx.push(i);
    }
  }
  const nextCompact = nextChars.join('');
  if (!nextCompact) return '';

  // If the entire new chunk is already repeated at the tail of prevText, drop it
  if (prevCompact.endsWith(nextCompact)) {
    return '';
  }

  // Find longest suffix of prevCompact matching a prefix of nextCompact (min 2 chars, max 40 chars for English/Korean)
  const maxOverlap = Math.min(40, prevCompact.length, nextCompact.length);
  let bestOverlap = 0;
  for (let len = maxOverlap; len >= 2; len -= 1) {
    if (prevCompact.endsWith(nextCompact.slice(0, len))) {
      bestOverlap = len;
      break;
    }
  }

  if (bestOverlap === 0) return nextRaw;
  if (bestOverlap >= nextCompact.length) return '';

  const cutIdx = nextOrigIdx[bestOverlap];
  return nextRaw.slice(cutIdx).replace(/^[\s.,!?;:~·…-]+/, '').trim();
}

export class OfflineFollowSttSession {
  constructor({ onTranscript, onVoiceActivity, onStatus, onError, language = 'korean' } = {}) {
    this.onTranscript = onTranscript || null;
    this.onVoiceActivity = onVoiceActivity || null;
    this.onStatus = onStatus || null;
    this.onError = onError || null;
    this.language = language === 'english' ? 'english' : 'korean';

    this.stopped = false;
    this.ready = false;
    this.inferring = false;
    this.contextEpoch = 0;
    this.lastText = '';

    this.stream = null;
    this.audioCtx = null;
    this.sourceNode = null;
    this.procNode = null;
    this.zeroGain = null;
    this.pollTimer = null;
    this.abortCtrl = null;

    // 16kHz circular audio ring buffer
    this.ring = new Float32Array(RING_CAPACITY);
    this.ringWrite = 0;
    this.ringFilled = 0;

    // Adaptive RMS VAD & accumulation counters (in seconds)
    this.noiseFloor = 0.008;
    this.isSpeaking = false;
    this.speechAccumSec = 0;
    this.newSamplesSinceLastInfer = 0;
    this.silenceAfterSpeechSec = 0;
  }

  appendPcm16k(chunk) {
    for (let i = 0; i < chunk.length; i += 1) {
      this.ring[this.ringWrite] = chunk[i];
      this.ringWrite = (this.ringWrite + 1) % RING_CAPACITY;
    }
    this.ringFilled = Math.min(RING_CAPACITY, this.ringFilled + chunk.length);
    this.newSamplesSinceLastInfer = Math.min(
      RING_CAPACITY,
      this.newSamplesSinceLastInfer + chunk.length
    );
  }

  snapshotTail(sampleCount) {
    const count = Math.min(this.ringFilled, Math.max(0, Math.floor(sampleCount)));
    const out = new Float32Array(count);
    if (count === 0) return out;
    let start = (this.ringWrite - count) % RING_CAPACITY;
    if (start < 0) start += RING_CAPACITY;
    const firstPart = Math.min(count, RING_CAPACITY - start);
    out.set(this.ring.subarray(start, start + firstPart), 0);
    if (firstPart < count) {
      out.set(this.ring.subarray(0, count - firstPart), firstPart);
    }
    return out;
  }

  resetContext() {
    this.contextEpoch += 1;
    this.lastText = '';
    this.ringFilled = 0;
    this.ringWrite = 0;
    this.speechAccumSec = 0;
    this.newSamplesSinceLastInfer = 0;
    this.silenceAfterSpeechSec = 0;
  }

  setLanguage(lang) {
    this.language = lang === 'english' ? 'english' : 'korean';
    this.resetContext();
  }

  async start() {
    if (this.stopped) return;

    const alreadyWarm = getOnDeviceWorkerStatus().ready;
    const cached = alreadyWarm || (await checkOnDeviceWhisperCached());
    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;

    if (!cached && isOffline) {
      const err = new Error(
        '오프라인 상태이며 온디바이스 음성 모델이 아직 저장되지 않았습니다. 온라인일 때 [찬양 → 온디바이스 AI]에서 모델을 한 번 받아두면 오프라인에서도 따라읽기가 동작합니다.'
      );
      err.code = 'OFFLINE_MODEL_NOT_CACHED';
      throw err;
    }

    if (!navigator?.mediaDevices?.getUserMedia) {
      const err = new Error('이 브라우저에서는 오프라인 마이크 입력을 지원하지 않습니다.');
      err.code = 'MIC_UNSUPPORTED';
      throw err;
    }

    // Acquire microphone immediately so mobile browsers keep the user-gesture grant
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    if (this.stopped) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    this.stream = stream;

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const audioCtx = new AudioCtx();
    if (audioCtx.state === 'suspended') {
      await audioCtx.resume().catch(() => {});
    }
    if (this.stopped) {
      audioCtx.close().catch(() => {});
      return;
    }
    this.audioCtx = audioCtx;

    const sourceNode = audioCtx.createMediaStreamSource(stream);
    const procNode = audioCtx.createScriptProcessor(4096, 1, 1);
    const zeroGain = audioCtx.createGain();
    zeroGain.gain.value = 0;

    procNode.onaudioprocess = (ev) => {
      if (this.stopped) return;
      const input = ev.inputBuffer.getChannelData(0);
      if (!input || input.length === 0) return;

      // Compute frame RMS for adaptive VAD (~85ms per 4096@48kHz frame)
      let sumSq = 0;
      for (let i = 0; i < input.length; i += 1) {
        sumSq += input[i] * input[i];
      }
      const rms = Math.sqrt(sumSq / input.length);
      const frameSec = input.length / audioCtx.sampleRate;

      const speechThreshold = Math.max(0.014, this.noiseFloor * 2.5);
      const speakingNow = rms >= speechThreshold;

      if (!speakingNow) {
        // Slowly adapt background noise floor during quiet frames
        this.noiseFloor = Math.max(0.004, Math.min(0.032, this.noiseFloor * 0.94 + rms * 0.06));
        if (this.speechAccumSec > 0) {
          this.silenceAfterSpeechSec += frameSec;
        }
      } else {
        this.speechAccumSec += frameSec;
        this.silenceAfterSpeechSec = 0;
      }

      if (speakingNow !== this.isSpeaking) {
        this.isSpeaking = speakingNow;
        this.onVoiceActivity?.(speakingNow);
      }

      const pcm16k = downsampleTo16k(input, audioCtx.sampleRate);
      this.appendPcm16k(pcm16k);
    };

    sourceNode.connect(procNode);
    procNode.connect(zeroGain);
    zeroGain.connect(audioCtx.destination);

    this.sourceNode = sourceNode;
    this.procNode = procNode;
    this.zeroGain = zeroGain;

    this.abortCtrl = new AbortController();
    this.onStatus?.(
      cached
        ? '오프라인 온디바이스 음성 엔진 불러오는 중...'
        : '온디바이스 음성 모델 준비 중 (최초 1회)...'
    );

    requestPersistentModelStorage().catch(() => {});
    await warmupOnDeviceWhisper(null, this.abortCtrl.signal);
    if (this.stopped) return;

    this.ready = true;
    this.onStatus?.('ready');

    // Poll every 260ms and feed non-overlapping Whisper inference jobs whenever fresh speech arrives
    this.pollTimer = setInterval(() => {
      this.maybeTranscribeNextChunk();
    }, 260);
  }

  maybeTranscribeNextChunk() {
    if (this.stopped || !this.ready || this.inferring) return;

    const enoughContinuousSpeech = this.speechAccumSec >= 1.35;
    const endedPhrase = this.speechAccumSec >= 0.5 && this.silenceAfterSpeechSec >= 0.42;
    if (!enoughContinuousSpeech && !endedPhrase) return;

    // Include 0.45s lookback overlap so boundary words aren't chopped, capped at 2.8s
    const overlapSamples = Math.round(TARGET_SAMPLE_RATE * 0.45);
    const maxWindowSamples = Math.round(TARGET_SAMPLE_RATE * 2.8);
    const wantedSamples = Math.min(
      maxWindowSamples,
      Math.max(Math.round(TARGET_SAMPLE_RATE * 1.2), this.newSamplesSinceLastInfer + overlapSamples)
    );
    const pcm = this.snapshotTail(wantedSamples);
    if (pcm.length < TARGET_SAMPLE_RATE * 0.5) return;

    // Consume counters before async inference so new speech accumulates cleanly for the next pass
    this.speechAccumSec = 0;
    this.silenceAfterSpeechSec = 0;
    this.newSamplesSinceLastInfer = 0;
    this.inferring = true;

    const reqEpoch = this.contextEpoch;
    transcribePraiseOnDevice({
      pcm16k: pcm,
      signal: this.abortCtrl?.signal || null,
      timeoutMs: 12000,
      mode: 'follow',
      maxNewTokens: 48,
      language: this.language,
    })
      .then((res) => {
        if (this.stopped || reqEpoch !== this.contextEpoch) return;
        const raw = String(res?.text || '').trim();
        if (!raw) return;
        const delta = stripOverlapPrefix(this.lastText, raw);
        this.lastText = raw;
        if (delta) {
          this.onTranscript?.(delta, raw);
        }
      })
      .catch((err) => {
        if (this.stopped) return;
        this.onError?.(err);
      })
      .finally(() => {
        this.inferring = false;
      });
  }

  stop() {
    if (this.stopped) return;
    this.stopped = true;
    this.ready = false;
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    if (this.abortCtrl) {
      try {
        this.abortCtrl.abort();
      } catch {
        // Ignore abort errors
      }
      this.abortCtrl = null;
    }
    if (this.procNode) {
      try {
        this.procNode.onaudioprocess = null;
        this.procNode.disconnect();
      } catch {
        // Ignore disconnect errors
      }
      this.procNode = null;
    }
    if (this.sourceNode) {
      try {
        this.sourceNode.disconnect();
      } catch {
        // Ignore
      }
      this.sourceNode = null;
    }
    if (this.zeroGain) {
      try {
        this.zeroGain.disconnect();
      } catch {
        // Ignore
      }
      this.zeroGain = null;
    }
    if (this.audioCtx) {
      try {
        this.audioCtx.close().catch(() => {});
      } catch {
        // Ignore
      }
      this.audioCtx = null;
    }
    if (this.stream) {
      try {
        this.stream.getTracks().forEach((t) => t.stop());
      } catch {
        // Ignore
      }
      this.stream = null;
    }
    this.isSpeaking = false;
  }
}
