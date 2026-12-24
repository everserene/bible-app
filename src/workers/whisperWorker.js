/* Dedicated Web Worker for On-Device Whisper (WebGPU / WASM) vocal lyric transcription.
   Loaded lazily ONLY when the user turns On-Device AI ON — zero bundle cost otherwise. */

import { env, pipeline } from '@huggingface/transformers';

// Always fetch remote HuggingFace ONNX weights into browser Cache API (never look under local /models/)
env.allowLocalModels = false;
env.useBrowserCache = true;

const MODEL_ID = 'onnx-community/whisper-base';

let transcriberPromise = null;
let activeDevice = '';

// Common Whisper hallucinations on pure instrumental/silence segments (Korean/English)
const HALLUCINATION_PATTERNS = [
  /^[\s[\]().,!?~♪♫🎵🎶*_-]+$/u,
  /^(음악|노래|박수|웃음|간주|전주|반주|music|applause|singing|instrumental)$/i,
  /mbc\s*뉴스|sbs\s*뉴스|kbs\s*뉴스|구독과\s*좋아요|시청해\s*주셔서\s*감사|자막\s*제공|이\s*영상은|고맙습니다\.?$/i,
];

function cleanWhisperTranscript(raw) {
  const cleaned = String(raw || '')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[♪♫🎵🎶]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned || cleaned.length < 2) return '';
  if (HALLUCINATION_PATTERNS.some((re) => re.test(cleaned))) return '';
  return cleaned;
}

async function detectWebGpuF16Support() {
  try {
    if (typeof navigator === 'undefined' || !navigator.gpu) {
      return { hasWebGpu: false, hasF16: false };
    }
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) return { hasWebGpu: false, hasF16: false };
    return {
      hasWebGpu: true,
      hasF16: Boolean(adapter.features?.has?.('shader-f16')),
    };
  } catch {
    return { hasWebGpu: false, hasF16: false };
  }
}

async function getTranscriber(reportProgress) {
  if (transcriberPromise) return transcriberPromise;

  transcriberPromise = (async () => {
    const { hasWebGpu, hasF16 } = await detectWebGpuF16Support();

    const progress_callback = (info) => {
      if (!info) return;
      reportProgress?.({
        status: info.status || '',
        file: info.file || '',
        progress: typeof info.progress === 'number' ? Math.round(info.progress) : null,
      });
    };

    if (hasWebGpu) {
      try {
        activeDevice = 'webgpu';
        return await pipeline('automatic-speech-recognition', MODEL_ID, {
          device: 'webgpu',
          dtype: {
            encoder_model: hasF16 ? 'fp16' : 'fp32',
            decoder_model_merged: 'q4',
          },
          progress_callback,
        });
      } catch {
        // Gracefully fall back to WASM if mobile GPU driver fails shader compile
      }
    }

    activeDevice = 'wasm';
    return await pipeline('automatic-speech-recognition', MODEL_ID, {
      device: 'wasm',
      dtype: {
        encoder_model: 'q8',
        decoder_model_merged: 'q4',
      },
      progress_callback,
    });
  })().catch((err) => {
    transcriberPromise = null;
    activeDevice = '';
    throw err;
  });

  return transcriberPromise;
}

self.addEventListener('message', async (ev) => {
  const msg = ev.data || {};
  const { type, id } = msg;

  const postProgress = (p) => {
    self.postMessage({ type: 'progress', id, ...p });
  };

  if (type === 'warmup') {
    try {
      await getTranscriber(postProgress);
      self.postMessage({
        type: 'ready',
        id,
        device: activeDevice,
        model: MODEL_ID,
      });
    } catch (err) {
      self.postMessage({
        type: 'error',
        id,
        error: err?.message || '온디바이스 모델 초기화 실패',
      });
    }
    return;
  }

  if (type === 'transcribe') {
    try {
      const started = performance.now();
      const asr = await getTranscriber(postProgress);
      self.postMessage({
        type: 'stage',
        id,
        message: `온디바이스 AI(${activeDevice === 'webgpu' ? 'WebGPU GPU' : 'WASM'})가 보이스 가사를 추출 중...`,
      });
      const pcm = msg.pcm instanceof Float32Array ? msg.pcm : new Float32Array(msg.pcm || []);
      const out = await asr(pcm, {
        language: 'korean',
        task: 'transcribe',
        chunk_length_s: 15,
        stride_length_s: 3,
      });
      const text = cleanWhisperTranscript(out?.text || '');
      self.postMessage({
        type: 'result',
        id,
        text,
        device: activeDevice,
        model: MODEL_ID,
        elapsedMs: Math.round(performance.now() - started),
      });
    } catch (err) {
      self.postMessage({
        type: 'error',
        id,
        error: err?.message || '온디바이스 음성 인식 오류',
      });
    }
  }
});
