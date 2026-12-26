/* On-Device Hybrid AI Manager for Praise Song Detection:
   1) Detects device capabilities (WebGPU GPU on Galaxy S24 Ultra, Chrome Built-in Gemini Nano, WASM)
   2) Per-device ON/OFF preference (OFF by default so low-spec devices download 0 extra bytes)
   3) Lazily spawns & manages the Whisper WebGPU worker (with clean terminate() to free GPU/RAM)
   4) Optional Chrome Built-in AI (`LanguageModel` Prompt API — Gemini Nano) multimodal/text helper */

import { BOOKS_META, findBookIdByName } from '../data/booksMeta.js';

const ON_DEVICE_PREF_KEY = 'bible_praise_ondevice_ai_enabled_v1';

let workerInstance = null;
let workerReadyInfo = null; // { device, model }
let nextReqId = 1;

export function loadOnDeviceAiEnabled() {
  try {
    return window.localStorage.getItem(ON_DEVICE_PREF_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveOnDeviceAiEnabled(enabled) {
  try {
    window.localStorage.setItem(ON_DEVICE_PREF_KEY, enabled ? '1' : '0');
  } catch {
    // Ignore storage quota errors
  }
}

export function getOnDeviceWorkerStatus() {
  return workerReadyInfo ? { ready: true, ...workerReadyInfo } : { ready: false, device: '', model: '' };
}

/**
 * Check whether the Whisper ONNX weights are already persisted in browser Cache Storage (`transformers-cache`).
 */
export async function checkOnDeviceWhisperCached() {
  try {
    if (typeof window === 'undefined' || !('caches' in window)) return false;
    const cache = await window.caches.open('transformers-cache');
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

/**
 * Ask browser for persistent storage permission so Android Chrome won't evict the cached Whisper model.
 */
export async function requestPersistentModelStorage() {
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      await navigator.storage.persist();
    }
  } catch {
    // Best-effort only
  }
}

export function terminateOnDeviceWhisper() {
  if (workerInstance) {
    try {
      workerInstance.terminate();
    } catch {
      // Ignore terminate errors
    }
    workerInstance = null;
  }
  workerReadyInfo = null;
}

/**
 * Inspect browser & hardware capabilities for On-Device AI (WebGPU GPU, Chrome Gemini Nano, RAM).
 */
export async function detectOnDeviceAiCapabilities() {
  let hasWebGpu = false;
  let gpuVendor = '';
  try {
    if (typeof navigator !== 'undefined' && navigator.gpu) {
      const adapter = await navigator.gpu.requestAdapter();
      if (adapter) {
        hasWebGpu = true;
        const info = adapter.info || (await adapter.requestAdapterInfo?.().catch(() => null));
        gpuVendor = [info?.vendor, info?.architecture].filter(Boolean).join(' ').trim();
      }
    }
  } catch {
    hasWebGpu = false;
  }

  let chromeNanoText = 'unavailable';
  let chromeNanoAudio = 'unavailable';
  try {
    const LM = typeof self !== 'undefined' ? self.LanguageModel : null;
    if (LM && typeof LM.availability === 'function') {
      chromeNanoText = (await LM.availability().catch(() => 'unavailable')) || 'unavailable';
      chromeNanoAudio =
        (await LM.availability({
          expectedInputs: [{ type: 'audio' }, { type: 'text' }],
        }).catch(() => 'unavailable')) || 'unavailable';
    }
  } catch {
    // Built-in AI not present on this browser
  }

  const hasWasm = typeof WebAssembly !== 'undefined';
  const deviceMemoryGb =
    typeof navigator !== 'undefined' && typeof navigator.deviceMemory === 'number'
      ? navigator.deviceMemory
      : null;

  return {
    hasWebGpu,
    gpuVendor,
    hasWasm,
    deviceMemoryGb,
    chromeNanoText,
    chromeNanoAudio,
    hasChromeNano:
      chromeNanoAudio === 'available' ||
      chromeNanoAudio === 'downloadable' ||
      chromeNanoText === 'available' ||
      chromeNanoText === 'downloadable',
    recommended: hasWebGpu || chromeNanoAudio === 'available' || chromeNanoText === 'available',
  };
}

function ensureWorker() {
  if (!workerInstance) {
    workerInstance = new Worker(new URL('../workers/whisperWorker.js', import.meta.url), {
      type: 'module',
    });
  }
  return workerInstance;
}

/**
 * Pre-download and warm up the on-device Whisper model in the background Web Worker.
 */
export function warmupOnDeviceWhisper(onProgress, signal = null) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('온디바이스 모델 준비를 취소했습니다.'));
      return;
    }
    const worker = ensureWorker();
    const id = nextReqId;
    nextReqId += 1;

    const cleanup = () => {
      worker.removeEventListener('message', onMsg);
      worker.removeEventListener('error', onErr);
      signal?.removeEventListener('abort', onAbort);
    };

    const onAbort = () => {
      cleanup();
      terminateOnDeviceWhisper();
      reject(new Error('온디바이스 모델 준비를 취소했습니다.'));
    };

    const onMsg = (ev) => {
      const data = ev.data || {};
      if (data.id !== id) return;
      if (data.type === 'progress') {
        onProgress?.(data);
      } else if (data.type === 'stage') {
        onProgress?.({ file: data.message, progress: null });
      } else if (data.type === 'ready') {
        workerReadyInfo = { device: data.device, model: data.model };
        cleanup();
        resolve(workerReadyInfo);
      } else if (data.type === 'error') {
        cleanup();
        reject(new Error(data.error || '온디바이스 모델 로드 실패'));
      }
    };

    const onErr = (ev) => {
      cleanup();
      terminateOnDeviceWhisper();
      reject(new Error(ev?.message || '온디바이스 AI 워커 오류'));
    };

    worker.addEventListener('message', onMsg);
    worker.addEventListener('error', onErr);
    signal?.addEventListener('abort', onAbort, { once: true });
    worker.postMessage({ type: 'warmup', id });
  });
}

/**
 * Run On-Device Whisper (WebGPU / WASM) on a 16kHz mono vocal-extracted Float32Array.
 * Guarded by a timeout + AbortSignal so inference can never hang the UI.
 */
export function transcribePraiseOnDevice({
  pcm16k,
  onProgress,
  onStage,
  signal = null,
  timeoutMs = 35000,
  mode = 'praise',
  maxNewTokens = null,
  language = 'korean',
}) {
  return new Promise((resolve, reject) => {
    if (!pcm16k || pcm16k.length < 1600) {
      resolve({ text: '', device: '', elapsedMs: 0 });
      return;
    }
    if (signal?.aborted) {
      reject(new Error('분석을 취소했습니다.'));
      return;
    }

    const worker = ensureWorker();
    const id = nextReqId;
    nextReqId += 1;

    // If model isn't downloaded yet, give generous download time (90s); once ready, cap at timeoutMs
    const effectiveTimeout = workerReadyInfo ? timeoutMs : 90000;
    const timer = setTimeout(() => {
      cleanup();
      terminateOnDeviceWhisper();
      reject(new Error('온디바이스 AI 처리 시간 초과'));
    }, effectiveTimeout);

    const cleanup = () => {
      clearTimeout(timer);
      worker.removeEventListener('message', onMsg);
      worker.removeEventListener('error', onErr);
      signal?.removeEventListener('abort', onAbort);
    };

    const onAbort = () => {
      cleanup();
      reject(new Error('분석을 취소했습니다.'));
    };

    const onMsg = (ev) => {
      const data = ev.data || {};
      if (data.id !== id) return;
      if (data.type === 'progress') {
        onProgress?.(data);
      } else if (data.type === 'stage') {
        onStage?.(data.message);
      } else if (data.type === 'result') {
        workerReadyInfo = { device: data.device, model: data.model };
        cleanup();
        resolve({
          text: data.text || '',
          device: data.device || '',
          model: data.model || '',
          elapsedMs: data.elapsedMs || 0,
        });
      } else if (data.type === 'error') {
        cleanup();
        reject(new Error(data.error || '온디바이스 음성 인식 실패'));
      }
    };

    const onErr = (ev) => {
      cleanup();
      terminateOnDeviceWhisper();
      reject(new Error(ev?.message || '온디바이스 워커 오류'));
    };

    worker.addEventListener('message', onMsg);
    worker.addEventListener('error', onErr);
    signal?.addEventListener('abort', onAbort, { once: true });

    // Copy into transferable Float32Array so caller's buffer stays intact
    const copy = new Float32Array(pcm16k);
    worker.postMessage(
      { type: 'transcribe', id, pcm: copy, mode, maxNewTokens, language },
      [copy.buffer]
    );
  });
}

function parseNanoPraiseJson(raw) {
  const cleaned = String(raw || '')
    .replace(/```json\s*/gi, '')
    .replace(/```/g, '')
    .trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try {
    const obj = JSON.parse(cleaned.slice(start, end + 1));
    if (!obj.title && !obj.heardLyrics) return null;
    const bookId = findBookIdByName(obj.relatedBook);
    let relatedVerse = null;
    if (bookId !== -1) {
      const meta = BOOKS_META[bookId];
      relatedVerse = {
        bookId,
        chapter: Math.max(1, Math.min(meta.chapters, parseInt(obj.relatedChapter, 10) || 1)),
        verse: Math.max(1, parseInt(obj.relatedVerse, 10) || 1),
      };
    }
    return {
      title: String(obj.title || '').trim(),
      artist: String(obj.artist || '').trim(),
      hymnRef: String(obj.hymnRef || '').trim(),
      key: String(obj.key || '').trim(),
      bpm: obj.bpm ? Number(obj.bpm) || null : null,
      heardLyrics: String(obj.heardLyrics || '').trim(),
      audioDescription: '온디바이스 Chrome 내장 AI (Gemini Nano)로 분석했습니다.',
      isInstrumental: false,
      confidence: obj.title ? 'medium' : 'low',
      candidates: [],
      summary: String(obj.summary || '').trim(),
      relatedVerse,
      usedModel: 'Gemini Nano (On-Device)',
      source: 'on-device-nano',
    };
  } catch {
    return null;
  }
}

/**
 * Optional Chrome Built-in AI (Gemini Nano `LanguageModel`) song identification.
 * Uses audio modality directly when available, or text modality on Whisper-transcribed lyrics.
 */
export async function identifyPraiseWithChromeNano({ audioBlob = null, lyrics = '' }) {
  const LM = typeof self !== 'undefined' ? self.LanguageModel : null;
  if (!LM || typeof LM.availability !== 'function' || typeof LM.create !== 'function') {
    return null;
  }

  let session = null;
  try {
    if (audioBlob) {
      const audioAvail = await LM.availability({
        expectedInputs: [{ type: 'audio' }, { type: 'text' }],
      }).catch(() => 'unavailable');
      if (audioAvail === 'available') {
        session = await LM.create({
          expectedInputs: [{ type: 'audio' }, { type: 'text' }],
        });
        const prompt =
          '첨부된 찬양 오디오에서 들리는 한국어 가사(heardLyrics)와 기독교 찬송가/CCM 곡 제목(title), 찬송가 번호(hymnRef), 찬양팀(artist)을 JSON으로만 답하세요: {"title":"","artist":"","hymnRef":"","heardLyrics":"","summary":""}';
        const raw = await session.prompt([
          {
            role: 'user',
            content: [
              { type: 'audio', value: audioBlob },
              { type: 'text', value: prompt },
            ],
          },
        ]);
        const parsed = parseNanoPraiseJson(raw);
        if (parsed) return parsed;
      }
    }

    const cleanLyrics = String(lyrics || '').trim();
    if (cleanLyrics.length >= 3) {
      const textAvail = await LM.availability().catch(() => 'unavailable');
      if (textAvail === 'available') {
        if (session) {
          session.destroy?.();
          session = null;
        }
        session = await LM.create();
        const prompt = `다음 기독교 찬양 가사에 해당하는 한국 찬송가 또는 CCM 곡을 JSON으로만 답하세요: {"title":"","artist":"","hymnRef":"","summary":"","relatedBook":"","relatedChapter":1,"relatedVerse":1}\n가사: "${cleanLyrics}"`;
        const raw = await session.prompt(prompt);
        const parsed = parseNanoPraiseJson(raw);
        if (parsed) {
          parsed.heardLyrics = parsed.heardLyrics || cleanLyrics;
          return parsed;
        }
      }
    }
  } catch {
    // Gracefully fall back if on-device Gemini Nano declines or errors
  } finally {
    try {
      session?.destroy?.();
    } catch {
      // Ignore destroy error
    }
  }
  return null;
}
