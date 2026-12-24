/* LocalStorage persistence for reading preferences, resume position, highlights, bookmarks, notes, reading progress,
   and API configuration, plus IndexedDB persistence for user-imported 개역개정 Bible files. */

const STORAGE_KEYS = {
  SETTINGS: 'bible_nkrv_settings_v1',
  LAST_POSITION: 'bible_nkrv_last_pos_v1',
  HISTORY: 'bible_nkrv_history_v1',
  HIGHLIGHTS: 'bible_nkrv_highlights_v1',
  BOOKMARKS: 'bible_nkrv_bookmarks_v1',
  NOTES: 'bible_nkrv_notes_v1',
  READ_CHAPTERS: 'bible_nkrv_read_chapters_v1',
  API_CONFIG: 'bible_nkrv_api_config_v1',
  GEMINI_CONFIG: 'bible_nkrv_gemini_config_v1',
  PROFILE: 'bible_nkrv_profile_v1',
};

export const DEFAULT_PROFILE = {
  name: '',
  church: '',
  motto: '',
  favoriteVerse: '',
  avatarColor: '#a65e38',
  avatarEmoji: '📖', // '' means show first character of name
  avatarPhotoDataUrl: '',
  readingGoalPerDay: 3,
  updatedAt: null,
};

export const DEFAULT_SETTINGS = {
  theme: 'light', // 'light' | 'sepia' | 'dark'
  fontFamily: 'serif', // 'serif' | 'sans'
  fontSize: 18, // 14 - 28
  lineHeight: 1.9, // 1.65 | 1.9 | 2.2
  parallelMode: false,
  englishOverlay: 'none', // 'none' | 'WEB' | 'KJV'
  activeSourceId: '', // custom translation ID or 'api'
  recordAutoScroll: true, // auto-scroll scripture while recording aloud
  recordAutoScrollSpeed: 1.0, // 0.5x ~ 2.5x
  recordAutoScrollVoiceSync: true, // scroll smoothly when voice is detected, pause on silence
};

export const DEFAULT_POSITION = {
  bookId: 0,
  chapter: 1,
  verse: 1,
  scrollY: 0,
  updatedAt: null,
};

function readJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function writeJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.warn('Failed to write localStorage key:', key, err);
  }
}

export function loadSettings() {
  return { ...DEFAULT_SETTINGS, ...readJSON(STORAGE_KEYS.SETTINGS, {}) };
}

export function saveSettings(settings) {
  writeJSON(STORAGE_KEYS.SETTINGS, settings);
}

export function loadApiConfig() {
  return readJSON(STORAGE_KEYS.API_CONFIG, null);
}

export function saveApiConfig(config) {
  if (!config) {
    localStorage.removeItem(STORAGE_KEYS.API_CONFIG);
  } else {
    writeJSON(STORAGE_KEYS.API_CONFIG, config);
  }
}

const RETIRED_GEMINI_MODELS = new Set(['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-1.5-flash']);

export function loadGeminiConfig() {
  const saved = readJSON(STORAGE_KEYS.GEMINI_CONFIG, {});
  const model =
    !saved.model || RETIRED_GEMINI_MODELS.has(saved.model)
      ? 'gemini-3.5-flash-lite'
      : saved.model;
  return {
    apiKey: '',
    ...saved,
    model,
  };
}

export function saveGeminiConfig(config) {
  if (!config || !config.apiKey) {
    localStorage.removeItem(STORAGE_KEYS.GEMINI_CONFIG);
  } else {
    writeJSON(STORAGE_KEYS.GEMINI_CONFIG, config);
  }
}

export function loadLastPosition() {
  const saved = readJSON(STORAGE_KEYS.LAST_POSITION, null);
  if (!saved || typeof saved.bookId !== 'number') return null;
  return { ...DEFAULT_POSITION, ...saved };
}

export function saveLastPosition(pos) {
  writeJSON(STORAGE_KEYS.LAST_POSITION, { ...pos, updatedAt: Date.now() });
}

export function loadHistory() {
  return readJSON(STORAGE_KEYS.HISTORY, []);
}

export function saveHistory(history) {
  writeJSON(STORAGE_KEYS.HISTORY, history.slice(0, 14));
}

export function loadHighlights() {
  return readJSON(STORAGE_KEYS.HIGHLIGHTS, {});
}

export function saveHighlights(highlights) {
  writeJSON(STORAGE_KEYS.HIGHLIGHTS, highlights);
}

export function loadBookmarks() {
  return readJSON(STORAGE_KEYS.BOOKMARKS, {});
}

export function saveBookmarks(bookmarks) {
  writeJSON(STORAGE_KEYS.BOOKMARKS, bookmarks);
}

export function loadNotes() {
  return readJSON(STORAGE_KEYS.NOTES, {});
}

export function saveNotes(notes) {
  writeJSON(STORAGE_KEYS.NOTES, notes);
}

export function loadReadChapters() {
  return readJSON(STORAGE_KEYS.READ_CHAPTERS, {});
}

export function saveReadChapters(readChapters) {
  writeJSON(STORAGE_KEYS.READ_CHAPTERS, readChapters);
}

export function loadProfile() {
  return { ...DEFAULT_PROFILE, ...readJSON(STORAGE_KEYS.PROFILE, {}) };
}

export function saveProfile(profile) {
  if (!profile) {
    localStorage.removeItem(STORAGE_KEYS.PROFILE);
  } else {
    writeJSON(STORAGE_KEYS.PROFILE, { ...DEFAULT_PROFILE, ...profile, updatedAt: Date.now() });
  }
}

export function exportPersonalBackup() {
  return {
    version: 1,
    translation: '개역개정',
    exportedAt: new Date().toISOString(),
    profile: loadProfile(),
    settings: loadSettings(),
    lastPosition: loadLastPosition(),
    highlights: loadHighlights(),
    bookmarks: loadBookmarks(),
    notes: loadNotes(),
    readChapters: loadReadChapters(),
  };
}

/* ---------- IndexedDB for Imported 개역개정 Translations, Recordings, Praise Sheets & Chapter Ink ---------- */
const IDB_NAME = 'bible_nkrv_translations_db';
const IDB_VERSION = 4;
const STORE_NAME = 'translations';
const RECORDINGS_STORE = 'recordings';
const SHEETS_STORE = 'sheets';
const CHAPTER_INK_STORE = 'chapter_ink';

function openTranslationsDB() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not supported in this browser.'));
      return;
    }
    const req = indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(RECORDINGS_STORE)) {
        db.createObjectStore(RECORDINGS_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(SHEETS_STORE)) {
        db.createObjectStore(SHEETS_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(CHAPTER_INK_STORE)) {
        db.createObjectStore(CHAPTER_INK_STORE, { keyPath: 'chapterKey' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function listCustomTranslations() {
  try {
    const db = await openTranslationsDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn('IndexedDB unavailable:', err);
    return [];
  }
}

export async function saveCustomTranslation(translationRecord) {
  const db = await openTranslationsDB();
  return await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.put(translationRecord);
    req.onsuccess = () => resolve(translationRecord);
    req.onerror = () => reject(req.error);
  });
}

export async function deleteCustomTranslation(id) {
  const db = await openTranslationsDB();
  return await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.delete(id);
    req.onsuccess = () => resolve(true);
    req.onerror = () => reject(req.error);
  });
}

export async function listRecordings() {
  try {
    const db = await openTranslationsDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(RECORDINGS_STORE, 'readonly');
      const store = tx.objectStore(RECORDINGS_STORE);
      const req = store.getAll();
      req.onsuccess = () => {
        const items = req.result || [];
        items.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        resolve(items);
      };
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn('Failed to load recordings:', err);
    return [];
  }
}

export async function saveRecording(record) {
  const db = await openTranslationsDB();
  return await new Promise((resolve, reject) => {
    const tx = db.transaction(RECORDINGS_STORE, 'readwrite');
    const store = tx.objectStore(RECORDINGS_STORE);
    const req = store.put(record);
    req.onsuccess = () => resolve(record);
    req.onerror = () => reject(req.error);
  });
}

export async function deleteRecording(id) {
  const db = await openTranslationsDB();
  return await new Promise((resolve, reject) => {
    const tx = db.transaction(RECORDINGS_STORE, 'readwrite');
    const store = tx.objectStore(RECORDINGS_STORE);
    const req = store.delete(id);
    req.onsuccess = () => resolve(true);
    req.onerror = () => reject(req.error);
  });
}

export async function listSheets() {
  try {
    const db = await openTranslationsDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(SHEETS_STORE, 'readonly');
      const store = tx.objectStore(SHEETS_STORE);
      const req = store.getAll();
      req.onsuccess = () => {
        const items = req.result || [];
        items.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        resolve(items);
      };
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn('Failed to load sheets:', err);
    return [];
  }
}

export async function saveSheet(sheetRecord) {
  const db = await openTranslationsDB();
  return await new Promise((resolve, reject) => {
    const tx = db.transaction(SHEETS_STORE, 'readwrite');
    const store = tx.objectStore(SHEETS_STORE);
    const req = store.put(sheetRecord);
    req.onsuccess = () => resolve(sheetRecord);
    req.onerror = () => reject(req.error);
  });
}

export async function deleteSheet(id) {
  const db = await openTranslationsDB();
  return await new Promise((resolve, reject) => {
    const tx = db.transaction(SHEETS_STORE, 'readwrite');
    const store = tx.objectStore(SHEETS_STORE);
    const req = store.delete(id);
    req.onsuccess = () => resolve(true);
    req.onerror = () => reject(req.error);
  });
}

export async function loadChapterInk(chapterKey) {
  try {
    const db = await openTranslationsDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(CHAPTER_INK_STORE, 'readonly');
      const store = tx.objectStore(CHAPTER_INK_STORE);
      const req = store.get(chapterKey);
      req.onsuccess = () => resolve(req.result?.strokes || []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function saveChapterInk(chapterKey, strokes) {
  try {
    const db = await openTranslationsDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(CHAPTER_INK_STORE, 'readwrite');
      const store = tx.objectStore(CHAPTER_INK_STORE);
      const req =
        !strokes || strokes.length === 0
          ? store.delete(chapterKey)
          : store.put({ chapterKey, strokes, updatedAt: Date.now() });
      req.onsuccess = () => resolve(true);
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn('Failed to save chapter ink:', err);
    return false;
  }
}
