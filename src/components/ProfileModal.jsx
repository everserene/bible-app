import React, { useEffect, useRef, useState } from 'react';
import {
  Building2,
  Camera,
  Check,
  Download,
  GitBranch,
  Play,
  Plus,
  Trash2,
  User,
  Users,
  X,
} from 'lucide-react';
import { CHURCH_PRESETS, DEFAULT_CHURCH_ID } from '../utils/churchStore';
import { DEFAULT_PROFILE, exportPersonalBackup } from '../utils/storage';
import {
  CURRENT_LATEST_VERSION,
  FALLBACK_VERSIONS,
  fetchAvailableVersions,
  getRunningVersionId,
} from '../utils/versionManager';

const AVATAR_COLORS = [
  { id: '#a65e38', label: '테라코타' },
  { id: '#4f6b54', label: '세이지' },
  { id: '#3e5c76', label: '딥블루' },
  { id: '#7a5374', label: '플럼' },
  { id: '#b07d2b', label: '골드' },
  { id: '#4b433b', label: '에스프레소' },
];

const AVATAR_EMOJIS = ['', '📖', '✝️', '🕊️', '🌿', '🎵', '🕯️', '☀️', '🙏'];

function cropAndResizeImage(file, size = 180) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('이미지 파일을 읽지 못했습니다.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('지원하지 않는 이미지 형식입니다.'));
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        resolve(canvas.toDataURL('image/jpeg', 0.84));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export function ProfileAvatar({ profile, size = 34 }) {
  const safe = profile || DEFAULT_PROFILE;
  const initial = (safe.name || '').trim().slice(0, 1);

  if (safe.avatarPhotoDataUrl) {
    return (
      <img
        src={safe.avatarPhotoDataUrl}
        alt={safe.name ? `${safe.name} 프로필 사진` : '프로필 사진'}
        style={{
          width: size,
          height: size,
          borderRadius: '50%',
          objectFit: 'cover',
          flexShrink: 0,
          border: '1.5px solid var(--border-strong)',
          display: 'block',
        }}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        borderRadius: '50%',
        backgroundColor: safe.avatarColor || '#a65e38',
        color: '#ffffff',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: Math.round(size * 0.48),
        fontWeight: 700,
        flexShrink: 0,
        lineHeight: 1,
        userSelect: 'none',
        boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.18)',
      }}
    >
      {safe.avatarEmoji ? (
        safe.avatarEmoji
      ) : initial ? (
        initial
      ) : (
        <User size={Math.round(size * 0.52)} />
      )}
    </span>
  );
}

export default function ProfileModal({
  profiles = [],
  activeProfileId,
  profile,
  stats,
  onSwitchProfile,
  onCreateProfile,
  onSaveProfile,
  onLaunchCodeVersion,
  onDeleteProfile,
  onNotify,
  onClose,
}) {
  const [mode, setMode] = useState('edit'); // 'edit' | 'create'
  const [draft, setDraft] = useState(() => ({ ...DEFAULT_PROFILE, ...(profile || {}) }));
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [photoError, setPhotoError] = useState('');
  const [versionList, setVersionList] = useState(FALLBACK_VERSIONS);
  const [latestTag, setLatestTag] = useState(CURRENT_LATEST_VERSION);
  const [launchingVer, setLaunchingVer] = useState('');
  const photoInputRef = useRef(null);
  const runningVersionId = getRunningVersionId();

  useEffect(() => {
    let alive = true;
    fetchAvailableVersions().then((info) => {
      if (!alive) return;
      setVersionList(info.versions);
      setLatestTag(info.latestVersion);
    });
    return () => {
      alive = false;
    };
  }, []);

  const handleSelectProfile = (p) => {
    setMode('edit');
    setConfirmDelete(false);
    setPhotoError('');
    setDraft({ ...DEFAULT_PROFILE, ...p });
    if (p.id !== activeProfileId) {
      onSwitchProfile(p.id);
    }
  };

  const handleStartCreate = () => {
    const nextColor = AVATAR_COLORS[profiles.length % AVATAR_COLORS.length].id;
    const nextEmoji = AVATAR_EMOJIS[(profiles.length % (AVATAR_EMOJIS.length - 1)) + 1];
    setMode('create');
    setConfirmDelete(false);
    setPhotoError('');
    setDraft({
      ...DEFAULT_PROFILE,
      id: '',
      name: '',
      avatarColor: nextColor,
      avatarEmoji: nextEmoji,
    });
  };

  const handlePhotoChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoError('');
    try {
      const dataUrl = await cropAndResizeImage(file, 180);
      setDraft((prev) => ({ ...prev, avatarPhotoDataUrl: dataUrl }));
    } catch (err) {
      setPhotoError(err?.message || '사진을 처리하지 못했습니다.');
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const resolvedChurchId =
      draft.churchId ||
      (draft.church && draft.church !== '산호세 새누리교회' ? 'custom' : DEFAULT_CHURCH_ID);
    const preset = CHURCH_PRESETS.find((c) => c.id === resolvedChurchId);
    const cleaned = {
      ...draft,
      name: draft.name.trim() || (mode === 'create' ? `프로필 ${profiles.length + 1}` : '기본 프로필'),
      churchId: resolvedChurchId,
      church: (draft.church || '').trim() || preset?.name || '',
      churchMeta:
        resolvedChurchId === 'custom'
          ? {
              pastor: (draft.churchMeta?.pastor || '').trim(),
              worshipTimes: (draft.churchMeta?.worshipTimes || '').trim(),
              homepageUrl: (draft.churchMeta?.homepageUrl || '').trim(),
              sermonUrl: (draft.churchMeta?.sermonUrl || '').trim(),
              programsUrl: (draft.churchMeta?.programsUrl || '').trim(),
              newsUrl: (draft.churchMeta?.newsUrl || '').trim(),
            }
          : null,
      motto: draft.motto.trim(),
      favoriteVerse: draft.favoriteVerse.trim(),
      readingGoalPerDay: Math.max(1, Math.min(20, Number(draft.readingGoalPerDay) || 3)),
    };

    if (mode === 'create') {
      onCreateProfile(cleaned);
      onClose();
    } else {
      onSaveProfile(cleaned);
      onClose();
    }
  };

  const handleDownloadBackup = () => {
    try {
      const data = exportPersonalBackup(activeProfileId);
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const d = new Date();
      const ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
        d.getDate()
      ).padStart(2, '0')}`;
      const safeName = (profile?.name || '프로필').replace(/[\\/:*?"<>|\s]+/g, '_');
      a.href = url;
      a.download = `말씀성경_${safeName}_백업_${ymd}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      onNotify?.(`"${profile?.name || '현재 프로필'}" 백업(JSON)을 저장했습니다.`);
    } catch {
      onNotify?.('백업 파일을 만들지 못했습니다.');
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    await onDeleteProfile(activeProfileId);
    onClose();
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="사용자 프로필 관리"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-panel" style={{ maxWidth: 540, maxHeight: '90vh' }}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Users size={19} style={{ color: 'var(--accent)' }} />
            <div>
              <h2 className="modal-title" style={{ margin: 0 }}>
                사용자 프로필
              </h2>
              <p style={{ margin: 0, fontSize: 12.5, color: 'var(--text-muted)' }}>
                프로필별로 화면 설정·읽던 위치·밑줄·메모·통독표·S펜 필기가 따로 저장됩니다.
              </p>
            </div>
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label="닫기"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 15 }}>
          {/* Multi-Profile Switcher Bar */}
          <div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 8,
              }}
            >
              <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-secondary)' }}>
                프로필 전환 ({profiles.length}개)
              </span>
              <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                개역개정 성경 본문은 공유됩니다
              </span>
            </div>

            <div className="profile-switcher-strip">
              {profiles.map((p) => {
                const isActive = mode === 'edit' && p.id === activeProfileId;
                return (
                  <button
                    key={p.id}
                    id={`profile-switch-${p.id}`}
                    type="button"
                    className={`profile-chip ${isActive ? 'active' : ''}`}
                    onClick={() => handleSelectProfile(p)}
                  >
                    <ProfileAvatar profile={p} size={24} />
                    <span className="profile-chip-name">{p.name || '기본 프로필'}</span>
                    {isActive && <Check size={13} style={{ color: 'var(--accent)', flexShrink: 0 }} />}
                  </button>
                );
              })}

              <button
                id="profile-add-new-btn"
                type="button"
                className={`profile-chip profile-chip-add ${mode === 'create' ? 'active' : ''}`}
                onClick={handleStartCreate}
              >
                <Plus size={14} />
                <span>새 프로필</span>
              </button>
            </div>
          </div>

          {mode === 'create' && (
            <div
              style={{
                padding: '9px 12px',
                borderRadius: 10,
                backgroundColor: 'var(--accent-soft)',
                color: 'var(--accent)',
                fontSize: 12.5,
                fontWeight: 600,
              }}
            >
              새 프로필을 만들면 화면 설정·밑줄·메모·통독 진도·S펜 필기가 깨끗하게 새로 시작됩니다.
            </div>
          )}

          {/* Live Profile Preview Card */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 14,
              padding: '13px 15px',
              borderRadius: 'var(--radius-md)',
              backgroundColor: 'var(--bg-subtle)',
              border: '1px solid var(--border)',
            }}
          >
            <div style={{ position: 'relative', flexShrink: 0 }}>
              <ProfileAvatar profile={draft} size={60} />
              <button
                type="button"
                id="profile-photo-upload-btn"
                onClick={() => photoInputRef.current?.click()}
                title="프로필 사진 선택"
                style={{
                  position: 'absolute',
                  right: -4,
                  bottom: -4,
                  width: 25,
                  height: 25,
                  borderRadius: '50%',
                  backgroundColor: 'var(--bg-surface)',
                  border: '1px solid var(--border-strong)',
                  color: 'var(--text-primary)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  boxShadow: 'var(--shadow-sm)',
                }}
              >
                <Camera size={12} />
              </button>
              <input
                ref={photoInputRef}
                type="file"
                accept="image/*"
                style={{ display: 'none' }}
                onChange={handlePhotoChange}
              />
            </div>

            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>
                {draft.name.trim() || (mode === 'create' ? '새 프로필 이름 입력' : '기본 프로필')}
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
                {[draft.church.trim(), draft.favoriteVerse.trim()].filter(Boolean).join(' · ') ||
                  '출석 교회 · 애송 성구를 입력할 수 있습니다'}
              </div>
              {draft.motto.trim() && (
                <div
                  style={{
                    fontSize: 12.5,
                    color: 'var(--accent)',
                    marginTop: 5,
                    fontFamily: 'var(--font-serif)',
                    lineHeight: 1.4,
                  }}
                >
                  “{draft.motto.trim()}”
                </div>
              )}
            </div>

            {draft.avatarPhotoDataUrl && (
              <button
                type="button"
                className="icon-btn"
                title="프로필 사진 제거"
                onClick={() => setDraft((prev) => ({ ...prev, avatarPhotoDataUrl: '' }))}
              >
                <Trash2 size={15} />
              </button>
            )}
          </div>

          {photoError && (
            <div style={{ fontSize: 12.5, color: '#b83d32', marginTop: -8 }}>{photoError}</div>
          )}

          {/* Avatar Color & Badge Picker */}
          {!draft.avatarPhotoDataUrl && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-secondary)' }}>
                  아바타 색상
                </span>
                <div style={{ display: 'flex', gap: 8 }}>
                  {AVATAR_COLORS.map((c) => {
                    const active = draft.avatarColor === c.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        aria-label={c.label}
                        title={c.label}
                        onClick={() => setDraft((prev) => ({ ...prev, avatarColor: c.id }))}
                        style={{
                          width: 24,
                          height: 24,
                          borderRadius: '50%',
                          backgroundColor: c.id,
                          border: active ? '2.5px solid var(--text-primary)' : '1px solid rgba(0,0,0,0.12)',
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          color: '#fff',
                        }}
                      >
                        {active && <Check size={12} />}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-secondary)' }}>
                  아이콘 / 이니셜
                </span>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {AVATAR_EMOJIS.map((em) => {
                    const active = draft.avatarEmoji === em;
                    return (
                      <button
                        key={em || 'initial'}
                        type="button"
                        onClick={() => setDraft((prev) => ({ ...prev, avatarEmoji: em }))}
                        style={{
                          minWidth: 32,
                          height: 30,
                          padding: em ? '0 6px' : '0 9px',
                          borderRadius: 999,
                          fontSize: em ? 15 : 12,
                          fontWeight: 600,
                          border: active ? '1.5px solid var(--accent)' : '1px solid var(--border)',
                          backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-surface)',
                          color: active ? 'var(--accent)' : 'var(--text-secondary)',
                          cursor: 'pointer',
                        }}
                      >
                        {em || '첫 글자'}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Profile Form Fields */}
          <div className="profile-form-grid-2">
            <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-secondary)' }}>
                이름 / 닉네임
              </span>
              <input
                id="profile-name-input"
                type="text"
                className="text-input"
                placeholder="예: 은혜, 엄마, 설교준비"
                maxLength={24}
                value={draft.name}
                onChange={(e) => setDraft((prev) => ({ ...prev, name: e.target.value }))}
              />
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-secondary)' }}>
                출석 교회 선택
              </span>
              <select
                id="profile-church-preset-select"
                className="text-input"
                value={draft.churchId || (draft.church && draft.church !== '산호세 새누리교회' ? 'custom' : DEFAULT_CHURCH_ID)}
                onChange={(e) => {
                  const nextId = e.target.value;
                  const preset = CHURCH_PRESETS.find((c) => c.id === nextId);
                  if (preset) {
                    setDraft((prev) => ({
                      ...prev,
                      churchId: preset.id,
                      church: preset.name,
                      churchMeta: null,
                    }));
                  } else {
                    setDraft((prev) => ({
                      ...prev,
                      churchId: 'custom',
                      church: prev.church === '산호세 새누리교회' ? '' : prev.church,
                      churchMeta: prev.churchMeta || {
                        pastor: '',
                        worshipTimes: '',
                        homepageUrl: '',
                        sermonUrl: '',
                        programsUrl: '',
                        newsUrl: '',
                      },
                    }));
                  }
                }}
              >
                {CHURCH_PRESETS.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} (기본)
                  </option>
                ))}
                <option value="custom">직접 입력 (다른 교회)</option>
              </select>
            </label>
          </div>

          {/* Registered Church Summary or Custom Church URLs */}
          {(draft.churchId ||
            (draft.church && draft.church !== '산호세 새누리교회' ? 'custom' : DEFAULT_CHURCH_ID)) ===
          'custom' ? (
            <div
              style={{
                padding: '10px 12px',
                borderRadius: 'var(--radius-md)',
                backgroundColor: 'var(--bg-subtle)',
                border: '1px solid var(--border)',
                display: 'flex',
                flexDirection: 'column',
                gap: 7,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700, color: 'var(--accent)' }}>
                <Building2 size={13} /> 출석 교회 상세 정보 (내 교회 허브 연동)
              </div>
              <div className="profile-form-grid-2">
                <input
                  id="profile-church-input"
                  type="text"
                  className="text-input"
                  placeholder="교회 이름 (예: 사랑의교회)"
                  maxLength={36}
                  value={draft.church}
                  onChange={(e) => setDraft((prev) => ({ ...prev, church: e.target.value }))}
                />
                <input
                  type="text"
                  className="text-input"
                  placeholder="담임목사 · 부서 (선택)"
                  maxLength={36}
                  value={draft.churchMeta?.pastor || ''}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      churchMeta: { ...(prev.churchMeta || {}), pastor: e.target.value },
                    }))
                  }
                />
              </div>
              <input
                type="url"
                className="text-input"
                placeholder="교회 홈페이지 또는 주보 링크 (https://...)"
                value={draft.churchMeta?.homepageUrl || ''}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    churchMeta: { ...(prev.churchMeta || {}), homepageUrl: e.target.value },
                  }))
                }
              />
              <div className="profile-form-grid-2">
                <input
                  type="url"
                  className="text-input"
                  placeholder="설교 유튜브·영상 링크 (선택)"
                  value={draft.churchMeta?.sermonUrl || ''}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      churchMeta: { ...(prev.churchMeta || {}), sermonUrl: e.target.value },
                    }))
                  }
                />
                <input
                  type="url"
                  className="text-input"
                  placeholder="프로그램 신청 링크 (선택)"
                  value={draft.churchMeta?.programsUrl || ''}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      churchMeta: { ...(prev.churchMeta || {}), programsUrl: e.target.value },
                    }))
                  }
                />
              </div>
            </div>
          ) : (
            <div
              style={{
                padding: '9px 11px',
                borderRadius: 'var(--radius-md)',
                backgroundColor: 'var(--accent-soft)',
                color: 'var(--accent)',
                fontSize: 12,
                lineHeight: 1.45,
                display: 'flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <Building2 size={15} style={{ flexShrink: 0 }} />
              <span>
                <strong>산호세 새누리교회 (NCBC)</strong> · Church Center · 설교 채널 · 예배 안내가 상단 <strong>[교회]</strong> 허브에 자동 연결됩니다.
              </span>
            </div>
          )}

          <div className="profile-form-grid-goal">
            <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-secondary)' }}>
                애송 성구
              </span>
              <input
                id="profile-verse-input"
                type="text"
                className="text-input"
                placeholder="예: 시편 23:1, 빌립보서 4:13"
                maxLength={40}
                value={draft.favoriteVerse}
                onChange={(e) => setDraft((prev) => ({ ...prev, favoriteVerse: e.target.value }))}
              />
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-secondary)' }}>
                하루 통독 목표
              </span>
              <select
                id="profile-goal-select"
                className="text-input"
                value={draft.readingGoalPerDay}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, readingGoalPerDay: Number(e.target.value) }))
                }
              >
                {[1, 2, 3, 4, 5, 7, 10].map((n) => (
                  <option key={n} value={n}>
                    하루 {n}장
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-secondary)' }}>
              올해의 말씀 · 기도제목
            </span>
            <input
              id="profile-motto-input"
              type="text"
              className="text-input"
              placeholder="예: 범사에 감사하며 말씀과 동행하는 한 해"
              maxLength={80}
              value={draft.motto}
              onChange={(e) => setDraft((prev) => ({ ...prev, motto: e.target.value }))}
            />
          </label>

          {/* App Code Version Selector (per-profile deployed build launcher) */}
          <div
            style={{
              padding: '12px 12px',
              borderRadius: 'var(--radius-md)',
              backgroundColor: 'var(--bg-subtle)',
              border: '1px solid var(--border)',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                flexWrap: 'wrap',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 700 }}>
                <GitBranch size={14} style={{ color: 'var(--accent)' }} />
                <span>실행할 앱 코드 버전</span>
              </div>
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  padding: '2px 8px',
                  borderRadius: 999,
                  backgroundColor: 'var(--accent-soft)',
                  color: 'var(--accent)',
                }}
              >
                현재 실행 중: {runningVersionId === 'latest' ? `최신 (${latestTag})` : runningVersionId}
              </span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {versionList.map((ver) => {
                const selected = (draft.codeVersion || 'latest') === ver.id;
                const isRunning = runningVersionId === ver.id;
                return (
                  <button
                    key={ver.id}
                    id={`profile-version-opt-${ver.id}`}
                    type="button"
                    onClick={() => setDraft((prev) => ({ ...prev, codeVersion: ver.id }))}
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      justifyContent: 'space-between',
                      gap: 8,
                      textAlign: 'left',
                      padding: '8px 10px',
                      borderRadius: 10,
                      border: selected ? '1.5px solid var(--accent)' : '1px solid var(--border)',
                      backgroundColor: selected ? 'var(--bg-surface)' : 'transparent',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-primary)' }}>
                          {ver.label}
                        </span>
                        {ver.commit && (
                          <span
                            style={{
                              fontSize: 10.5,
                              fontFamily: 'monospace',
                              color: 'var(--text-muted)',
                            }}
                          >
                            {ver.commit}
                          </span>
                        )}
                        {isRunning && (
                          <span
                            style={{
                              fontSize: 10,
                              fontWeight: 700,
                              color: 'var(--sage)',
                            }}
                          >
                            ● 실행 중
                          </span>
                        )}
                      </div>
                      {ver.summary && (
                        <div
                          style={{
                            fontSize: 11.5,
                            color: 'var(--text-secondary)',
                            marginTop: 2,
                            lineHeight: 1.4,
                          }}
                        >
                          {ver.summary}
                        </div>
                      )}
                    </div>
                    {selected && (
                      <Check size={15} style={{ color: 'var(--accent)', flexShrink: 0, marginTop: 2 }} />
                    )}
                  </button>
                );
              })}
            </div>

            {mode === 'edit' && (draft.codeVersion || 'latest') !== runningVersionId && (
              <button
                id="profile-launch-version-btn"
                type="button"
                className="btn-primary"
                disabled={Boolean(launchingVer)}
                style={{ width: '100%', justifyContent: 'center', padding: '8px 12px', fontSize: 12.5 }}
                onClick={async () => {
                  const targetVer = draft.codeVersion || 'latest';
                  setLaunchingVer(targetVer);
                  await onLaunchCodeVersion?.(targetVer, {
                    ...draft,
                    name: draft.name.trim() || '기본 프로필',
                    church: draft.church.trim(),
                    motto: draft.motto.trim(),
                    favoriteVerse: draft.favoriteVerse.trim(),
                    readingGoalPerDay: Math.max(1, Math.min(20, Number(draft.readingGoalPerDay) || 3)),
                    codeVersion: targetVer,
                  });
                  setLaunchingVer('');
                }}
              >
                <Play size={13} fill="currentColor" />
                <span>
                  {launchingVer
                    ? `${launchingVer} 버전으로 전환 중...`
                    : `${draft.codeVersion === 'latest' ? `최신 (${latestTag})` : draft.codeVersion} 버전으로 바로 실행`}
                </span>
              </button>
            )}

            <div style={{ fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.45 }}>
              성경 본문·묵상·하이라이트·S펜 필기는 모든 버전에서 공유되며, 이전 버전 실행 중에도 프로필 설정에서 언제든 최신 버전으로 돌아올 수 있습니다.
            </div>
          </div>

          {/* Activity Stats Strip (for current active profile) */}
          {mode === 'edit' && stats && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(4, 1fr)',
                gap: 8,
                padding: '10px 12px',
                borderRadius: 'var(--radius-md)',
                backgroundColor: 'var(--bg-subtle)',
                border: '1px solid var(--border)',
                textAlign: 'center',
              }}
            >
              <div>
                <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--sage)' }}>
                  {stats.readCount}장
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>읽은 장</div>
              </div>
              <div>
                <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--accent)' }}>
                  {stats.highlightCount}
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>표시 구절</div>
              </div>
              <div>
                <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)' }}>
                  {stats.noteCount}
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>묵상 노트</div>
              </div>
              <div>
                <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)' }}>
                  {stats.recordingCount + stats.sheetCount}
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>녹음·악보</div>
              </div>
            </div>
          )}

          {/* Actions */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 8,
              paddingTop: 6,
              borderTop: '1px solid var(--border)',
            }}
          >
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {mode === 'edit' && (
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={handleDownloadBackup}
                  title="현재 프로필 설정 및 묵상 기록 JSON 백업"
                  style={{ fontSize: 12.5, padding: '7px 10px' }}
                >
                  <Download size={14} />
                  <span>백업</span>
                </button>
              )}
              {mode === 'edit' && profiles.length > 1 && (
                <button
                  type="button"
                  id="profile-delete-btn"
                  className="btn-ghost-danger"
                  onClick={handleConfirmDelete}
                  style={{ fontSize: 12.5, padding: '7px 10px' }}
                >
                  <Trash2 size={14} />
                  <span>{confirmDelete ? '정말 삭제' : '프로필 삭제'}</span>
                </button>
              )}
            </div>

            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  if (mode === 'create') {
                    setMode('edit');
                    setDraft({ ...DEFAULT_PROFILE, ...(profile || {}) });
                  } else {
                    onClose();
                  }
                }}
              >
                취소
              </button>
              <button id="profile-save-btn" type="submit" className="btn-primary">
                <Check size={15} />
                <span>{mode === 'create' ? '프로필 만들기' : '프로필 저장'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
