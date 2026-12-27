/* Multi-profile LocalStorage & IndexedDB persistence.
   Per-profile scoped data: settings, last reading position, history, highlights, bookmarks,
   notes (text + handwriting), reading plan progress, and per-chapter S-Pen ink strokes.
   Device-shared data: connected 개역개정 Bible files, API/Gemini config, recordings, and praise sheets.
   Existing single-user data is seamlessly preserved as the 'default' profile (un-prefixed keys). */

export const DEFAULT_PROFILE_ID = 'default';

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
  LEGACY_PROFILE: 'bible_nkrv_profile_v1',
  PROFILES: 'bible_nkrv_profiles_v1',
  ACTIVE_PROFILE_ID: 'bible_nkrv_active_profile_v1',
};

const SCOPED_LOCAL_KEYS = [
  STORAGE_KEYS.SETTINGS,
  STORAGE_KEYS.LAST_POSITION,
  STORAGE_KEYS.HISTORY,
  STORAGE_KEYS.HIGHLIGHTS,
  STORAGE_KEYS.BOOKMARKS,
  STORAGE_KEYS.NOTES,
  STORAGE_KEYS.READ_CHAPTERS,
];

export const DEFAULT_PROFILE = {
  id: DEFAULT_PROFILE_ID,
  name: '',
  churchId: 'saenuri-sj',
  church: '산호세 새누리교회',
  churchMeta: null,
  motto: '',
  favoriteVerse: '',
  avatarColor: '#a65e38',
  avatarEmoji: '📖', // '' means show first character of name
  avatarPhotoDataUrl: '',
  readingGoalPerDay: 3,
  codeVersion: 'latest',
  createdAt: null,
  updatedAt: null,
};

export const DEFAULT_SETTINGS = {
  theme: 'light', // 'light' | 'sepia' | 'dark'
  fontFamily: 'serif', // 'serif' | 'sans'
  fontSize: 18, // 14 - 28
  lineHeight: 1.9, // 1.65 | 1.9 | 2.2
  parallelMode: false,
  englishOverlay: 'none', // 'none' | 'BSB' | 'WEB' | 'KJV' | 'local:<id>'
  activeSourceId: '', // custom translation ID or 'api'
  keepScreenAwake: true, // prevent screen auto-sleep while reading scripture or sheet music
  readingTextHighlight: true, // highlight & bold verses during live follow-reading and recording (scroll stays active even when off)
  recordAutoScroll: true, // auto-scroll scripture while recording aloud
  recordAutoScrollSpeed: 1.0, // 0.3x ~ 2.0x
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

function scopedKey(baseKey, profileId) {
  const pid = profileId || loadActiveProfileId();
  return !pid || pid === DEFAULT_PROFILE_ID ? baseKey : `${baseKey}::${pid}`;
}

function scopedInkKey(chapterKey, profileId) {
  const pid = profileId || loadActiveProfileId();
  return !pid || pid === DEFAULT_PROFILE_ID ? chapterKey : `${pid}::${chapterKey}`;
}

/* ---------- Multi-Profile Registry & Migration ---------- */

export function loadProfiles() {
  const savedList = readJSON(STORAGE_KEYS.PROFILES, null);
  if (Array.isArray(savedList) && savedList.length > 0) {
    return savedList.map((p) => ({
      ...DEFAULT_PROFILE,
      ...p,
      id: p.id || DEFAULT_PROFILE_ID,
    }));
  }

  // Zero-loss migration from legacy single-profile storage
  const legacy = readJSON(STORAGE_KEYS.LEGACY_PROFILE, null);
  const initial = {
    ...DEFAULT_PROFILE,
    ...(legacy || {}),
    id: DEFAULT_PROFILE_ID,
    name: legacy?.name || '기본 프로필',
    createdAt: legacy?.updatedAt || Date.now(),
    updatedAt: legacy?.updatedAt || Date.now(),
  };
  writeJSON(STORAGE_KEYS.PROFILES, [initial]);
  try {
    localStorage.setItem(STORAGE_KEYS.ACTIVE_PROFILE_ID, DEFAULT_PROFILE_ID);
  } catch {
    // Ignore storage quota errors
  }
  return [initial];
}

export function saveProfiles(profiles) {
  if (!Array.isArray(profiles) || profiles.length === 0) return;
  writeJSON(STORAGE_KEYS.PROFILES, profiles);
}

export function loadActiveProfileId() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.ACTIVE_PROFILE_ID);
    if (raw) return raw;
  } catch {
    // Ignore
  }
  return DEFAULT_PROFILE_ID;
}

export function saveActiveProfileId(profileId) {
  try {
    localStorage.setItem(STORAGE_KEYS.ACTIVE_PROFILE_ID, profileId || DEFAULT_PROFILE_ID);
  } catch (err) {
    console.warn('Failed to save active profile id:', err);
  }
}

export function createProfileRecord(data) {
  const now = Date.now();
  return {
    ...DEFAULT_PROFILE,
    ...data,
    id: `prof_${now}_${Math.random().toString(36).slice(2, 6)}`,
    name: String(data?.name || '').trim() || '새 프로필',
    createdAt: now,
    updatedAt: now,
  };
}

export function getProfileQuickStats(profileId) {
  const readChapters = loadReadChapters(profileId);
  const highlights = loadHighlights(profileId);
  const notes = loadNotes(profileId);
  return {
    readCount: Object.keys(readChapters).length,
    highlightCount: Object.keys(highlights).length,
    noteCount: Object.keys(notes).length,
  };
}

export async function deleteProfileData(profileId) {
  if (!profileId) return;
  // Clear scoped localStorage keys
  for (const baseKey of SCOPED_LOCAL_KEYS) {
    try {
      localStorage.removeItem(scopedKey(baseKey, profileId));
    } catch {
      // Ignore
    }
  }
  // Clear profile's chapter_ink entries from IndexedDB
  try {
    const db = await openTranslationsDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(CHAPTER_INK_STORE, 'readwrite');
      const store = tx.objectStore(CHAPTER_INK_STORE);
      const req = store.getAllKeys();
      req.onsuccess = () => {
        const keys = req.result || [];
        const prefix = `${profileId}::`;
        for (const k of keys) {
          const isMatch =
            profileId === DEFAULT_PROFILE_ID
              ? typeof k === 'string' && !k.includes('::')
              : typeof k === 'string' && k.startsWith(prefix);
          if (isMatch) store.delete(k);
        }
        resolve(true);
      };
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn('Failed to clean chapter ink for deleted profile:', err);
  }
}

/* ---------- Per-Profile Preferences & Reading State ---------- */

export function loadSettings(profileId) {
  return { ...DEFAULT_SETTINGS, ...readJSON(scopedKey(STORAGE_KEYS.SETTINGS, profileId), {}) };
}

export function saveSettings(settings, profileId) {
  writeJSON(scopedKey(STORAGE_KEYS.SETTINGS, profileId), settings);
}

export function loadLastPosition(profileId) {
  const saved = readJSON(scopedKey(STORAGE_KEYS.LAST_POSITION, profileId), null);
  if (!saved || typeof saved.bookId !== 'number') return null;
  return { ...DEFAULT_POSITION, ...saved };
}

export function saveLastPosition(pos, profileId) {
  writeJSON(scopedKey(STORAGE_KEYS.LAST_POSITION, profileId), { ...pos, updatedAt: Date.now() });
}

export function loadHistory(profileId) {
  return readJSON(scopedKey(STORAGE_KEYS.HISTORY, profileId), []);
}

export function saveHistory(history, profileId) {
  writeJSON(scopedKey(STORAGE_KEYS.HISTORY, profileId), history.slice(0, 14));
}

export function loadHighlights(profileId) {
  return readJSON(scopedKey(STORAGE_KEYS.HIGHLIGHTS, profileId), {});
}

export function saveHighlights(highlights, profileId) {
  writeJSON(scopedKey(STORAGE_KEYS.HIGHLIGHTS, profileId), highlights);
}

export function loadBookmarks(profileId) {
  return readJSON(scopedKey(STORAGE_KEYS.BOOKMARKS, profileId), {});
}

export function saveBookmarks(bookmarks, profileId) {
  writeJSON(scopedKey(STORAGE_KEYS.BOOKMARKS, profileId), bookmarks);
}

export function loadNotes(profileId) {
  return readJSON(scopedKey(STORAGE_KEYS.NOTES, profileId), {});
}

export function saveNotes(notes, profileId) {
  writeJSON(scopedKey(STORAGE_KEYS.NOTES, profileId), notes);
}

export function loadReadChapters(profileId) {
  return readJSON(scopedKey(STORAGE_KEYS.READ_CHAPTERS, profileId), {});
}

export function saveReadChapters(readChapters, profileId) {
  writeJSON(scopedKey(STORAGE_KEYS.READ_CHAPTERS, profileId), readChapters);
}

export function exportPersonalBackup(profileId) {
  const pid = profileId || loadActiveProfileId();
  const profiles = loadProfiles();
  const activeProfile = profiles.find((p) => p.id === pid) || profiles[0] || DEFAULT_PROFILE;
  return {
    version: 2,
    translation: '개역개정',
    exportedAt: new Date().toISOString(),
    profile: activeProfile,
    settings: loadSettings(pid),
    lastPosition: loadLastPosition(pid),
    highlights: loadHighlights(pid),
    bookmarks: loadBookmarks(pid),
    notes: loadNotes(pid),
    readChapters: loadReadChapters(pid),
  };
}

/* ---------- Device-Shared API & Gemini Config ---------- */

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

export async function loadChapterInk(chapterKey, profileId) {
  try {
    const db = await openTranslationsDB();
    const key = scopedInkKey(chapterKey, profileId);
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(CHAPTER_INK_STORE, 'readonly');
      const store = tx.objectStore(CHAPTER_INK_STORE);
      const req = store.get(key);
      req.onsuccess = () => resolve(req.result?.strokes || []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function saveChapterInk(chapterKey, strokes, profileId) {
  try {
    const db = await openTranslationsDB();
    const key = scopedInkKey(chapterKey, profileId);
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(CHAPTER_INK_STORE, 'readwrite');
      const store = tx.objectStore(CHAPTER_INK_STORE);
      const req =
        !strokes || strokes.length === 0
          ? store.delete(key)
          : store.put({ chapterKey: key, strokes, updatedAt: Date.now() });
      req.onsuccess = () => resolve(true);
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn('Failed to save chapter ink:', err);
    return false;
  }
}
