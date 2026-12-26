/* Persistent IndexedDB Audio Library for User's Downloaded Pixabay Music & Local MP3s:
   - Saves any MP3/M4A/WAV/OGG file the user adds once so it stays permanently available
     across app reloads and works 100% offline with zero re-selection! */

const DB_NAME = 'bible_meditation_bgm_db_v1';
const STORE_NAME = 'tracks';
const DB_VERSION = 1;

function openBgmDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB not available'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB open failed'));
  });
}

export async function listSavedBgmTracks() {
  try {
    const db = await openBgmDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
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

export async function saveUserBgmFile(file, sourceTag = 'Pixabay / 내 음악') {
  if (!file) throw new Error('오디오 파일이 없습니다.');
  const db = await openBgmDb();
  const cleanName = String(file.name || '묵상 음악')
    .replace(/\.[^.]+$/, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+\d{5,}$/, '')
    .trim();
  const record = {
    id: `userbgm_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name: cleanName || '묵상 배경음악',
    sourceTag,
    sizeBytes: file.size || 0,
    mimeType: file.type || 'audio/mpeg',
    blob: file,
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

export async function deleteUserBgmTrack(trackId) {
  try {
    const db = await openBgmDb();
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
