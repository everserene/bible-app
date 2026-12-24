import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
} from 'lucide-react';
import {
  BOOKS_META,
  NT_CHAPTERS,
  OT_CHAPTERS,
  TOTAL_CHAPTERS,
  formatChapterLabel,
  getDailyPlanChapters,
  getDayOfYear,
  makeChapterKey,
} from '../data/booksMeta';

export default function ReadingPlanView({
  readChapters,
  onToggleChapterRead,
  onMarkBookAll,
  onOpenChapter,
}) {
  const [testamentFilter, setTestamentFilter] = useState('OT'); // 'OT' | 'NT'
  const [expandedBookId, setExpandedBookId] = useState(0);
  const [planDay, setPlanDay] = useState(() => getDayOfYear());

  const stats = useMemo(() => {
    let total = 0;
    let ot = 0;
    let nt = 0;
    Object.keys(readChapters).forEach((key) => {
      if (!readChapters[key]) return;
      const [bookId] = key.split(':').map(Number);
      total += 1;
      if (bookId < 39) ot += 1;
      else nt += 1;
    });
    return {
      total,
      ot,
      nt,
      totalPct: ((total / TOTAL_CHAPTERS) * 100).toFixed(1),
      otPct: ((ot / OT_CHAPTERS) * 100).toFixed(1),
      ntPct: ((nt / NT_CHAPTERS) * 100).toFixed(1),
    };
  }, [readChapters]);

  const todayPlanChapters = useMemo(() => getDailyPlanChapters(planDay), [planDay]);
  const todayCompletedCount = todayPlanChapters.filter(
    (c) => readChapters[makeChapterKey(c.bookId, c.chapter)]
  ).length;

  const filteredBooks = useMemo(
    () => BOOKS_META.filter((b) => b.testament === testamentFilter),
    [testamentFilter]
  );

  return (
    <section className="page-container" aria-label="성경 통독표 및 읽기 진도">
      <h2 className="section-heading">성경 통독표</h2>
      <p className="section-sub">
        구약 929장 · 신약 260장, 총 1,189장의 읽기 진도를 기록하고 1년 통독 분량을 따라가세요.
      </p>

      {/* Progress Summary */}
      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-label">전체 통독률</div>
          <div className="stat-value" style={{ color: 'var(--sage)' }}>
            {stats.totalPct}%
          </div>
          <div className="progress-track" style={{ marginTop: 10 }}>
            <div className="progress-fill" style={{ width: `${stats.totalPct}%` }} />
          </div>
          <div className="stat-sub">
            {stats.total.toLocaleString()} / {TOTAL_CHAPTERS.toLocaleString()}장 완료
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-label">구약성경 (39권)</div>
          <div className="stat-value">{stats.otPct}%</div>
          <div className="progress-track" style={{ marginTop: 10 }}>
            <div
              className="progress-fill"
              style={{ width: `${stats.otPct}%`, backgroundColor: 'var(--accent)' }}
            />
          </div>
          <div className="stat-sub">
            {stats.ot} / {OT_CHAPTERS}장
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-label">신약성경 (27권)</div>
          <div className="stat-value">{stats.ntPct}%</div>
          <div className="progress-track" style={{ marginTop: 10 }}>
            <div
              className="progress-fill"
              style={{ width: `${stats.ntPct}%`, backgroundColor: 'var(--accent)' }}
            />
          </div>
          <div className="stat-sub">
            {stats.nt} / {NT_CHAPTERS}장
          </div>
        </div>
      </div>

      {/* 365-Day Reading Plan Card */}
      <div className="surface-card" style={{ marginBottom: 24 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            flexWrap: 'wrap',
            marginBottom: 14,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <Calendar size={18} style={{ color: 'var(--accent)' }} />
            <div>
              <div style={{ fontSize: 15.5, fontWeight: 700 }}>
                1년 성경 일독 — {planDay}일차 분량
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                오늘의 분량 {todayCompletedCount} / {todayPlanChapters.length}장 완료
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              className="icon-btn"
              aria-label="이전 일차"
              onClick={() => setPlanDay((d) => (d > 1 ? d - 1 : 365))}
            >
              <ChevronLeft size={17} />
            </button>
            <button
              type="button"
              className="btn-secondary"
              style={{ padding: '5px 11px', fontSize: 12.5 }}
              onClick={() => setPlanDay(getDayOfYear())}
            >
              오늘 ({getDayOfYear()}일차)
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label="다음 일차"
              onClick={() => setPlanDay((d) => (d < 365 ? d + 1 : 1))}
            >
              <ChevronRight size={17} />
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {todayPlanChapters.map((item) => {
            const key = makeChapterKey(item.bookId, item.chapter);
            const isDone = Boolean(readChapters[key]);
            return (
              <div
                key={key}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  padding: '10px 14px',
                  borderRadius: 11,
                  backgroundColor: isDone ? 'var(--sage-soft)' : 'var(--bg-page)',
                  border: `1px solid ${isDone ? 'var(--sage)' : 'var(--border)'}`,
                }}
              >
                <button
                  type="button"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    fontSize: 14.5,
                    fontWeight: 600,
                    color: isDone ? 'var(--sage)' : 'var(--text-primary)',
                  }}
                  onClick={() => onToggleChapterRead(item.bookId, item.chapter)}
                >
                  <CheckCircle2 size={18} />
                  <span>{formatChapterLabel(item.bookId, item.chapter)}</span>
                </button>

                <button
                  type="button"
                  className="btn-secondary"
                  style={{ padding: '6px 11px', fontSize: 12.5 }}
                  onClick={() => onOpenChapter(item.bookId, item.chapter)}
                >
                  <BookOpen size={14} />
                  읽기
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Book-by-book 66-Book Checklist */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          flexWrap: 'wrap',
          marginBottom: 14,
        }}
      >
        <div className="segmented-tabs">
          <button
            type="button"
            className={`segmented-tab ${testamentFilter === 'OT' ? 'active' : ''}`}
            onClick={() => setTestamentFilter('OT')}
          >
            구약 (39권)
          </button>
          <button
            type="button"
            className={`segmented-tab ${testamentFilter === 'NT' ? 'active' : ''}`}
            onClick={() => setTestamentFilter('NT')}
          >
            신약 (27권)
          </button>
        </div>
        <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
          장 번호를 눌러 완료 체크 · 더블클릭으로 본문 열기
        </span>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
        {filteredBooks.map((book) => {
          let readCount = 0;
          for (let c = 1; c <= book.chapters; c += 1) {
            if (readChapters[makeChapterKey(book.id, c)]) readCount += 1;
          }
          const isComplete = readCount === book.chapters;
          const isExpanded = expandedBookId === book.id;
          const pct = Math.round((readCount / book.chapters) * 100);

          return (
            <div key={book.id} className="surface-card" style={{ padding: 0, overflow: 'hidden' }}>
              <button
                type="button"
                onClick={() => setExpandedBookId(isExpanded ? null : book.id)}
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  padding: '14px 18px',
                  textAlign: 'left',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                  <span
                    style={{
                      width: 24,
                      height: 24,
                      borderRadius: 999,
                      backgroundColor: isComplete ? 'var(--sage)' : 'var(--bg-subtle)',
                      color: isComplete ? '#fff' : 'var(--text-muted)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    {isComplete ? <Check size={14} /> : <span style={{ fontSize: 11 }}>{book.abbr}</span>}
                  </span>
                  <div>
                    <div style={{ fontSize: 15, fontWeight: 700 }}>{book.name}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      {book.category} · {readCount} / {book.chapters}
                      {book.id === 18 ? '편' : '장'} ({pct}%)
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div className="progress-track" style={{ width: 72 }}>
                    <div className="progress-fill" style={{ width: `${pct}%` }} />
                  </div>
                  {isExpanded ? <ChevronUp size={17} /> : <ChevronDown size={17} />}
                </div>
              </button>

              {isExpanded && (
                <div
                  style={{
                    padding: '4px 18px 18px',
                    borderTop: '1px solid var(--border)',
                    paddingTop: 14,
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: 12,
                      flexWrap: 'wrap',
                      gap: 8,
                    }}
                  >
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ padding: '6px 11px', fontSize: 12.5 }}
                      onClick={() => onOpenChapter(book.id, 1)}
                    >
                      <BookOpen size={14} />
                      {book.name} 1{book.id === 18 ? '편' : '장'} 읽기
                    </button>

                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ padding: '6px 11px', fontSize: 12.5 }}
                      onClick={() => onMarkBookAll(book.id, !isComplete)}
                    >
                      {isComplete ? '이 책 완료 전체 해제' : '이 책 전체 완료 표시'}
                    </button>
                  </div>

                  <div className="chapter-grid">
                    {Array.from({ length: book.chapters }, (_, i) => i + 1).map((ch) => {
                      const isRead = Boolean(readChapters[makeChapterKey(book.id, ch)]);
                      return (
                        <button
                          key={ch}
                          type="button"
                          className="chapter-cell"
                          style={
                            isRead
                              ? {
                                  backgroundColor: 'var(--sage)',
                                  borderColor: 'var(--sage)',
                                  color: '#ffffff',
                                }
                              : undefined
                          }
                          onClick={() => onToggleChapterRead(book.id, ch)}
                          onDoubleClick={() => onOpenChapter(book.id, ch)}
                          title={`${formatChapterLabel(book.id, ch)} ${isRead ? '완료' : '미완료'}`}
                        >
                          {ch}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
