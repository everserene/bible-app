import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  BookOpen,
  Building2,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Clock,
  Download,
  Edit3,
  ExternalLink,
  MapPin,
  NotebookPen,
  Pin,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  Trash2,
  Upload,
  Video,
  X,
} from 'lucide-react';
import { BOOKS_META } from '../data/booksMeta';
import { getLocalDateKey, parsePassageRange } from '../utils/qtSchedule';
import {
  NEWS_CATEGORIES,
  PROGRAM_CATEGORIES,
  SERVICE_TYPES,
  countUrgentProgramDeadlines,
  fetchChurchAutoFeed,
  getDeadlineMeta,
  loadChurchHubData,
  mergeChurchFeedIntoHubData,
  resolveProfileChurch,
  saveChurchHubData,
} from '../utils/churchStore';
import { summarizePastedSermonText } from '../utils/sermonSummary';

function safeExternalUrl(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^https?:\/\//i.test(s)) return s;
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+/i.test(s)) return `https://${s}`;
  return '';
}

function buildYouTubeTimestampUrl(videoHref, timeSec) {
  if (!videoHref || timeSec === null || timeSec === undefined) return videoHref;
  const sec = Math.max(0, Math.floor(Number(timeSec) || 0));
  if (sec <= 0 || !/youtu\.?be/i.test(videoHref)) return videoHref;
  const sep = videoHref.includes('?') ? '&' : '?';
  return `${videoHref}${sep}t=${sec}s`;
}

function getPassagePreview(range, bibleData) {
  if (!range || !bibleData) return '';
  const chapterVerses = bibleData[range.bookId]?.chapters?.[range.chapter - 1];
  if (!Array.isArray(chapterVerses) || chapterVerses.length === 0) return '';
  const startV = Math.max(1, range.startVerse || 1);
  const endV = Math.min(chapterVerses.length, Math.max(startV, range.endVerse || startV));
  const picked = [];
  for (let v = startV; v <= Math.min(endV, startV + 1); v += 1) {
    const raw = String(chapterVerses[v - 1] || '').trim();
    if (raw) picked.push(`${v}절 ${raw}`);
  }
  const joined = picked.join(' ');
  if (!joined) return '';
  return joined.length > 145 ? `${joined.slice(0, 145).trim()}…` : joined;
}

function formatParsedRef(range) {
  if (!range) return '';
  const meta = BOOKS_META[range.bookId];
  if (!meta) return '';
  if (range.startVerse === range.endVerse) {
    return `${meta.name} ${range.chapter}:${range.startVerse}`;
  }
  return `${meta.name} ${range.chapter}:${range.startVerse}-${range.endVerse}`;
}

function makeId(prefix) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function formatSyncTime(isoString) {
  if (!isoString) return '';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function ChurchHubView({
  profile,
  activeProfileId = 'default',
  bibleData = null,
  onJumpToVerse,
  onOpenProfile,
  onNotify,
  onUrgentCountChange,
}) {
  const church = useMemo(() => resolveProfileChurch(profile), [profile]);
  const [hubData, setHubData] = useState(() => loadChurchHubData(activeProfileId, church.id));
  const [subTab, setSubTab] = useState('sermons'); // 'sermons' | 'programs' | 'news'

  // Quick passage jump state
  const [jumpInput, setJumpInput] = useState('');

  // Sermon search & form
  const [sermonQuery, setSermonQuery] = useState('');
  const [sermonFormOpen, setSermonFormOpen] = useState(false);
  const [editingSermonId, setEditingSermonId] = useState('');
  const [sermonDraft, setSermonDraft] = useState(() => ({
    date: getLocalDateKey(),
    serviceType: '주일예배',
    title: '',
    preacher: church.pastor || '',
    passageRef: '',
    notes: '',
    videoUrl: church.sermonUrl || '',
  }));

  // Program filter & form
  const [programFilter, setProgramFilter] = useState('all'); // 'all' | 'planned' | 'applied'
  const [programFormOpen, setProgramFormOpen] = useState(false);
  const [editingProgramId, setEditingProgramId] = useState('');
  const [programDraft, setProgramDraft] = useState(() => ({
    title: '',
    category: PROGRAM_CATEGORIES[0],
    deadlineDate: '',
    eventDate: '',
    applyUrl: church.programsUrl || '',
    note: '',
    status: 'planned',
  }));

  // News filter & form
  const [newsCategory, setNewsCategory] = useState('전체');
  const [newsFormOpen, setNewsFormOpen] = useState(false);
  const [editingNewsId, setEditingNewsId] = useState('');
  const [newsDraft, setNewsDraft] = useState(() => ({
    date: getLocalDateKey(),
    category: '공지',
    title: '',
    body: '',
    linkUrl: church.homepageUrl || '',
    pinned: false,
  }));

  const importInputRef = useRef(null);
  const programsSectionRef = useRef(null);
  const highlightTimerRef = useRef(null);
  const hubDataRef = useRef(hubData);
  const mountedRef = useRef(true);
  const [highlightedProgramId, setHighlightedProgramId] = useState('');
  const [scrollToProgramNonce, setScrollToProgramNonce] = useState(0);
  const [syncingFeed, setSyncingFeed] = useState(false);

  const hasAutoFeed = church.id !== 'custom';

  useEffect(() => {
    hubDataRef.current = hubData;
  }, [hubData]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const commitHubData = useCallback(
    (updater) => {
      setHubData((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        hubDataRef.current = next;
        saveChurchHubData(activeProfileId, next);
        onUrgentCountChange?.(countUrgentProgramDeadlines(next.programs));
        return next;
      });
    },
    [activeProfileId, onUrgentCountChange]
  );

  const applyAutoFeedResult = useCallback(
    (feed, manual) => {
      if (!feed) {
        if (manual) {
          onNotify?.('오프라인 상태이거나 교회 소식 피드를 불러오지 못했습니다.');
        }
        return;
      }
      const { addedCount, updatedCount } = mergeChurchFeedIntoHubData(hubDataRef.current, feed);
      commitHubData((prev) => mergeChurchFeedIntoHubData(prev, feed).nextData);
      if (manual) {
        if (addedCount > 0 || updatedCount > 0) {
          const parts = [];
          if (addedCount > 0) parts.push(`신규 ${addedCount}건`);
          if (updatedCount > 0) parts.push(`갱신 ${updatedCount}건`);
          onNotify?.(`최신 교회 소식·프로그램·설교를 동기화했습니다 (${parts.join(', ')}).`);
        } else {
          onNotify?.('이미 최신 교회 소식·설교 상태입니다.');
        }
      } else if (addedCount > 0) {
        onNotify?.(`새 교회 소식·설교 ${addedCount}건을 자동으로 업데이트했습니다.`);
      }
    },
    [commitHubData, onNotify]
  );

  const handleManualSyncFeed = useCallback(async () => {
    if (!hasAutoFeed) {
      onNotify?.('직접 입력한 교회는 자동 소식 동기화를 지원하지 않습니다.');
      return;
    }
    setSyncingFeed(true);
    try {
      const feed = await fetchChurchAutoFeed(church.id);
      if (!mountedRef.current) return;
      applyAutoFeedResult(feed, true);
    } finally {
      if (mountedRef.current) {
        setSyncingFeed(false);
      }
    }
  }, [applyAutoFeedResult, church.id, hasAutoFeed, onNotify]);

  useEffect(() => {
    if (!hasAutoFeed) return undefined;
    let cancelled = false;
    fetchChurchAutoFeed(church.id).then((feed) => {
      if (cancelled || !mountedRef.current) return;
      applyAutoFeedResult(feed, false);
    });
    return () => {
      cancelled = true;
    };
  }, [applyAutoFeedResult, church.id, hasAutoFeed]);

  // Parsed live preview for Quick Jump & Sermon Draft
  const parsedQuickJump = useMemo(
    () => parsePassageRange(jumpInput, bibleData),
    [jumpInput, bibleData]
  );
  const parsedSermonDraftRef = useMemo(
    () => parsePassageRange(sermonDraft.passageRef, bibleData),
    [sermonDraft.passageRef, bibleData]
  );

  // Urgent program deadlines summary (<= 7 days, not applied)
  const urgentPrograms = useMemo(() => {
    return hubData.programs
      .map((p) => ({ ...p, meta: getDeadlineMeta(p.deadlineDate) }))
      .filter(
        (p) =>
          p.status !== 'applied' &&
          p.status !== 'done' &&
          p.meta.daysLeft !== null &&
          p.meta.daysLeft >= 0 &&
          p.meta.daysLeft <= 7
      )
      .sort((a, b) => a.meta.daysLeft - b.meta.daysLeft);
  }, [hubData.programs]);

  const handleInspectUrgentPrograms = () => {
    const firstUrgentId = urgentPrograms[0]?.id || '';
    setSubTab('programs');
    setProgramFilter('all');
    setHighlightedProgramId(firstUrgentId);
    setScrollToProgramNonce((n) => n + 1);
    if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
    highlightTimerRef.current = setTimeout(() => {
      setHighlightedProgramId('');
    }, 2200);
  };

  useEffect(() => {
    if (scrollToProgramNonce === 0 || subTab !== 'programs') return undefined;
    const rafId = requestAnimationFrame(() => {
      const targetEl =
        (highlightedProgramId &&
          document.getElementById(`church-program-card-${highlightedProgramId}`)) ||
        programsSectionRef.current;
      if (targetEl && typeof targetEl.scrollIntoView === 'function') {
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    });
    return () => cancelAnimationFrame(rafId);
  }, [scrollToProgramNonce, subTab, highlightedProgramId]);

  useEffect(
    () => () => {
      if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
    },
    []
  );

  // Recent quick-jump sermon passage chips
  const recentSermonChips = useMemo(() => {
    const seen = new Set();
    const list = [];
    const sorted = [...hubData.sermons].sort((a, b) =>
      String(b.date || '').localeCompare(String(a.date || ''))
    );
    for (const s of sorted) {
      const range = parsePassageRange(s.passageRef, bibleData);
      if (!range) continue;
      const key = `${range.bookId}:${range.chapter}:${range.startVerse}`;
      if (seen.has(key)) continue;
      seen.add(key);
      list.push({
        id: s.id,
        label: formatParsedRef(range),
        title: s.title,
        range,
      });
      if (list.length >= 4) break;
    }
    return list;
  }, [hubData.sermons, bibleData]);

  const [summaryExpandedMap, setSummaryExpandedMap] = useState({});
  const [pasteSummaryTargetId, setPasteSummaryTargetId] = useState('');
  const [pasteSummaryInput, setPasteSummaryInput] = useState('');

  const handleGeneratePastedSummary = (sermon) => {
    const sum = summarizePastedSermonText(pasteSummaryInput, {
      title: sermon.title,
      passageRef: sermon.passageRef,
    });
    if (!sum || !sum.points?.length) {
      onNotify?.('요약할 설교 자막이나 메모를 조금 더 입력해 주세요 (20자 이상).');
      return;
    }
    commitHubData((prev) => ({
      ...prev,
      sermons: prev.sermons.map((s) => (s.id === sermon.id ? { ...s, summary: sum } : s)),
    }));
    setSummaryExpandedMap((prev) => ({ ...prev, [sermon.id]: true }));
    setPasteSummaryTargetId('');
    setPasteSummaryInput('');
    onNotify?.(`설교 핵심 요약 ${sum.points.length}개 포인트를 정리했습니다.`);
  };

  // Filtered & sorted sermons
  const filteredSermons = useMemo(() => {
    const q = sermonQuery.trim().toLowerCase();
    return [...hubData.sermons]
      .filter((s) => {
        if (!q) return true;
        const summaryText = Array.isArray(s.summary?.points)
          ? s.summary.points.map((p) => p.text || '').join(' ')
          : '';
        const summaryKws = Array.isArray(s.summary?.keywords)
          ? s.summary.keywords.join(' ')
          : '';
        return (
          String(s.title || '').toLowerCase().includes(q) ||
          String(s.passageRef || '').toLowerCase().includes(q) ||
          String(s.preacher || '').toLowerCase().includes(q) ||
          String(s.notes || '').toLowerCase().includes(q) ||
          String(s.serviceType || '').toLowerCase().includes(q) ||
          summaryText.toLowerCase().includes(q) ||
          summaryKws.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const cmp = String(b.date || '').localeCompare(String(a.date || ''));
        if (cmp !== 0) return cmp;
        return (b.createdAt || 0) - (a.createdAt || 0);
      });
  }, [hubData.sermons, sermonQuery]);

  // Filtered & sorted programs
  const sortedPrograms = useMemo(() => {
    return hubData.programs
      .filter((p) => {
        if (programFilter === 'planned') return p.status !== 'applied' && p.status !== 'done';
        if (programFilter === 'applied') return p.status === 'applied' || p.status === 'done';
        return true;
      })
      .map((p) => ({ ...p, meta: getDeadlineMeta(p.deadlineDate) }))
      .sort((a, b) => {
        const aDone = a.status === 'applied' || a.status === 'done';
        const bDone = b.status === 'applied' || b.status === 'done';
        if (aDone !== bDone) return aDone ? 1 : -1;

        const aExp = a.meta.urgency === 'expired';
        const bExp = b.meta.urgency === 'expired';
        if (aExp !== bExp) return aExp ? 1 : -1;

        const aDays = a.meta.daysLeft === null ? 99999 : a.meta.daysLeft;
        const bDays = b.meta.daysLeft === null ? 99999 : b.meta.daysLeft;
        if (aDays !== bDays) return aDays - bDays;
        return (b.createdAt || 0) - (a.createdAt || 0);
      });
  }, [hubData.programs, programFilter]);

  // Filtered & sorted news
  const filteredNews = useMemo(() => {
    return [...hubData.news]
      .filter((n) => newsCategory === '전체' || n.category === newsCategory)
      .sort((a, b) => {
        if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
        const cmp = String(b.date || '').localeCompare(String(a.date || ''));
        if (cmp !== 0) return cmp;
        return (b.createdAt || 0) - (a.createdAt || 0);
      });
  }, [hubData.news, newsCategory]);

  const unreadNewsCount = useMemo(
    () => hubData.news.filter((n) => !n.read).length,
    [hubData.news]
  );

  // Handlers
  const handleJumpToParsed = (range, labelFallback = '') => {
    if (!range) {
      onNotify?.('본문 형식을 확인해 주세요. 예: 미가 5:2, 고후 10:12-18');
      return;
    }
    onJumpToVerse?.(range.bookId, range.chapter, range.startVerse);
    onNotify?.(`${formatParsedRef(range) || labelFallback} 말씀으로 이동했습니다.`);
  };

  const handleQuickJumpSubmit = (e) => {
    e.preventDefault();
    if (!parsedQuickJump) {
      onNotify?.('성경 구절을 인식하지 못했습니다. 예: 미가 5:2, 요 3:16');
      return;
    }
    handleJumpToParsed(parsedQuickJump);
  };

  // Sermon CRUD
  const openNewSermonForm = () => {
    setEditingSermonId('');
    setSermonDraft({
      date: getLocalDateKey(),
      serviceType: '주일예배',
      title: '',
      preacher: church.pastor || '',
      passageRef: jumpInput.trim() || '',
      notes: '',
      videoUrl: church.sermonUrl || '',
    });
    setSermonFormOpen(true);
  };

  const openEditSermon = (item) => {
    setEditingSermonId(item.id);
    setSermonDraft({
      date: item.date || getLocalDateKey(),
      serviceType: item.serviceType || '주일예배',
      title: item.title || '',
      preacher: item.preacher || '',
      passageRef: item.passageRef || '',
      notes: item.notes || '',
      videoUrl: item.videoUrl || '',
    });
    setSermonFormOpen(true);
  };

  const handleSaveSermon = (e) => {
    e.preventDefault();
    const title = sermonDraft.title.trim();
    const passageRef = sermonDraft.passageRef.trim();
    if (!title && !passageRef) {
      onNotify?.('설교 제목 또는 본문 구절을 입력해 주세요.');
      return;
    }
    const record = {
      id: editingSermonId || makeId('sermon'),
      date: sermonDraft.date || getLocalDateKey(),
      serviceType: sermonDraft.serviceType || '주일예배',
      title: title || `${passageRef} 설교 말씀`,
      preacher: sermonDraft.preacher.trim(),
      passageRef,
      notes: sermonDraft.notes.trim(),
      videoUrl: safeExternalUrl(sermonDraft.videoUrl),
      createdAt: Date.now(),
    };
    commitHubData((prev) => ({
      ...prev,
      sermons: editingSermonId
        ? prev.sermons.map((s) =>
            s.id === editingSermonId
              ? { ...s, ...record, createdAt: s.createdAt || record.createdAt, editedByUser: true }
              : s
          )
        : [record, ...prev.sermons],
    }));
    setSermonFormOpen(false);
    setEditingSermonId('');
    onNotify?.(editingSermonId ? '설교 말씀 기록을 수정했습니다.' : '새 설교 말씀 기록을 저장했습니다.');
  };

  const handleDeleteSermon = (id) => {
    commitHubData((prev) => {
      const target = prev.sermons.find((s) => s.id === id);
      const shouldDismiss = target?.autoSynced || String(id).startsWith('auto_');
      const nextDismissed = shouldDismiss
        ? Array.from(new Set([...(prev.dismissedIds || []), id]))
        : prev.dismissedIds || [];
      return {
        ...prev,
        sermons: prev.sermons.filter((s) => s.id !== id),
        dismissedIds: nextDismissed,
      };
    });
    onNotify?.('설교 기록을 삭제했습니다.');
  };

  // Program CRUD
  const openNewProgramForm = () => {
    setEditingProgramId('');
    setProgramDraft({
      title: '',
      category: PROGRAM_CATEGORIES[0],
      deadlineDate: '',
      eventDate: '',
      applyUrl: church.programsUrl || '',
      note: '',
      status: 'planned',
    });
    setProgramFormOpen(true);
  };

  const openEditProgram = (item) => {
    setEditingProgramId(item.id);
    setProgramDraft({
      title: item.title || '',
      category: item.category || PROGRAM_CATEGORIES[0],
      deadlineDate: item.deadlineDate || '',
      eventDate: item.eventDate || '',
      applyUrl: item.applyUrl || '',
      note: item.note || '',
      status: item.status || 'planned',
    });
    setProgramFormOpen(true);
  };

  const handleSaveProgram = (e) => {
    e.preventDefault();
    const title = programDraft.title.trim();
    if (!title) {
      onNotify?.('프로그램 이름을 입력해 주세요.');
      return;
    }
    const record = {
      id: editingProgramId || makeId('prog'),
      title,
      category: programDraft.category || PROGRAM_CATEGORIES[0],
      deadlineDate: programDraft.deadlineDate.trim(),
      eventDate: programDraft.eventDate.trim(),
      applyUrl: safeExternalUrl(programDraft.applyUrl),
      note: programDraft.note.trim(),
      status: programDraft.status || 'planned',
      createdAt: Date.now(),
    };
    commitHubData((prev) => ({
      ...prev,
      programs: editingProgramId
        ? prev.programs.map((p) =>
            p.id === editingProgramId
              ? { ...p, ...record, createdAt: p.createdAt || record.createdAt, editedByUser: true }
              : p
          )
        : [record, ...prev.programs],
    }));
    setProgramFormOpen(false);
    setEditingProgramId('');
    onNotify?.(editingProgramId ? '프로그램 정보를 수정했습니다.' : '프로그램 신청 기한을 등록했습니다.');
  };

  const handleToggleProgramStatus = (id) => {
    commitHubData((prev) => ({
      ...prev,
      programs: prev.programs.map((p) => {
        if (p.id !== id) return p;
        const nextStatus = p.status === 'applied' ? 'planned' : 'applied';
        return { ...p, status: nextStatus };
      }),
    }));
  };

  const handleDeleteProgram = (id) => {
    commitHubData((prev) => {
      const target = prev.programs.find((p) => p.id === id);
      const shouldDismiss = target?.autoSynced || String(id).startsWith('auto_');
      const nextDismissed = shouldDismiss
        ? Array.from(new Set([...(prev.dismissedIds || []), id]))
        : prev.dismissedIds || [];
      return {
        ...prev,
        programs: prev.programs.filter((p) => p.id !== id),
        dismissedIds: nextDismissed,
      };
    });
    onNotify?.('프로그램 항목을 삭제했습니다.');
  };

  // News CRUD
  const openNewNewsForm = () => {
    setEditingNewsId('');
    setNewsDraft({
      date: getLocalDateKey(),
      category: '공지',
      title: '',
      body: '',
      linkUrl: church.homepageUrl || '',
      pinned: false,
    });
    setNewsFormOpen(true);
  };

  const openEditNews = (item) => {
    setEditingNewsId(item.id);
    setNewsDraft({
      date: item.date || getLocalDateKey(),
      category: item.category || '공지',
      title: item.title || '',
      body: item.body || '',
      linkUrl: item.linkUrl || '',
      pinned: Boolean(item.pinned),
    });
    setNewsFormOpen(true);
  };

  const handleSaveNews = (e) => {
    e.preventDefault();
    const title = newsDraft.title.trim();
    if (!title) {
      onNotify?.('소식 제목을 입력해 주세요.');
      return;
    }
    const record = {
      id: editingNewsId || makeId('news'),
      date: newsDraft.date || getLocalDateKey(),
      category: newsDraft.category || '공지',
      title,
      body: newsDraft.body.trim(),
      linkUrl: safeExternalUrl(newsDraft.linkUrl),
      pinned: Boolean(newsDraft.pinned),
      read: false,
      createdAt: Date.now(),
    };
    commitHubData((prev) => ({
      ...prev,
      news: editingNewsId
        ? prev.news.map((n) =>
            n.id === editingNewsId
              ? { ...n, ...record, read: n.read, createdAt: n.createdAt || record.createdAt, editedByUser: true }
              : n
          )
        : [record, ...prev.news],
    }));
    setNewsFormOpen(false);
    setEditingNewsId('');
    onNotify?.(editingNewsId ? '교회 소식을 수정했습니다.' : '새 교회 소식을 등록했습니다.');
  };

  const handleToggleNewsPin = (id) => {
    commitHubData((prev) => ({
      ...prev,
      news: prev.news.map((n) => (n.id === id ? { ...n, pinned: !n.pinned } : n)),
    }));
  };

  const handleToggleNewsRead = (id) => {
    commitHubData((prev) => ({
      ...prev,
      news: prev.news.map((n) => (n.id === id ? { ...n, read: !n.read } : n)),
    }));
  };

  const handleDeleteNews = (id) => {
    commitHubData((prev) => {
      const target = prev.news.find((n) => n.id === id);
      const shouldDismiss = target?.autoSynced || String(id).startsWith('auto_');
      const nextDismissed = shouldDismiss
        ? Array.from(new Set([...(prev.dismissedIds || []), id]))
        : prev.dismissedIds || [];
      return {
        ...prev,
        news: prev.news.filter((n) => n.id !== id),
        dismissedIds: nextDismissed,
      };
    });
    onNotify?.('교회 소식을 삭제했습니다.');
  };

  // JSON Export / Import
  const handleExportChurchJson = () => {
    try {
      const payload = {
        format: 'bible-app-church-hub-v1',
        exportedAt: new Date().toISOString(),
        church: {
          id: church.id,
          name: church.name,
        },
        data: hubData,
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const safeName = (church.name || '교회').replace(/[\\/:*?"<>|\s]+/g, '_');
      a.href = url;
      a.download = `${safeName}_말씀소식백업_${getLocalDateKey()}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      onNotify?.('내 교회 말씀·소식·프로그램 백업(JSON)을 저장했습니다.');
    } catch {
      onNotify?.('백업 파일을 만들지 못했습니다.');
    }
  };

  const handleImportChurchJson = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const src = parsed?.data || parsed;
      if (!src || typeof src !== 'object') {
        throw new Error('올바른 JSON 백업 파일이 아닙니다.');
      }
      const nextSermons = Array.isArray(src.sermons) ? src.sermons : [];
      const nextNews = Array.isArray(src.news) ? src.news : [];
      const nextPrograms = Array.isArray(src.programs) ? src.programs : [];
      if (nextSermons.length === 0 && nextNews.length === 0 && nextPrograms.length === 0) {
        throw new Error('가져올 설교·소식·프로그램 항목이 없습니다.');
      }
      commitHubData((prev) => {
        const mergeById = (existing, incoming) => {
          const map = new Map();
          existing.forEach((item) => map.set(item.id, item));
          incoming.forEach((item) => {
            if (item && typeof item === 'object') {
              const id = item.id || makeId('imp');
              map.set(id, { ...item, id });
            }
          });
          return Array.from(map.values());
        };
        return {
          ...prev,
          sermons: mergeById(prev.sermons, nextSermons),
          news: mergeById(prev.news, nextNews),
          programs: mergeById(prev.programs, nextPrograms),
        };
      });
      onNotify?.(
        `백업을 불러왔습니다. (설교 ${nextSermons.length} · 프로그램 ${nextPrograms.length} · 소식 ${nextNews.length})`
      );
    } catch (err) {
      onNotify?.(err?.message || '백업 JSON 파일을 읽지 못했습니다.');
    }
  };

  // Official quick links for the registered church
  const officialLinks = useMemo(() => {
    const links = [];
    const home = safeExternalUrl(church.homepageUrl);
    const sermon = safeExternalUrl(church.sermonUrl);
    const programs = safeExternalUrl(church.programsUrl);
    const news = safeExternalUrl(church.newsUrl);
    if (home) {
      links.push({
        id: 'home',
        label: church.id === 'saenuri-sj' ? 'Church Center' : '교회 홈페이지',
        url: home,
        icon: Building2,
      });
    }
    if (sermon) {
      links.push({
        id: 'sermon',
        label: church.id === 'saenuri-sj' ? '설교 유튜브' : '설교 영상',
        url: sermon,
        icon: Video,
      });
    }
    if (programs) {
      links.push({
        id: 'programs',
        label: '프로그램 신청',
        url: programs,
        icon: CalendarClock,
      });
    }
    if (news && news !== home) {
      links.push({
        id: 'news',
        label: church.id === 'saenuri-sj' ? '교회 홈페이지 (NCBC)' : '교회 소식',
        url: news,
        icon: Bell,
      });
    }
    return links;
  }, [church]);

  return (
    <div className="panel-container church-hub">
      {/* Registered Church Hero Card */}
      <section className="church-hero-card" aria-label="등록된 출석 교회 정보">
        <div className="church-hero-top">
          <div className="church-hero-title-wrap">
            <div className="church-hero-badge">
              <Building2 size={13} />
              <span>프로필 등록 교회</span>
            </div>
            <h2 className="church-hero-name">
              {church.name}
              {church.englishName ? (
                <span className="church-hero-en">{church.englishName}</span>
              ) : null}
            </h2>
            {(church.pastor || church.address) && (
              <div className="church-hero-meta">
                {church.pastor && <span>{church.pastor}</span>}
                {church.pastor && church.address && <span aria-hidden="true">·</span>}
                {church.address && (
                  <span className="church-hero-address">
                    <MapPin size={12} />
                    {church.address}
                  </span>
                )}
              </div>
            )}
            {church.worshipTimes && (
              <div className="church-hero-worship">
                <Clock size={12} style={{ flexShrink: 0, marginTop: 2 }} />
                <span>{church.worshipTimes}</span>
              </div>
            )}
            {hasAutoFeed && (
              <div className="church-sync-status">
                <RefreshCw size={11} className={syncingFeed ? 'spin' : ''} style={{ flexShrink: 0 }} />
                <span>
                  {hubData.lastSyncedAt
                    ? `자동 업데이트 · 마지막 갱신 ${formatSyncTime(hubData.lastSyncedAt)}`
                    : '자동 업데이트 지원 · 매일 2회 최신 설교·소식·프로그램 반영'}
                </span>
              </div>
            )}
          </div>

          <div className="church-hero-actions">
            {hasAutoFeed && (
              <button
                id="church-sync-feed-btn"
                type="button"
                className="church-ghost-btn"
                onClick={handleManualSyncFeed}
                disabled={syncingFeed}
                title="교회 최신 설교·프로그램·소식을 지금 다시 불러옵니다"
              >
                <RefreshCw size={14} className={syncingFeed ? 'spin' : ''} />
                <span>{syncingFeed ? '동기화 중...' : '소식 동기화'}</span>
              </button>
            )}
            <button
              id="church-change-profile-btn"
              type="button"
              className="church-ghost-btn"
              onClick={onOpenProfile}
              title="프로필에서 출석 교회를 변경하거나 직접 입력합니다"
            >
              <Settings size={14} />
              <span>교회 변경</span>
            </button>
            <button
              type="button"
              className="church-ghost-btn"
              onClick={handleExportChurchJson}
              title="설교 기록·소식·프로그램 백업 내보내기"
            >
              <Download size={14} />
              <span>백업</span>
            </button>
            <button
              type="button"
              className="church-ghost-btn"
              onClick={() => importInputRef.current?.click()}
              title="JSON 백업 불러오기"
            >
              <Upload size={14} />
              <span>불러오기</span>
            </button>
            <input
              ref={importInputRef}
              type="file"
              accept="application/json,.json"
              style={{ display: 'none' }}
              onChange={handleImportChurchJson}
            />
          </div>
        </div>

        {officialLinks.length > 0 && (
          <div className="church-official-links">
            {officialLinks.map((lnk) => {
              const Icon = lnk.icon;
              return (
                <a
                  key={lnk.id}
                  href={lnk.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="church-link-chip"
                >
                  <Icon size={13} />
                  <span>{lnk.label}</span>
                  <ExternalLink size={11} style={{ opacity: 0.7 }} />
                </a>
              );
            })}
          </div>
        )}
      </section>

      {/* Urgent Deadlines Banner */}
      {urgentPrograms.length > 0 && (
        <div className="church-urgent-banner" role="alert">
          <div className="church-urgent-text">
            <AlertTriangle size={16} style={{ flexShrink: 0 }} />
            <span>
              <strong>신청 마감 임박 {urgentPrograms.length}건</strong> ·{' '}
              {urgentPrograms[0].title} ({urgentPrograms[0].meta.label})
            </span>
          </div>
          <button
            id="church-urgent-inspect-btn"
            type="button"
            className="church-urgent-btn"
            onClick={handleInspectUrgentPrograms}
          >
            확인하기
          </button>
        </div>
      )}

      {/* Quick Sermon Passage Jump */}
      <section className="church-jump-card" aria-label="설교 말씀 본문 바로가기">
        <div className="church-jump-header">
          <div className="church-jump-title">
            <BookOpen size={16} style={{ color: 'var(--accent)' }} />
            <strong>설교 말씀 구절 바로가기</strong>
          </div>
          <span className="church-jump-hint">예: 미가 5:2, 고후 10:12-18, 요 3:16</span>
        </div>

        <form className="church-jump-form" onSubmit={handleQuickJumpSubmit}>
          <input
            id="church-passage-jump-input"
            type="text"
            className="text-input church-jump-input"
            placeholder="오늘 설교 본문을 입력하세요 (예: 미가 5:2)"
            value={jumpInput}
            onChange={(e) => setJumpInput(e.target.value)}
          />
          <button
            id="church-passage-jump-btn"
            type="submit"
            className="church-primary-btn"
            disabled={!parsedQuickJump}
          >
            <span>{parsedQuickJump ? `${formatParsedRef(parsedQuickJump)} 열기` : '본문 이동'}</span>
            <ArrowRight size={15} />
          </button>
        </form>

        {recentSermonChips.length > 0 && (
          <div className="church-recent-chips">
            <span className="church-recent-label">최근 설교 본문</span>
            {recentSermonChips.map((chip) => (
              <button
                key={chip.id}
                type="button"
                className="church-passage-chip"
                onClick={() => handleJumpToParsed(chip.range, chip.label)}
                title={chip.title ? `${chip.title} (${chip.label})` : chip.label}
              >
                <BookOpen size={12} />
                <span>{chip.label}</span>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Sub-tabs */}
      <div className="church-subtabs" role="tablist" aria-label="내 교회 관리 메뉴">
        <button
          id="church-tab-sermons"
          type="button"
          role="tab"
          aria-selected={subTab === 'sermons'}
          className={`church-subtab ${subTab === 'sermons' ? 'active' : ''}`}
          onClick={() => setSubTab('sermons')}
        >
          <NotebookPen size={15} />
          <span>설교 · 말씀기록</span>
          <span className="church-tab-count">{hubData.sermons.length}</span>
        </button>

        <button
          id="church-tab-programs"
          type="button"
          role="tab"
          aria-selected={subTab === 'programs'}
          className={`church-subtab ${subTab === 'programs' ? 'active' : ''}`}
          onClick={() => setSubTab('programs')}
        >
          <CalendarClock size={15} />
          <span>프로그램 신청기한</span>
          <span className={`church-tab-count ${urgentPrograms.length > 0 ? 'urgent' : ''}`}>
            {urgentPrograms.length > 0 ? `임박 ${urgentPrograms.length}` : hubData.programs.length}
          </span>
        </button>

        <button
          id="church-tab-news"
          type="button"
          role="tab"
          aria-selected={subTab === 'news'}
          className={`church-subtab ${subTab === 'news' ? 'active' : ''}`}
          onClick={() => setSubTab('news')}
        >
          <Bell size={15} />
          <span>교회 소식</span>
          <span className="church-tab-count">
            {unreadNewsCount > 0 ? unreadNewsCount : hubData.news.length}
          </span>
        </button>
      </div>

      {/* TAB 1: SERMONS & WORD NOTES */}
      {subTab === 'sermons' && (
        <section className="church-section" aria-label="설교 말씀 기록">
          <div className="church-toolbar">
            <div className="church-search-box">
              <Search size={15} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
              <input
                type="text"
                className="church-search-input"
                placeholder="설교 제목, 본문, 설교자, 메모 검색..."
                value={sermonQuery}
                onChange={(e) => setSermonQuery(e.target.value)}
              />
              {sermonQuery && (
                <button
                  type="button"
                  className="church-clear-btn"
                  aria-label="검색어 지우기"
                  onClick={() => setSermonQuery('')}
                >
                  <X size={14} />
                </button>
              )}
            </div>

            <button
              id="church-add-sermon-btn"
              type="button"
              className="church-primary-btn"
              onClick={openNewSermonForm}
            >
              <Plus size={15} />
              <span>설교 기록 추가</span>
            </button>
          </div>

          {sermonFormOpen && (
            <form className="church-form-card" onSubmit={handleSaveSermon}>
              <div className="church-form-header">
                <strong>{editingSermonId ? '설교 말씀 기록 수정' : '새 설교 말씀 기록'}</strong>
                <button
                  type="button"
                  className="church-icon-btn"
                  aria-label="입력 창 닫기"
                  onClick={() => {
                    setSermonFormOpen(false);
                    setEditingSermonId('');
                  }}
                >
                  <X size={16} />
                </button>
              </div>

              <div className="church-form-grid-3">
                <label className="church-field">
                  <span>예배 날짜</span>
                  <input
                    type="date"
                    className="text-input"
                    value={sermonDraft.date}
                    onChange={(e) => setSermonDraft((p) => ({ ...p, date: e.target.value }))}
                  />
                </label>
                <label className="church-field">
                  <span>예배 구분</span>
                  <select
                    className="text-input"
                    value={sermonDraft.serviceType}
                    onChange={(e) =>
                      setSermonDraft((p) => ({ ...p, serviceType: e.target.value }))
                    }
                  >
                    {SERVICE_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="church-field">
                  <span>설교자</span>
                  <input
                    type="text"
                    className="text-input"
                    placeholder="예: 손경일 담임목사"
                    value={sermonDraft.preacher}
                    onChange={(e) => setSermonDraft((p) => ({ ...p, preacher: e.target.value }))}
                  />
                </label>
              </div>

              <div className="church-form-grid-2">
                <label className="church-field">
                  <span>설교 제목</span>
                  <input
                    type="text"
                    className="text-input"
                    placeholder="예: 작지만 작지 않은!"
                    value={sermonDraft.title}
                    onChange={(e) => setSermonDraft((p) => ({ ...p, title: e.target.value }))}
                  />
                </label>
                <label className="church-field">
                  <span>
                    성경 본문{' '}
                    {parsedSermonDraftRef ? (
                      <em className="church-parse-ok">
                        · {formatParsedRef(parsedSermonDraftRef)} 바로가기 연결됨
                      </em>
                    ) : sermonDraft.passageRef.trim() ? (
                      <em className="church-parse-warn">· 예: 미가 5:2, 요 3:16</em>
                    ) : null}
                  </span>
                  <input
                    type="text"
                    className="text-input"
                    placeholder="예: 미가 5:2, 고후 10:12-18"
                    value={sermonDraft.passageRef}
                    onChange={(e) => setSermonDraft((p) => ({ ...p, passageRef: e.target.value }))}
                  />
                </label>
              </div>

              <label className="church-field">
                <span>설교 영상 · 오디오 링크 (선택)</span>
                <input
                  type="url"
                  className="text-input"
                  placeholder="https://www.youtube.com/..."
                  value={sermonDraft.videoUrl}
                  onChange={(e) => setSermonDraft((p) => ({ ...p, videoUrl: e.target.value }))}
                />
              </label>

              <label className="church-field">
                <span>말씀 기록 · 받은 은혜 · 삶 적용</span>
                <textarea
                  className="text-input church-textarea"
                  rows={4}
                  placeholder="설교 요약, 마음에 남은 구절, 한 주간 실천할 적용점을 자유롭게 기록하세요."
                  value={sermonDraft.notes}
                  onChange={(e) => setSermonDraft((p) => ({ ...p, notes: e.target.value }))}
                />
              </label>

              <div className="church-form-footer">
                <button
                  type="button"
                  className="church-ghost-btn"
                  onClick={() => {
                    setSermonFormOpen(false);
                    setEditingSermonId('');
                  }}
                >
                  취소
                </button>
                <button type="submit" className="church-primary-btn">
                  <Check size={15} />
                  <span>{editingSermonId ? '수정 저장' : '기록 저장'}</span>
                </button>
              </div>
            </form>
          )}

          {filteredSermons.length === 0 ? (
            <div className="church-empty-state">
              <NotebookPen size={26} style={{ opacity: 0.45 }} />
              <p>
                {sermonQuery
                  ? `"${sermonQuery}"에 해당하는 설교 기록이 없습니다.`
                  : '아직 저장된 설교 말씀 기록이 없습니다. 주일 예배 본문과 은혜를 기록해 보세요.'}
              </p>
            </div>
          ) : (
            <div className="church-card-list">
              {filteredSermons.map((item, idx) => {
                const parsedRef = parsePassageRange(item.passageRef, bibleData);
                const videoHref = safeExternalUrl(item.videoUrl);
                const versePreview = getPassagePreview(parsedRef, bibleData);
                const summaryPoints = Array.isArray(item.summary?.points)
                  ? item.summary.points
                  : [];
                const summaryKeywords = Array.isArray(item.summary?.keywords)
                  ? item.summary.keywords
                  : [];
                const isSummaryOpen =
                  summaryExpandedMap[item.id] !== undefined
                    ? Boolean(summaryExpandedMap[item.id])
                    : idx < 2;
                return (
                  <article key={item.id} className="church-item-card">
                    <div className="church-item-top">
                      <div className="church-item-badges">
                        <span className="church-pill accent">{item.serviceType || '주일예배'}</span>
                        {item.autoSynced && (
                          <span className="church-pill auto" title="교회 공식 채널에서 자동 업데이트된 항목입니다">
                            자동
                          </span>
                        )}
                        {item.date && <span className="church-date">{item.date}</span>}
                        {item.preacher && <span className="church-meta-text">{item.preacher}</span>}
                      </div>
                      <div className="church-item-actions">
                        <button
                          type="button"
                          className="church-icon-btn"
                          title="수정"
                          aria-label="설교 기록 수정"
                          onClick={() => openEditSermon(item)}
                        >
                          <Edit3 size={14} />
                        </button>
                        <button
                          type="button"
                          className="church-icon-btn danger"
                          title="삭제"
                          aria-label="설교 기록 삭제"
                          onClick={() => handleDeleteSermon(item.id)}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>

                    <h3 className="church-item-title">{item.title}</h3>

                    <div className="church-sermon-action-row">
                      {parsedRef ? (
                        <button
                          type="button"
                          className="church-jump-inline-btn"
                          onClick={() => handleJumpToParsed(parsedRef, item.passageRef)}
                        >
                          <BookOpen size={14} />
                          <span>본문 바로가기 · {formatParsedRef(parsedRef)}</span>
                          <ArrowRight size={13} />
                        </button>
                      ) : item.passageRef ? (
                        <span className="church-pill">{item.passageRef}</span>
                      ) : null}

                      {videoHref && (
                        <a
                          href={videoHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="church-ghost-btn"
                        >
                          <Video size={14} />
                          <span>설교 영상</span>
                          <ExternalLink size={12} />
                        </a>
                      )}

                      <button
                        type="button"
                        className={`church-ghost-btn ${pasteSummaryTargetId === item.id ? 'active' : ''}`}
                        onClick={() => {
                          if (pasteSummaryTargetId === item.id) {
                            setPasteSummaryTargetId('');
                            setPasteSummaryInput('');
                          } else {
                            setPasteSummaryTargetId(item.id);
                            setPasteSummaryInput('');
                          }
                        }}
                        title="유튜브 스크립트나 설교 필기를 붙여넣어 핵심 요약을 자동 생성합니다"
                      >
                        <Sparkles size={13} />
                        <span>{summaryPoints.length > 0 ? '요약 다시 정리' : '설교 요약 만들기'}</span>
                      </button>
                    </div>

                    {pasteSummaryTargetId === item.id && (
                      <div className="church-paste-summary-box">
                        <div className="church-paste-summary-hint">
                          유튜브 영상의 <strong>「스크립트 표시」</strong> 내용을 복사해 붙여넣거나 설교 필기를 입력하면 핵심 포인트를 자동 정리합니다.
                        </div>
                        <textarea
                          className="text-input church-textarea"
                          rows={4}
                          placeholder="예: 유튜브 스크립트(시간 포함) 또는 들은 설교 내용을 붙여넣으세요..."
                          value={pasteSummaryInput}
                          onChange={(e) => setPasteSummaryInput(e.target.value)}
                        />
                        <div className="church-paste-summary-actions">
                          <button
                            type="button"
                            className="church-ghost-btn"
                            onClick={() => {
                              setPasteSummaryTargetId('');
                              setPasteSummaryInput('');
                            }}
                          >
                            취소
                          </button>
                          <button
                            type="button"
                            className="church-primary-btn"
                            onClick={() => handleGeneratePastedSummary(item)}
                          >
                            <Sparkles size={14} />
                            <span>핵심 요약 생성</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {versePreview && (
                      <blockquote className="church-verse-preview">
                        <span className="church-verse-preview-ref">{formatParsedRef(parsedRef)}</span>
                        <span>{versePreview}</span>
                      </blockquote>
                    )}

                    {summaryPoints.length > 0 && (
                      <div className="church-sermon-summary-box">
                        <button
                          type="button"
                          className="church-summary-toggle"
                          aria-expanded={isSummaryOpen}
                          onClick={() =>
                            setSummaryExpandedMap((prev) => ({
                              ...prev,
                              [item.id]: !isSummaryOpen,
                            }))
                          }
                        >
                          <span className="church-summary-title">
                            <Sparkles size={13} />
                            <span>설교 내용 요약</span>
                            <span className="church-summary-source">
                              {item.summary?.sourceLabel || '자동 요약'}
                            </span>
                          </span>
                          <span className="church-summary-chevron">
                            <span>{isSummaryOpen ? '접기' : `${summaryPoints.length}개 핵심 보기`}</span>
                            {isSummaryOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                          </span>
                        </button>

                        {isSummaryOpen && (
                          <div className="church-summary-content">
                            {summaryKeywords.length > 0 && (
                              <div className="church-summary-keywords">
                                {summaryKeywords.map((kw) => (
                                  <span key={kw} className="church-summary-kw">
                                    #{kw}
                                  </span>
                                ))}
                              </div>
                            )}
                            <ul className="church-summary-list">
                              {summaryPoints.map((pt, pIdx) => {
                                const tsHref =
                                  videoHref && pt.timeSec != null
                                    ? buildYouTubeTimestampUrl(videoHref, pt.timeSec)
                                    : '';
                                return (
                                  <li key={`${item.id}_pt_${pIdx}`} className="church-summary-point">
                                    <div className="church-summary-point-meta">
                                      <span className="church-summary-phase">
                                        {pt.phase || `핵심 ${pIdx + 1}`}
                                      </span>
                                      {pt.timeLabel && tsHref ? (
                                        <a
                                          href={tsHref}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="church-summary-ts"
                                          title="유튜브 설교의 이 구간부터 바로 재생합니다"
                                        >
                                          {pt.timeLabel}
                                          <ExternalLink size={10} />
                                        </a>
                                      ) : pt.timeLabel ? (
                                        <span className="church-summary-ts">{pt.timeLabel}</span>
                                      ) : null}
                                    </div>
                                    <p className="church-summary-point-text">{pt.text}</p>
                                  </li>
                                );
                              })}
                            </ul>
                          </div>
                        )}
                      </div>
                    )}

                    {item.notes && (
                      <div className="church-sermon-notes">
                        {summaryPoints.length > 0 && (
                          <span className="church-sermon-notes-label">내 말씀 메모</span>
                        )}
                        <p className="church-item-body">{item.notes}</p>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* TAB 2: PROGRAM DEADLINES */}
      {subTab === 'programs' && (
        <section
          ref={programsSectionRef}
          id="church-programs-section"
          className="church-section"
          aria-label="교회 프로그램 신청 기한"
        >
          <div className="church-toolbar">
            <div className="church-filter-row">
              {[
                { id: 'all', label: '전체' },
                { id: 'planned', label: '신청 예정' },
                { id: 'applied', label: '신청 완료' },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  className={`church-filter-chip ${programFilter === f.id ? 'active' : ''}`}
                  onClick={() => setProgramFilter(f.id)}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <button
              id="church-add-program-btn"
              type="button"
              className="church-primary-btn"
              onClick={openNewProgramForm}
            >
              <Plus size={15} />
              <span>프로그램 등록</span>
            </button>
          </div>

          {programFormOpen && (
            <form className="church-form-card" onSubmit={handleSaveProgram}>
              <div className="church-form-header">
                <strong>{editingProgramId ? '프로그램 정보 수정' : '새 프로그램 · 신청 기한 등록'}</strong>
                <button
                  type="button"
                  className="church-icon-btn"
                  aria-label="입력 창 닫기"
                  onClick={() => {
                    setProgramFormOpen(false);
                    setEditingProgramId('');
                  }}
                >
                  <X size={16} />
                </button>
              </div>

              <div className="church-form-grid-2">
                <label className="church-field">
                  <span>프로그램 · 행사 이름</span>
                  <input
                    type="text"
                    className="text-input"
                    placeholder="예: 봄학기 제자훈련 / 가족 수련회"
                    value={programDraft.title}
                    onChange={(e) => setProgramDraft((p) => ({ ...p, title: e.target.value }))}
                  />
                </label>
                <label className="church-field">
                  <span>분류</span>
                  <select
                    className="text-input"
                    value={programDraft.category}
                    onChange={(e) => setProgramDraft((p) => ({ ...p, category: e.target.value }))}
                  >
                    {PROGRAM_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="church-form-grid-2">
                <label className="church-field">
                  <span>신청 마감일 (D-Day 자동 계산)</span>
                  <input
                    type="date"
                    className="text-input"
                    value={programDraft.deadlineDate}
                    onChange={(e) =>
                      setProgramDraft((p) => ({ ...p, deadlineDate: e.target.value }))
                    }
                  />
                </label>
                <label className="church-field">
                  <span>행사 · 시작 일정 (선택)</span>
                  <input
                    type="text"
                    className="text-input"
                    placeholder="예: 1월 12일(주일) 오후 2시"
                    value={programDraft.eventDate}
                    onChange={(e) => setProgramDraft((p) => ({ ...p, eventDate: e.target.value }))}
                  />
                </label>
              </div>

              <label className="church-field">
                <span>온라인 신청 링크 (선택)</span>
                <input
                  type="url"
                  className="text-input"
                  placeholder="https://saenuri.churchcenter.com/registrations/events"
                  value={programDraft.applyUrl}
                  onChange={(e) => setProgramDraft((p) => ({ ...p, applyUrl: e.target.value }))}
                />
              </label>

              <label className="church-field">
                <span>준비물 · 안내 메모</span>
                <textarea
                  className="text-input church-textarea"
                  rows={3}
                  placeholder="신청 대상, 등록비, 담당자, 준비물 등을 기록하세요."
                  value={programDraft.note}
                  onChange={(e) => setProgramDraft((p) => ({ ...p, note: e.target.value }))}
                />
              </label>

              <div className="church-form-footer">
                <button
                  type="button"
                  className="church-ghost-btn"
                  onClick={() => {
                    setProgramFormOpen(false);
                    setEditingProgramId('');
                  }}
                >
                  취소
                </button>
                <button type="submit" className="church-primary-btn">
                  <Check size={15} />
                  <span>{editingProgramId ? '수정 저장' : '프로그램 저장'}</span>
                </button>
              </div>
            </form>
          )}

          {sortedPrograms.length === 0 ? (
            <div className="church-empty-state">
              <CalendarClock size={26} style={{ opacity: 0.45 }} />
              <p>등록된 프로그램이 없습니다. 수련회·제자훈련·세미나 마감일을 추가해 놓치지 마세요.</p>
            </div>
          ) : (
            <div className="church-card-list">
              {sortedPrograms.map((item) => {
                const isApplied = item.status === 'applied' || item.status === 'done';
                const applyHref = safeExternalUrl(item.applyUrl);
                return (
                  <article
                    key={item.id}
                    id={`church-program-card-${item.id}`}
                    className={`church-item-card ${isApplied ? 'is-done' : ''} ${
                      !isApplied && item.meta.urgency === 'urgent' ? 'is-urgent' : ''
                    } ${highlightedProgramId === item.id ? 'is-pulse' : ''}`}
                  >
                    <div className="church-item-top">
                      <div className="church-item-badges">
                        <span
                          className={`church-dday-badge ${
                            isApplied ? 'applied' : item.meta.urgency
                          }`}
                        >
                          {isApplied ? '신청 완료' : item.meta.label}
                        </span>
                        <span className="church-pill">{item.category || '기타'}</span>
                        {item.autoSynced && (
                          <span className="church-pill auto" title="교회 공식 채널에서 자동 업데이트된 항목입니다">
                            자동
                          </span>
                        )}
                        {item.deadlineDate && (
                          <span className="church-date">마감 {item.deadlineDate}</span>
                        )}
                      </div>

                      <div className="church-item-actions">
                        <button
                          type="button"
                          className="church-icon-btn"
                          title="수정"
                          aria-label="프로그램 수정"
                          onClick={() => openEditProgram(item)}
                        >
                          <Edit3 size={14} />
                        </button>
                        <button
                          type="button"
                          className="church-icon-btn danger"
                          title="삭제"
                          aria-label="프로그램 삭제"
                          onClick={() => handleDeleteProgram(item.id)}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>

                    <h3 className="church-item-title">{item.title}</h3>
                    {item.eventDate && (
                      <div className="church-event-date">
                        <Clock size={13} />
                        <span>일정: {item.eventDate}</span>
                      </div>
                    )}
                    {item.note && <p className="church-item-body">{item.note}</p>}

                    <div className="church-program-footer">
                      <button
                        type="button"
                        className={`church-status-toggle ${isApplied ? 'applied' : ''}`}
                        onClick={() => handleToggleProgramStatus(item.id)}
                      >
                        {isApplied ? <CheckCircle2 size={15} /> : <Circle size={15} />}
                        <span>{isApplied ? '신청 완료됨' : '신청 완료로 표시'}</span>
                      </button>

                      {applyHref && (
                        <a
                          href={applyHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="church-ghost-btn"
                        >
                          <span>신청 페이지 열기</span>
                          <ExternalLink size={12} />
                        </a>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* TAB 3: CHURCH NEWS */}
      {subTab === 'news' && (
        <section className="church-section" aria-label="교회 소식 및 주보 메모">
          <div className="church-toolbar">
            <div className="church-filter-row">
              {['전체', ...NEWS_CATEGORIES].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  className={`church-filter-chip ${newsCategory === cat ? 'active' : ''}`}
                  onClick={() => setNewsCategory(cat)}
                >
                  {cat}
                </button>
              ))}
            </div>

            <button
              id="church-add-news-btn"
              type="button"
              className="church-primary-btn"
              onClick={openNewNewsForm}
            >
              <Plus size={15} />
              <span>소식 추가</span>
            </button>
          </div>

          {newsFormOpen && (
            <form className="church-form-card" onSubmit={handleSaveNews}>
              <div className="church-form-header">
                <strong>{editingNewsId ? '교회 소식 수정' : '새 교회 소식 등록'}</strong>
                <button
                  type="button"
                  className="church-icon-btn"
                  aria-label="입력 창 닫기"
                  onClick={() => {
                    setNewsFormOpen(false);
                    setEditingNewsId('');
                  }}
                >
                  <X size={16} />
                </button>
              </div>

              <div className="church-form-grid-2">
                <label className="church-field">
                  <span>날짜</span>
                  <input
                    type="date"
                    className="text-input"
                    value={newsDraft.date}
                    onChange={(e) => setNewsDraft((p) => ({ ...p, date: e.target.value }))}
                  />
                </label>
                <label className="church-field">
                  <span>카테고리</span>
                  <select
                    className="text-input"
                    value={newsDraft.category}
                    onChange={(e) => setNewsDraft((p) => ({ ...p, category: e.target.value }))}
                  >
                    {NEWS_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="church-field">
                <span>소식 제목</span>
                <input
                  type="text"
                  className="text-input"
                  placeholder="예: 신년 특별 새벽기도회 안내"
                  value={newsDraft.title}
                  onChange={(e) => setNewsDraft((p) => ({ ...p, title: e.target.value }))}
                />
              </label>

              <label className="church-field">
                <span>내용</span>
                <textarea
                  className="text-input church-textarea"
                  rows={4}
                  placeholder="주보 광고, 예배 변경 사항, 목장·선교 소식을 정리해 두세요."
                  value={newsDraft.body}
                  onChange={(e) => setNewsDraft((p) => ({ ...p, body: e.target.value }))}
                />
              </label>

              <label className="church-field">
                <span>관련 링크 (선택)</span>
                <input
                  type="url"
                  className="text-input"
                  placeholder="https://..."
                  value={newsDraft.linkUrl}
                  onChange={(e) => setNewsDraft((p) => ({ ...p, linkUrl: e.target.value }))}
                />
              </label>

              <label className="church-checkbox-row">
                <input
                  type="checkbox"
                  checked={newsDraft.pinned}
                  onChange={(e) => setNewsDraft((p) => ({ ...p, pinned: e.target.checked }))}
                />
                <span>상단에 고정</span>
              </label>

              <div className="church-form-footer">
                <button
                  type="button"
                  className="church-ghost-btn"
                  onClick={() => {
                    setNewsFormOpen(false);
                    setEditingNewsId('');
                  }}
                >
                  취소
                </button>
                <button type="submit" className="church-primary-btn">
                  <Check size={15} />
                  <span>{editingNewsId ? '수정 저장' : '소식 저장'}</span>
                </button>
              </div>
            </form>
          )}

          {filteredNews.length === 0 ? (
            <div className="church-empty-state">
              <Bell size={26} style={{ opacity: 0.45 }} />
              <p>표시할 교회 소식이 없습니다. 주보 광고나 중요 공지를 기록해 보세요.</p>
            </div>
          ) : (
            <div className="church-card-list">
              {filteredNews.map((item) => {
                const linkHref = safeExternalUrl(item.linkUrl);
                return (
                  <article
                    key={item.id}
                    className={`church-item-card ${item.read ? 'is-read' : ''}`}
                  >
                    <div className="church-item-top">
                      <div className="church-item-badges">
                        {item.pinned && (
                          <span className="church-pill accent">
                            <Pin size={11} /> 고정
                          </span>
                        )}
                        <span className="church-pill">{item.category || '공지'}</span>
                        {item.autoSynced && (
                          <span className="church-pill auto" title="교회 공식 채널에서 자동 업데이트된 항목입니다">
                            자동
                          </span>
                        )}
                        {item.date && <span className="church-date">{item.date}</span>}
                        {!item.read && <span className="church-unread-dot" aria-label="안 읽음" />}
                      </div>

                      <div className="church-item-actions">
                        <button
                          type="button"
                          className={`church-icon-btn ${item.pinned ? 'active' : ''}`}
                          title={item.pinned ? '고정 해제' : '상단 고정'}
                          aria-label="상단 고정 전환"
                          onClick={() => handleToggleNewsPin(item.id)}
                        >
                          <Pin size={14} />
                        </button>
                        <button
                          type="button"
                          className="church-icon-btn"
                          title={item.read ? '안 읽음으로 표시' : '읽음 표시'}
                          aria-label="읽음 상태 전환"
                          onClick={() => handleToggleNewsRead(item.id)}
                        >
                          {item.read ? <CheckCircle2 size={14} /> : <Circle size={14} />}
                        </button>
                        <button
                          type="button"
                          className="church-icon-btn"
                          title="수정"
                          aria-label="교회 소식 수정"
                          onClick={() => openEditNews(item)}
                        >
                          <Edit3 size={14} />
                        </button>
                        <button
                          type="button"
                          className="church-icon-btn danger"
                          title="삭제"
                          aria-label="교회 소식 삭제"
                          onClick={() => handleDeleteNews(item.id)}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>

                    <h3 className="church-item-title">{item.title}</h3>
                    {item.body && <p className="church-item-body">{item.body}</p>}

                    {linkHref && (
                      <div className="church-program-footer">
                        <a
                          href={linkHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="church-ghost-btn"
                        >
                          <span>자세히 보기</span>
                          <ExternalLink size={12} />
                        </a>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
