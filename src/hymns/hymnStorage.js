/* Profile-scoped Favorites & Recent Hymns persistence (100% offline localStorage). */

function favKey(profileId) {
  return !profileId || profileId === 'default'
    ? 'bible_hymn_favorites_v1'
    : `bible_hymn_favorites_v1__${profileId}`;
}

function recentKey(profileId) {
  return !profileId || profileId === 'default'
    ? 'bible_hymn_recent_v1'
    : `bible_hymn_recent_v1__${profileId}`;
}

export function loadFavoriteHymnIds(profileId = 'default') {
  try {
    const raw = window.localStorage.getItem(favKey(profileId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function toggleFavoriteHymnId(profileId = 'default', hymnId) {
  const prev = loadFavoriteHymnIds(profileId);
  const exists = prev.includes(hymnId);
  const next = exists ? prev.filter((id) => id !== hymnId) : [hymnId, ...prev];
  try {
    window.localStorage.setItem(favKey(profileId), JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export function loadRecentHymnIds(profileId = 'default') {
  try {
    const raw = window.localStorage.getItem(recentKey(profileId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function recordRecentHymnId(profileId = 'default', hymnId) {
  const prev = loadRecentHymnIds(profileId);
  const next = [hymnId, ...prev.filter((id) => id !== hymnId)].slice(0, 20);
  try {
    window.localStorage.setItem(recentKey(profileId), JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}
