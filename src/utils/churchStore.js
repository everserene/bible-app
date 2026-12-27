/* Profile-scoped Church Hub Store (Sermon Records with Bible Jump, Church News, Program Deadlines).
   - Ships with verified default preset: 산호세 새누리교회 (NCBC | Saenuri Church, Mountain View, CA).
   - Supports any custom church per user profile with 100% offline localStorage persistence.
   - Never scrapes copyrighted sermon content; links cleanly to official church channels & Church Center. */

import { getLocalDateKey } from './qtSchedule.js';

export const DEFAULT_CHURCH_ID = 'saenuri-sj';

export const CHURCH_PRESETS = [
  {
    id: 'saenuri-sj',
    name: '산호세 새누리교회',
    englishName: 'NCBC | Saenuri Church',
    pastor: '손경일 담임목사',
    address: '1250 W. Middlefield Rd, Mountain View, CA 94043',
    worshipTimes: '주일 1부 8:00 · 2부 9:30 · 3부 11:30 AM · 청년 1:45 PM · 금요기도회 9:00 PM',
    homepageUrl: 'https://saenuri.churchcenter.com/',
    sermonUrl: 'https://www.youtube.com/@Saenurifamily',
    programsUrl: 'https://saenuri.churchcenter.com/registrations/events',
    newsUrl: 'https://www.ncbc.org/',
  },
];

export const SERVICE_TYPES = [
  '주일예배',
  '금요기도회',
  '새벽기도',
  '수요예배',
  '특별집회',
  '목장·소그룹',
];

export const NEWS_CATEGORIES = ['공지', '예배', '교육·훈련', '선교', '목장·소그룹', '기타'];

export const PROGRAM_CATEGORIES = [
  '제자훈련·양육',
  '수련회·집회',
  '선교·봉사',
  '다음세대',
  '새가족·세미나',
  '기타',
];

export function resolveProfileChurch(profile) {
  const churchId = profile?.churchId || (profile?.church ? 'custom' : DEFAULT_CHURCH_ID);
  const preset = CHURCH_PRESETS.find((c) => c.id === churchId);
  if (preset) {
    return {
      ...preset,
      ...(profile?.churchMeta || {}),
      id: preset.id,
      name: profile?.church?.trim() || preset.name,
    };
  }
  const meta = profile?.churchMeta || {};
  return {
    id: 'custom',
    name: profile?.church?.trim() || '내 출석 교회',
    englishName: meta.englishName || '',
    pastor: meta.pastor || '',
    address: meta.address || '',
    worshipTimes: meta.worshipTimes || '',
    homepageUrl: meta.homepageUrl || '',
    sermonUrl: meta.sermonUrl || '',
    programsUrl: meta.programsUrl || '',
    newsUrl: meta.newsUrl || '',
  };
}

function churchHubStorageKey(profileId) {
  return !profileId || profileId === 'default'
    ? 'bible_church_hub_v1'
    : `bible_church_hub_v1__${profileId}`;
}

function buildInitialHubData(churchId) {
  const today = getLocalDateKey();
  if (churchId === 'saenuri-sj') {
    const plusDays = (n) => {
      const d = new Date();
      d.setDate(d.getDate() + n);
      return getLocalDateKey(d);
    };
    return {
      sermons: [
        {
          id: 'seed_saenuri_sermon_1',
          date: '2026-12-20',
          serviceType: '주일예배',
          title: '작지만 작지 않은! (예시 · 자유롭게 수정/추가하세요)',
          preacher: '손경일 담임목사',
          passageRef: '미가 5:2',
          notes:
            '세상의 기준으로는 작고 보잘것없어 보이는 베들레헴에서 하나님의 구원 역사가 시작되었습니다. 오늘 내 삶의 작은 자리에서도 주님의 시선을 붙잡고 순종하길 기도합니다.',
          videoUrl: 'https://www.youtube.com/@Saenurifamily',
          createdAt: Date.now(),
        },
      ],
      news: [
        {
          id: 'seed_saenuri_news_1',
          date: today,
          category: '예배',
          title: '주일 예배 및 금요 겟세마네 기도회 안내',
          body: '주일 한어부 1부 8:00 AM / 2부 9:30 AM / 3부 11:30 AM / 청년 1:45 PM · 금요 겟세마네 기도회 9:00 PM. 최신 주보와 세부 일정은 Church Center에서 바로 확인하실 수 있습니다.',
          linkUrl: 'https://saenuri.churchcenter.com/',
          pinned: true,
          read: false,
          createdAt: Date.now(),
        },
      ],
      programs: [
        {
          id: 'seed_saenuri_prog_1',
          title: '양육·제자훈련 및 교회 행사 신청 확인 (예시)',
          category: '제자훈련·양육',
          deadlineDate: plusDays(5),
          eventDate: '',
          applyUrl: 'https://saenuri.churchcenter.com/registrations/events',
          note: 'Church Center 행사 신청 페이지에서 현재 접수 중인 훈련·사역·수련회 마감일을 등록해 관리하세요.',
          status: 'planned',
          createdAt: Date.now(),
        },
      ],
    };
  }
  return {
    sermons: [],
    news: [],
    programs: [],
  };
}

export function loadChurchHubData(profileId = 'default', churchId = DEFAULT_CHURCH_ID) {
  try {
    const raw = window.localStorage.getItem(churchHubStorageKey(profileId));
    if (!raw) {
      return {
        ...buildInitialHubData(churchId),
        dismissedIds: [],
        lastSyncedAt: '',
      };
    }
    const parsed = JSON.parse(raw);
    return {
      sermons: Array.isArray(parsed.sermons) ? parsed.sermons : [],
      news: Array.isArray(parsed.news) ? parsed.news : [],
      programs: Array.isArray(parsed.programs) ? parsed.programs : [],
      dismissedIds: Array.isArray(parsed.dismissedIds) ? parsed.dismissedIds : [],
      lastSyncedAt: typeof parsed.lastSyncedAt === 'string' ? parsed.lastSyncedAt : '',
    };
  } catch {
    return {
      ...buildInitialHubData(churchId),
      dismissedIds: [],
      lastSyncedAt: '',
    };
  }
}

export function saveChurchHubData(profileId = 'default', data) {
  try {
    window.localStorage.setItem(
      churchHubStorageKey(profileId),
      JSON.stringify({
        sermons: Array.isArray(data?.sermons) ? data.sermons : [],
        news: Array.isArray(data?.news) ? data.news : [],
        programs: Array.isArray(data?.programs) ? data.programs : [],
        dismissedIds: Array.isArray(data?.dismissedIds) ? data.dismissedIds.slice(-120) : [],
        lastSyncedAt: typeof data?.lastSyncedAt === 'string' ? data.lastSyncedAt : '',
        updatedAt: Date.now(),
      })
    );
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Fetch the auto-synced public church feed JSON published by GitHub Actions
 * (e.g. `./data/church-feed-saenuri-sj.json`). Returns null if church has no auto feed or offline.
 */
export async function fetchChurchAutoFeed(churchId = DEFAULT_CHURCH_ID) {
  if (!churchId || churchId === 'custom') return null;
  const safeId = String(churchId).replace(/[^a-z0-9_-]/gi, '');
  if (!safeId) return null;
  try {
    const res = await fetch(`./data/church-feed-${safeId}.json?t=${Date.now()}`, {
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const json = await res.json();
    if (!json || typeof json !== 'object' || json.offline) return null;
    return json;
  } catch {
    return null;
  }
}

/**
 * Non-destructively merge an auto-synced church feed into the user's local Church Hub data:
 * - Preserves ALL user-created items, user edits (`editedByUser`), sermon notes, program `status`
 *   (`applied`), news `read`/`pinned` flags, and user-deleted feed items (`dismissedIds`).
 * - Automatically retires initial `seed_saenuri_*` placeholders once live synced items arrive.
 */
export function mergeChurchFeedIntoHubData(currentData, feed) {
  const curr = currentData || { sermons: [], news: [], programs: [], dismissedIds: [] };
  if (!feed || typeof feed !== 'object') {
    return { nextData: curr, addedCount: 0, updatedCount: 0 };
  }

  const dismissed = new Set(Array.isArray(curr.dismissedIds) ? curr.dismissedIds : []);
  let addedCount = 0;
  let updatedCount = 0;

  const mergeList = (existingList, incomingList, seedPrefix, preserveUserFields) => {
    const incoming = Array.isArray(incomingList) ? incomingList : [];
    const hasRealIncoming = incoming.length > 0;
    const byId = new Map();

    // Keep user items & existing synced items (drop untouched initial placeholder seeds once real feed loads)
    (Array.isArray(existingList) ? existingList : []).forEach((item) => {
      if (!item?.id) return;
      if (hasRealIncoming && item.id.startsWith(seedPrefix) && !item.editedByUser) {
        return;
      }
      byId.set(item.id, item);
    });

    incoming.forEach((inc) => {
      if (!inc?.id || dismissed.has(inc.id)) return;
      const prev = byId.get(inc.id);
      if (!prev) {
        byId.set(inc.id, { ...inc, autoSynced: true });
        addedCount += 1;
      } else if (!prev.editedByUser) {
        const merged = {
          ...inc,
          ...preserveUserFields(prev, inc),
          autoSynced: true,
        };
        if (JSON.stringify(merged) !== JSON.stringify(prev)) {
          updatedCount += 1;
        }
        byId.set(inc.id, merged);
      } else if (inc.summary && !prev.summary) {
        byId.set(inc.id, { ...prev, summary: inc.summary });
        updatedCount += 1;
      }
    });

    return Array.from(byId.values());
  };

  const nextSermons = mergeList(
    curr.sermons,
    feed.sermons,
    'seed_saenuri_sermon_',
    (prev, inc) => {
      const keepPrevSummary =
        prev.summary &&
        (prev.summary.source === 'user_paste' ||
          prev.summary.source === 'gemini_ai' ||
          prev.summary.source === 'youtube_caption');
      return {
        notes: prev.notes && prev.notes.trim() ? prev.notes : inc.notes || '',
        passageRef: prev.passageRef && prev.passageRef.trim() ? prev.passageRef : inc.passageRef || '',
        summary: inc.summary || (keepPrevSummary ? prev.summary : null),
      };
    }
  );

  const nextPrograms = mergeList(
    curr.programs,
    feed.programs,
    'seed_saenuri_prog_',
    (prev, inc) => ({
      status: prev.status || inc.status || 'planned',
      note: prev.note && prev.note !== inc.note && prev.editedByUser ? prev.note : inc.note || prev.note || '',
    })
  );

  const nextNews = mergeList(
    curr.news,
    feed.news,
    'seed_saenuri_news_',
    (prev, inc) => ({
      read: Boolean(prev.read),
      pinned: typeof prev.pinned === 'boolean' ? prev.pinned : Boolean(inc.pinned),
    })
  );

  const nextData = {
    sermons: nextSermons,
    programs: nextPrograms,
    news: nextNews,
    dismissedIds: Array.from(dismissed),
    lastSyncedAt: feed.syncedAt || new Date().toISOString(),
  };

  return { nextData, addedCount, updatedCount };
}

/**
 * Compute D-Day status for a program registration deadline ("YYYY-MM-DD").
 */
export function getDeadlineMeta(deadlineDateStr) {
  const s = String(deadlineDateStr || '').trim();
  const m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (!m) {
    return { daysLeft: null, label: '기한 미정', urgency: 'normal' };
  }
  const target = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffDays = Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));

  if (diffDays < 0) {
    return { daysLeft: diffDays, label: `마감됨 (${Math.abs(diffDays)}일 지남)`, urgency: 'expired' };
  }
  if (diffDays === 0) {
    return { daysLeft: 0, label: 'D-Day 오늘 마감', urgency: 'urgent' };
  }
  if (diffDays <= 3) {
    return { daysLeft: diffDays, label: `D-${diffDays} 마감 임박`, urgency: 'urgent' };
  }
  if (diffDays <= 7) {
    return { daysLeft: diffDays, label: `D-${diffDays}`, urgency: 'soon' };
  }
  return { daysLeft: diffDays, label: `D-${diffDays}`, urgency: 'normal' };
}

/**
 * Count how many active (not applied/done) programs have deadlines within 7 days.
 */
export function countUrgentProgramDeadlines(programs = []) {
  return programs.filter((p) => {
    if (!p || p.status === 'applied' || p.status === 'done') return false;
    const meta = getDeadlineMeta(p.deadlineDate);
    return meta.daysLeft !== null && meta.daysLeft >= 0 && meta.daysLeft <= 7;
  }).length;
}
