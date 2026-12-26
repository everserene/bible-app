/* Dedicated Web Worker for On-Device Whisper:
   - Uses stable 8-bit quantized SIMD WASM (`dtype: 'q8'`) directly on Android mobile (avoids known
     Qualcomm Adreno WebGPU `OrtRun` compute-pipeline crashes in Chrome Web Workers!)
   - Uses WebGPU (with 0.1s self-test + automatic WASM fallback) on Desktop browsers.
   - Loaded lazily ONLY when the user turns On-Device AI ON — zero bundle cost otherwise. */

import { env, pipeline } from '@huggingface/transformers';

// Always fetch remote HuggingFace ONNX weights into browser Cache API (never look under local /models/)
env.allowLocalModels = false;
env.useBrowserCache = true;
if (typeof self !== 'undefined' && !self.crossOriginIsolated && env.backends?.onnx?.wasm) {
  // GitHub Pages has no COOP/COEP headers; keep single-threaded SIMD WASM clean and crash-free
  env.backends.onnx.wasm.numThreads = 1;
}

const MODEL_ID = 'onnx-community/whisper-base';

let transcriberPromise = null;
let activeDevice = '';
let webgpuDisabled = false;

// Common Whisper hallucinations on pure instrumental/music/silence segments (Korean/English)
const HALLUCINATION_PATTERNS = [
  /^[\s[\]().,!?~♪♫🎵🎶*_-]+$/u,
  /^(음악|노래|박수|웃음|간주|전주|반주|music|applause|singing|instrumental)$/i,
  /mbc\s*뉴스|sbs\s*뉴스|kbs\s*뉴스|구독과\s*좋아요|시청해\s*주셔서\s*감사|자막\s*제공|이\s*영상은|다음\s*영상|알림\s*설정/i,
  /^(감사합니다|고맙습니다|안녕하세요|수고하셨습니다|잘\s*들었습니다|좋아요|이\s*노래는\s*(정말|참|너무).*|노래가\s*(정말|참|너무).*)[.!?\s]*$/i,
];

async function isModelCachedInBrowser() {
  try {
    if (typeof caches === 'undefined') return false;
    const cache = await caches.open('transformers-cache');
    const keys = await cache.keys();
    let onnxCount = 0;
    for (const req of keys) {
      const u = req?.url || '';
      if (u.includes('whisper-base') && u.includes('.onnx')) {
        onnxCount += 1;
      }
    }
    return onnxCount >= 2;
  } catch {
    return false;
  }
}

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

function formatFriendlyError(err) {
  const raw = String(err?.message || err || '')
    .replace(/\/mnt\/[^\s]+/g, '[onnx]')
    .trim();
  if (/fetch|network|failed to fetch/i.test(raw)) {
    return '온디바이스 모델 파일 다운로드 중 네트워크 연결이 끊겼습니다. 와이파이 연결 후 다시 시도해 주세요.';
  }
  if (/out of memory|oom|allocation/i.test(raw)) {
    return '기기 메모리가 부족합니다. 다른 앱을 닫거나 온디바이스 AI를 끄고 사용해 주세요.';
  }
  return raw.length > 160 ? `${raw.slice(0, 160)}…` : raw || '온디바이스 모델 초기화 실패';
}

function isAndroidMobile() {
  try {
    return typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent || '');
  } catch {
    return false;
  }
}

async function detectDesktopWebGpuSupport() {
  // Skip WebGPU on Android mobile (Adreno WebGPU inside Chrome Web Workers crashes during OrtRun!)
  if (webgpuDisabled || isAndroidMobile()) return false;
  try {
    if (typeof navigator === 'undefined' || !navigator.gpu) return false;
    const adapter = await navigator.gpu.requestAdapter();
    return Boolean(adapter);
  } catch {
    return false;
  }
}

async function createWasmPipeline(progress_callback) {
  activeDevice = 'wasm';
  // Standard q8 quantized ONNX works universally on Snapdragon SIMD WASM with zero MatMulNBits/q4 crashes!
  return pipeline('automatic-speech-recognition', MODEL_ID, {
    device: 'wasm',
    dtype: 'q8',
    progress_callback,
  });
}

async function getTranscriber(reportProgress, reportStage) {
  if (transcriberPromise) return transcriberPromise;

  transcriberPromise = (async () => {
    const useWebGpu = await detectDesktopWebGpuSupport();
    const fromCache = await isModelCachedInBrowser();

    const progress_callback = (info) => {
      if (!info) return;
      reportProgress?.({
        status: info.status || '',
        file: info.file || '',
        fromCache,
        progress: typeof info.progress === 'number' ? Math.round(info.progress) : null,
      });
    };

    if (useWebGpu) {
      let gpuPipe = null;
      try {
        activeDevice = 'webgpu';
        gpuPipe = await pipeline('automatic-speech-recognition', MODEL_ID, {
          device: 'webgpu',
          dtype: {
            encoder_model: 'fp32',
            decoder_model_merged: 'q8',
          },
          progress_callback,
        });
        await gpuPipe(new Float32Array(1600), {
          language: 'korean',
          task: 'transcribe',
          max_new_tokens: 4,
        });
        return gpuPipe;
      } catch {
        webgpuDisabled = true;
        try {
          await gpuPipe?.dispose?.();
        } catch {
          // Ignore dispose error
        }
        reportStage?.('WebGPU 호환성 제한 감지 · 고속 SIMD WASM 엔진으로 전환 중...');
      }
    }

    reportStage?.(
      fromCache
        ? '기기 캐시에서 온디바이스 보이스 모델 불러오는 중...'
        : '온디바이스 고속 SIMD WASM 보이스 엔진 준비 중...'
    );
    return createWasmPipeline(progress_callback);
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
  const postStage = (message) => {
    self.postMessage({ type: 'stage', id, message });
  };

  if (type === 'warmup') {
    try {
      await getTranscriber(postProgress, postStage);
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
        error: formatFriendlyError(err),
      });
    }
    return;
  }

  if (type === 'transcribe') {
    const pcm = msg.pcm instanceof Float32Array ? msg.pcm : new Float32Array(msg.pcm || []);
    const mode = msg.mode === 'follow' ? 'follow' : 'praise';
    const language = msg.language === 'english' ? 'english' : 'korean';
    const maxNewTokens =
      typeof msg.maxNewTokens === 'number' && msg.maxNewTokens > 0 ? msg.maxNewTokens : undefined;
    const started = performance.now();

    const runOnce = async () => {
      const asr = await getTranscriber(postProgress, postStage);
      if (mode !== 'follow') {
        postStage(
          `온디바이스 AI(${activeDevice === 'webgpu' ? 'WebGPU GPU' : 'SIMD WASM'})가 보이스 가사를 추출 중...`
        );
      }
      const opts = {
        language,
        task: 'transcribe',
        chunk_length_s: mode === 'follow' ? 8 : 15,
        stride_length_s: mode === 'follow' ? 1 : 3,
        temperature: 0,
        condition_on_previous_text: false,
        no_repeat_ngram_size: 3,
        return_timestamps: false,
      };
      if (maxNewTokens) {
        opts.max_new_tokens = maxNewTokens;
      }
      return asr(pcm, opts);
    };

    try {
      let out;
      try {
        out = await runOnce();
      } catch (firstErr) {
        if (activeDevice === 'webgpu' && !webgpuDisabled) {
          webgpuDisabled = true;
          transcriberPromise = null;
          activeDevice = '';
          postStage('WebGPU 실행 오류 · 고속 SIMD WASM으로 자동 재시도 중...');
          out = await runOnce();
        } else {
          throw firstErr;
        }
      }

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
        error: formatFriendlyError(err),
      });
    }
  }
});
