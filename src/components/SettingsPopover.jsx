import React from 'react';
import { Columns2, Minus, Plus, X } from 'lucide-react';

export default function SettingsPopover({
  settings,
  hasMultipleTranslations,
  customParallelCandidates = [],
  onOpenConnectModal,
  onChangeSettings,
  onClose,
}) {
  const update = (patch) => onChangeSettings({ ...settings, ...patch });

  return (
    <div className="settings-popover" role="dialog" aria-label="읽기 화면 설정">
      <div className="settings-popover-header">
        <strong style={{ fontSize: 15 }}>읽기 화면 설정</strong>
        <button
          type="button"
          className="icon-btn"
          aria-label="설정 닫기"
          style={{ width: 28, height: 28 }}
          onClick={onClose}
        >
          <X size={16} />
        </button>
      </div>

      {/* Theme Selector */}
      <div>
        <div className="setting-group-label">
          <span>화면 테마</span>
        </div>
        <div className="theme-choice-grid">
          <button
            id="theme-light-btn"
            type="button"
            className={`theme-choice-btn ${settings.theme === 'light' ? 'active' : ''}`}
            style={{ backgroundColor: '#faf7f2', color: '#211e1a' }}
            onClick={() => update({ theme: 'light' })}
          >
            <span className="theme-dot" style={{ backgroundColor: '#faf7f2' }} />
            라이트
          </button>
          <button
            id="theme-sepia-btn"
            type="button"
            className={`theme-choice-btn ${settings.theme === 'sepia' ? 'active' : ''}`}
            style={{ backgroundColor: '#f3ead8', color: '#2c2318' }}
            onClick={() => update({ theme: 'sepia' })}
          >
            <span className="theme-dot" style={{ backgroundColor: '#e6d6b8' }} />
            세피아
          </button>
          <button
            id="theme-dark-btn"
            type="button"
            className={`theme-choice-btn ${settings.theme === 'dark' ? 'active' : ''}`}
            style={{ backgroundColor: '#181715', color: '#eae4da' }}
            onClick={() => update({ theme: 'dark' })}
          >
            <span className="theme-dot" style={{ backgroundColor: '#2a2621', borderColor: '#544d43' }} />
            다크
          </button>
        </div>
      </div>

      {/* Font Family */}
      <div>
        <div className="setting-group-label">
          <span>글꼴</span>
        </div>
        <div className="segmented-tabs" style={{ width: '100%' }}>
          <button
            type="button"
            className={`segmented-tab font-scripture-serif ${settings.fontFamily === 'serif' ? 'active' : ''}`}
            style={{ flex: 1 }}
            onClick={() => update({ fontFamily: 'serif' })}
          >
            바탕 (명조)
          </button>
          <button
            type="button"
            className={`segmented-tab font-scripture-sans ${settings.fontFamily === 'sans' ? 'active' : ''}`}
            style={{ flex: 1 }}
            onClick={() => update({ fontFamily: 'sans' })}
          >
            고딕 (산세리프)
          </button>
        </div>
      </div>

      {/* Font Size */}
      <div>
        <div className="setting-group-label">
          <span>글자 크기</span>
          <strong style={{ color: 'var(--accent)', fontVariantNumeric: 'tabular-nums' }}>
            {settings.fontSize}px
          </strong>
        </div>
        <div className="font-size-controls">
          <button
            id="font-size-decrease"
            type="button"
            className="btn-secondary"
            style={{ padding: '6px 9px' }}
            aria-label="글자 작게"
            onClick={() => update({ fontSize: Math.max(14, settings.fontSize - 1) })}
          >
            <Minus size={15} />
          </button>
          <input
            id="font-size-slider"
            type="range"
            min={14}
            max={28}
            step={1}
            value={settings.fontSize}
            onChange={(e) => update({ fontSize: Number(e.target.value) })}
          />
          <button
            id="font-size-increase"
            type="button"
            className="btn-secondary"
            style={{ padding: '6px 9px' }}
            aria-label="글자 크게"
            onClick={() => update({ fontSize: Math.min(28, settings.fontSize + 1) })}
          >
            <Plus size={15} />
          </button>
        </div>
      </div>

      {/* Line Height */}
      <div>
        <div className="setting-group-label">
          <span>줄 간격</span>
        </div>
        <div className="segmented-tabs" style={{ width: '100%' }}>
          {[
            { value: 1.65, label: '좁게' },
            { value: 1.9, label: '보통' },
            { value: 2.2, label: '넓게' },
          ].map((opt) => (
            <button
              key={opt.value}
              type="button"
              className={`segmented-tab ${settings.lineHeight === opt.value ? 'active' : ''}`}
              style={{ flex: 1 }}
              onClick={() => update({ lineHeight: opt.value })}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* English Bible Parallel Overlay */}
      <div>
        <div className="setting-group-label">
          <span>영문 성경 병행 병기</span>
          <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 500 }}>
            절 아래 영문 동시 표시
          </span>
        </div>
        <div className="segmented-tabs" style={{ width: '100%' }}>
          {[
            { value: 'none', label: '끄기' },
            { value: 'BSB', label: 'BSB (현대)' },
            { value: 'WEB', label: 'WEB' },
            { value: 'KJV', label: 'KJV' },
          ].map((opt) => (
            <button
              key={opt.value}
              id={`english-overlay-${opt.value}`}
              type="button"
              className={`segmented-tab ${(settings.englishOverlay || 'none') === opt.value ? 'active' : ''}`}
              style={{ flex: 1, fontSize: 12, padding: '7px 4px' }}
              onClick={() => update({ englishOverlay: opt.value })}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {customParallelCandidates.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
            {customParallelCandidates.map((tr) => {
              const spec = `local:${tr.id}`;
              const active = (settings.englishOverlay || 'none') === spec;
              return (
                <button
                  key={tr.id}
                  id={`english-overlay-local-${tr.id}`}
                  type="button"
                  className={`pill-btn ${active ? 'active' : ''}`}
                  style={{
                    fontSize: 12,
                    padding: '5px 10px',
                    borderColor: active ? 'var(--accent)' : undefined,
                  }}
                  onClick={() => update({ englishOverlay: active ? 'none' : spec })}
                >
                  {tr.name} (내 보유본)
                </button>
              );
            })}
          </div>
        )}

        <div
          style={{
            marginTop: 7,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            flexWrap: 'wrap',
          }}
        >
          <span style={{ fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.4, flex: '1 1 160px' }}>
            BSB는 NIV급 현대 영어로 바로 병기됩니다. NIV는 저작권 보호 역본이라 보유 파일·GitHub을 연결하면 병기됩니다.
          </span>
          {onOpenConnectModal && (
            <button
              id="connect-custom-niv-btn"
              type="button"
              className="btn-ghost"
              style={{
                fontSize: 11.5,
                padding: '4px 9px',
                color: 'var(--accent)',
                border: '1px solid var(--border-strong)',
                borderRadius: 7,
                whiteSpace: 'nowrap',
              }}
              onClick={() => onOpenConnectModal('github')}
            >
              + NIV 연결
            </button>
          )}
        </div>
      </div>

      {/* Recording Auto-Scroll */}
      <div style={{ paddingTop: 12, borderTop: '1px solid var(--border)' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            marginBottom: settings.recordAutoScroll ? 10 : 0,
          }}
        >
          <div>
            <div style={{ fontSize: 13.5, fontWeight: 600 }}>녹음 시 자동 스크롤</div>
            <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
              성경 낭독 녹음에 맞춰 화면 자동 이동
            </div>
          </div>
          <button
            id="settings-rec-autoscroll-toggle"
            type="button"
            className={settings.recordAutoScroll ? 'btn-primary' : 'btn-secondary'}
            style={{ padding: '5px 12px', fontSize: 12.5, flexShrink: 0 }}
            onClick={() => update({ recordAutoScroll: !settings.recordAutoScroll })}
          >
            {settings.recordAutoScroll ? '켜짐' : '꺼짐'}
          </button>
        </div>

        {settings.recordAutoScroll && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div className="segmented-tabs" style={{ width: '100%' }}>
              <button
                id="settings-rec-mode-voice"
                type="button"
                className={`segmented-tab ${settings.recordAutoScrollVoiceSync !== false ? 'active' : ''}`}
                style={{ flex: 1, fontSize: 12, padding: '6px 6px' }}
                onClick={() => update({ recordAutoScrollVoiceSync: true })}
              >
                음성 연동 (읽을 때만)
              </button>
              <button
                id="settings-rec-mode-steady"
                type="button"
                className={`segmented-tab ${settings.recordAutoScrollVoiceSync === false ? 'active' : ''}`}
                style={{ flex: 1, fontSize: 12, padding: '6px 6px' }}
                onClick={() => update({ recordAutoScrollVoiceSync: false })}
              >
                일정 속도 (계속 이동)
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 12, color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
                속도
              </span>
              <input
                id="settings-rec-speed-slider"
                type="range"
                min={0.5}
                max={3.0}
                step={0.25}
                value={Math.min(3.0, Math.max(0.5, settings.recordAutoScrollSpeed || 1))}
                onChange={(e) => update({ recordAutoScrollSpeed: Number(e.target.value) })}
                style={{ flex: 1 }}
              />
              <strong
                style={{
                  fontSize: 12.5,
                  color: 'var(--accent)',
                  minWidth: 42,
                  textAlign: 'right',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {Math.min(3.0, Math.max(0.5, settings.recordAutoScrollSpeed || 1))
                  .toFixed(2)
                  .replace(/\.00$/, '.0')
                  .replace(/0$/, '')}x
              </strong>
            </div>
          </div>
        )}
      </div>

      {/* Live Reading & Recording Text Highlight / Bold Toggle */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          paddingTop: 12,
          borderTop: '1px solid var(--border)',
        }}
      >
        <div>
          <div style={{ fontSize: 13.5, fontWeight: 600 }}>읽기 중 글자 하이라이트 · 굵게(Bold)</div>
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
            따라읽기·녹음 시 읽은 글자 강조 (꺼도 속도 맞춤 스크롤 유지)
          </div>
        </div>
        <button
          id="settings-reading-highlight-toggle"
          type="button"
          className={settings.readingTextHighlight !== false ? 'btn-primary' : 'btn-secondary'}
          style={{ padding: '5px 12px', fontSize: 12.5, flexShrink: 0 }}
          onClick={() => update({ readingTextHighlight: settings.readingTextHighlight === false })}
        >
          {settings.readingTextHighlight !== false ? '켜짐' : '꺼짐'}
        </button>
      </div>

      {/* Keep Screen Awake (Screen Wake Lock API) */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingTop: 12,
          borderTop: '1px solid var(--border)',
        }}
      >
        <div>
          <div style={{ fontSize: 13.5, fontWeight: 600 }}>읽기 중 화면 꺼짐 방지</div>
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
            성경·악보를 보는 동안 절전(화면 꺼짐) 방지
          </div>
        </div>
        <input
          id="settings-keep-awake-toggle"
          type="checkbox"
          checked={settings.keepScreenAwake !== false}
          onChange={(e) => update({ keepScreenAwake: e.target.checked })}
          style={{ width: 18, height: 18, accentColor: 'var(--accent)' }}
        />
      </div>

      {/* Parallel Mode (only active when user imported another translation) */}
      {hasMultipleTranslations && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingTop: 12,
            borderTop: '1px solid var(--border)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Columns2 size={16} style={{ color: 'var(--accent)' }} />
            <div>
              <div style={{ fontSize: 13.5, fontWeight: 600 }}>번역본 대조 읽기</div>
              <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                불러온 번역본과 함께 비교
              </div>
            </div>
          </div>
          <input
            type="checkbox"
            checked={settings.parallelMode}
            onChange={(e) => update({ parallelMode: e.target.checked })}
            style={{ width: 18, height: 18, accentColor: 'var(--accent)' }}
          />
        </div>
      )}
    </div>
  );
}
