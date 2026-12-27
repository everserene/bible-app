/* Persistent IndexedDB Store for User's Own High-Quality Hymn Performance Recordings (MP3 / AAC / M4A).
   - Strictly separated from Meditation BGM (`bible_meditation_bgm_db_v1`) so hymn performance audio
     and meditation background music are managed in completely independent categories.
   - Allows attaching live studio-recorded pianist MP3/AAC files per hymn for 100% offline playback. */

const DB_NAME = 'bible_hymn_perf_audio_db_v1';
const STORE_NAME = 'hymn_recordings';
const DB_VERSION = 1;

function openHymnAudioDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB not available'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'track_id' });
        store.createIndex('by_hymn', 'hymn_id', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB open failed'));
  });
}

export async function listCustomHymnRecordings(hymnId) {
  try {
    const db = await openHymnAudioDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const idx = tx.objectStore(STORE_NAME).index('by_hymn');
      const req = idx.getAll(hymnId);
      req.onsuccess = () => {
        const rows = Array.isArray(req.result) ? req.result : [];
        rows.sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
        resolve(rows);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function saveCustomHymnRecording({
  hymnId,
  file,
  label = '',
  sourceNote = '사용자 직접 등록 고음질 연주 음원 (개인 보관용 · 오프라인 저장)',
}) {
  if (!hymnId || !file) throw new Error('음원 파일이 필요합니다.');
  const db = await openHymnAudioDb();
  const cleanName = String(label || file.name || '내 연주 녹음')
    .replace(/\.[^.]+$/, '')
    .replace(/[-_]+/g, ' ')
    .trim();
  const ext = (file.name?.split('.').pop() || 'mp3').toUpperCase();
  const isWav = ext === 'WAV';
  const record = {
    track_id: `custom_perf_${hymnId}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    hymn_id: hymnId,
    category: 'hymn_performance',
    arrangement_id: 'custom_recording',
    label_ko: cleanName || '직접 등록한 녹음 음원',
    short_label: cleanName.slice(0, 12) || '내 음원',
    instruments: '사용자 등록 음원 (MuseSounds · BBC SO · 실연)',
    format: ext,
    sample_rate_hz: 44100,
    bit_depth: isWav ? 24 : 16,
    channels: 2,
    size_bytes: file.size || 0,
    mime_type: file.type || (isWav ? 'audio/wav' : 'audio/mpeg'),
    blob: file,
    is_custom: true,
    audio_copyright_status: 'user_owned_local',
    audio_license: '사용자 본인 소유/직접 렌더링 음원 (기기 내부 전용)',
    audio_copyright_source: sourceNote,
    addedAt: Date.now(),
  };

  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });

  return record;
}

export async function deleteCustomHymnRecording(trackId) {
  try {
    const db = await openHymnAudioDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(trackId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore
  }
}
