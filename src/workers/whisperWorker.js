/* Dedicated Web Worker for On-Device Whisper (WebGPU with runtime self-test + SIMD WASM fallback).
   Loaded lazily ONLY when the user turns On-Device AI ON — zero bundle cost otherwise. */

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

function formatFriendlyError(err) {
  const raw = String(err?.message || err || '').trim();
  if (/webgpu|wgpu|compute pipeline|instance reference|ortrun/i.test(raw)) {
    return '모바일 WebGPU 드라이버 호환성 오류로 CPU(WASM) 모드 전환 중 문제가 발생했습니다. 잠시 후 다시 시도해 주세요.';
  }
  if (/fetch|network|failed to fetch/i.test(raw)) {
    return '온디바이스 모델 파일 다운로드 중 네트워크 연결이 끊겼습니다. 와이파이 연결 후 다시 시도해 주세요.';
  }
  if (/out of memory|oom|allocation/i.test(raw)) {
    return '기기 메모리가 부족합니다. 다른 앱을 닫거나 온디바이스 AI를 끄고 사용해 주세요.';
  }
  return raw.length > 140 ? `${raw.slice(0, 140)}…` : raw || '온디바이스 모델 초기화 실패';
}

async function detectWebGpuSupport() {
  if (webgpuDisabled) return false;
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
  return pipeline('automatic-speech-recognition', MODEL_ID, {
    device: 'wasm',
    dtype: {
      encoder_model: 'q8',
      decoder_model_merged: 'q4',
    },
    progress_callback,
  });
}

async function getTranscriber(reportProgress, reportStage) {
  if (transcriberPromise) return transcriberPromise;

  transcriberPromise = (async () => {
    const hasWebGpu = await detectWebGpuSupport();

    const progress_callback = (info) => {
      if (!info) return;
      reportProgress?.({
        status: info.status || '',
        file: info.file || '',
        progress: typeof info.progress === 'number' ? Math.round(info.progress) : null,
      });
    };

    if (hasWebGpu) {
      let gpuPipe = null;
      try {
        activeDevice = 'webgpu';
        // Use fp32 encoder (more stable than fp16 on mobile Adreno GPUs) and verify with a 0.1s compute self-test
        gpuPipe = await pipeline('automatic-speech-recognition', MODEL_ID, {
          device: 'webgpu',
          dtype: {
            encoder_model: 'fp32',
            decoder_model_merged: 'q4',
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
        // Mobile WebGPU driver (e.g. Adreno compute pipeline / lost external instance) failed -> fall back cleanly!
        webgpuDisabled = true;
        try {
          await gpuPipe?.dispose?.();
        } catch {
          // Ignore dispose error
        }
        reportStage?.('모바일 WebGPU 드라이버 제한 감지 · 고속 CPU(SIMD WASM) 엔진으로 자동 전환 중...');
      }
    }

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
    const started = performance.now();

    const runOnce = async () => {
      const asr = await getTranscriber(postProgress, postStage);
      postStage(
        `온디바이스 AI(${activeDevice === 'webgpu' ? 'WebGPU GPU' : 'SIMD WASM'})가 보이스 가사를 추출 중...`
      );
      return asr(pcm, {
        language: 'korean',
        task: 'transcribe',
        chunk_length_s: 15,
        stride_length_s: 3,
      });
    };

    try {
      let out;
      try {
        out = await runOnce();
      } catch (firstErr) {
        // If WebGPU failed mid-inference (e.g. Adreno compute pipeline lost), transparently retry on SIMD WASM!
        if (activeDevice === 'webgpu' && !webgpuDisabled) {
          webgpuDisabled = true;
          transcriberPromise = null;
          activeDevice = '';
          postStage('WebGPU 실행 오류 감지 · 고속 CPU(SIMD WASM)로 자동 재시도 중...');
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
