import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownToLine,
  Check,
  Download,
  FolderOpen,
  HardDrive,
  Mic,
  Minus,
  Pause,
  Play,
  Plus,
  Share2,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { formatChapterLabel } from '../data/booksMeta';
import {
  canShareAudioFile,
  downloadAudioBlob,
  formatDuration,
  sanitizeAudioFilename,
  saveBlobToDirectoryHandle,
  saveBlobWithFilePicker,
  shareAudioBlob,
  supportsDirectoryPicker,
  supportsSaveFilePicker,
} from '../utils/audioRecording';

/**
 * Slim sticky bar shown under the top bar while recording so the user can read the chapter aloud
 * without blocking the Bible text. Includes live auto-scroll toggle, speed control, and voice-sync mode.
 */
export function ActiveRecordingBar({
  bookId,
  chapter,
  status, // 'recording' | 'paused'
  elapsedSec,
  level,
  autoScrollEnabled,
  autoScrollSpeed,
  autoScrollVoiceSync,
  isVoiceActive = false,
  trackedVerse = 0,
  onToggleAutoScroll,
  onChangeAutoScrollSpeed,
  onToggleAutoScrollVoiceSync,
  onNudgeScrollDown,
  onTogglePause,
  onStop,
  onCancel,
}) {
  const isPaused = status === 'paused';
  const speed = Math.min(3.0, Math.max(0.5, autoScrollSpeed || 1));
  const speedLabel = `${speed.toFixed(2).replace(/\.00$/, '.0').replace(/0$/, '')}x`;

  return (
    <div className="recording-sticky-bar" role="region" aria-label="성경 낭독 녹음 진행 중">
      <div className="recording-bar-row">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          <span className={`rec-dot ${isPaused ? 'paused' : ''}`} aria-hidden="true" />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 13, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {formatChapterLabel(bookId, chapter)}
              {trackedVerse > 0 ? ` ${trackedVerse}절` : ''} {isPaused ? '일시정지' : '녹음 중'}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 2 }}>
              <span
                style={{
                  fontSize: 12,
                  fontVariantNumeric: 'tabular-nums',
                  color: 'var(--text-secondary)',
                  fontWeight: 600,
                }}
              >
                {formatDuration(elapsedSec)}
              </span>
              <span className="rec-meter-track" aria-hidden="true">
                <span
                  className="rec-meter-fill"
                  style={{ width: `${Math.min(100, Math.max(8, Math.round(level * 100)))}%` }}
                />
              </span>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
          <button
            id="rec-pause-resume-btn"
            type="button"
            className="btn-secondary"
            style={{ padding: '6px 10px', fontSize: 12.5 }}
            onClick={onTogglePause}
            aria-label={isPaused ? '녹음 재개' : '일시정지'}
          >
            {isPaused ? <Play size={14} /> : <Pause size={14} />}
            <span>{isPaused ? '재개' : '일시정지'}</span>
          </button>

          <button
            id="rec-stop-btn"
            type="button"
            className="btn-primary"
            style={{ padding: '6px 11px', fontSize: 12.5, backgroundColor: 'var(--danger)' }}
            onClick={onStop}
          >
            <Square size={13} fill="currentColor" />
            <span>정지·저장</span>
          </button>

          <button
            type="button"
            className="icon-btn"
            style={{ width: 30, height: 30 }}
            aria-label="녹음 취소"
            title="녹음 취소"
            onClick={onCancel}
          >
            <X size={16} />
          </button>
        </div>
      </div>

      {/* Live Auto-Scroll Control Row */}
      <div className="recording-autoscroll-row">
        <button
          id="rec-autoscroll-toggle"
          type="button"
          className={`rec-scroll-pill ${autoScrollEnabled ? 'active' : ''}`}
          onClick={onToggleAutoScroll}
          aria-pressed={autoScrollEnabled}
        >
          <ArrowDownToLine size={13} />
          <span>자동 스크롤 {autoScrollEnabled ? 'ON' : 'OFF'}</span>
        </button>

        {autoScrollEnabled && (
          <>
            <button
              id="rec-voice-sync-toggle"
              type="button"
              className={`rec-scroll-pill ${autoScrollVoiceSync ? 'voice-on' : ''}`}
              onClick={onToggleAutoScrollVoiceSync}
              title={
                autoScrollVoiceSync
                  ? '소리 내어 읽을 때만 스크롤하고 멈추면 정지합니다. 누르면 일정 속도로 전환'
                  : '말소리와 관계없이 계속 스크롤합니다. 누르면 음성 연동으로 전환'
              }
            >
              <Mic size={12} />
              <span>{autoScrollVoiceSync ? '음성 연동' : '일정 속도'}</span>
              {autoScrollVoiceSync && !isPaused && (
                <span
                  className={`rec-voice-dot ${isVoiceActive ? 'speaking' : ''}`}
                  aria-hidden="true"
                />
              )}
            </button>

            <div className="rec-speed-group" aria-label="자동 스크롤 속도 조절">
              <button
                id="rec-scroll-slower"
                type="button"
                className="rec-speed-btn"
                aria-label="스크롤 느리게"
                disabled={speed <= 0.5}
                onClick={() =>
                  onChangeAutoScrollSpeed(Math.max(0.5, Math.round((speed - 0.25) * 100) / 100))
                }
              >
                <Minus size={12} />
              </button>
              <span className="rec-speed-val">{speedLabel}</span>
              <button
                id="rec-scroll-faster"
                type="button"
                className="rec-speed-btn"
                aria-label="스크롤 빠르게"
                disabled={speed >= 3.0}
                onClick={() =>
                  onChangeAutoScrollSpeed(Math.min(3.0, Math.round((speed + 0.25) * 100) / 100))
                }
              >
                <Plus size={12} />
              </button>
            </div>

            <button
              id="rec-nudge-down-btn"
              type="button"
              className="rec-scroll-pill"
              onClick={onNudgeScrollDown}
              title="다음 절로 즉시 이동 (또는 원하는 절을 직접 탭하세요)"
            >
              <span>▼ 다음 절</span>
            </button>
          </>
        )}
      </div>
    </div>
  );
}

/**
 * Slim sticky bar for real-time Korean Speech-to-Text Follow-Reading mode (runs without MediaRecorder,
 * so Android Chrome's SpeechRecognition tracks the exact words being read aloud in real time).
 */
export function FollowReadingBar({
  bookId,
  chapter,
  trackedVerse = 0,
  heardText = '',
  onNextVerse,
  onStop,
}) {
  return (
    <div className="recording-sticky-bar follow-reading-bar" role="region" aria-label="실시간 따라읽기 진행 중">
      <div className="recording-bar-row">
        <div style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0, flex: 1 }}>
          <span
            className="rec-voice-dot speaking"
            style={{ width: 9, height: 9, flexShrink: 0 }}
            aria-hidden="true"
          />
          <div style={{ minWidth: 0, flex: 1 }}>
            <div
              style={{
                fontSize: 13,
                fontWeight: 700,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              실시간 따라읽기 · {formatChapterLabel(bookId, chapter)}
              {trackedVerse > 0 ? ` ${trackedVerse}절` : ''}
            </div>
            <div
              style={{
                fontSize: 11.5,
                color: 'var(--text-secondary)',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                marginTop: 1,
              }}
            >
              {heardText ? `인식: "${heardText}"` : '소리 내어 읽으면 해당 구절을 실시간으로 찾습니다 (절 탭으로 위치 맞춤)'}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
          <button
            id="follow-next-verse-btn"
            type="button"
            className="rec-scroll-pill"
            onClick={onNextVerse}
            title="다음 절로 이동"
          >
            <span>▼ 다음 절</span>
          </button>
          <button
            id="follow-stop-btn"
            type="button"
            className="btn-secondary"
            style={{ padding: '5px 10px', fontSize: 12 }}
            onClick={onStop}
          >
            <X size={13} />
            <span>종료</span>
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Modal shown after stopping a recording: preview audio, edit filename, choose storage location
 * (File System Access folder picker / Android-iOS Share Sheet / Device Download / In-app Archive).
 */
export function SaveRecordingModal({
  draft, // { blob, ext, mimeType, durationSec, bookId, chapter, createdAt }
  preferredDirHandle,
  onSelectPreferredFolder,
  onSaveToArchive,
  onNotify,
  onClose,
}) {
  const chapterLabel = formatChapterLabel(draft.bookId, draft.chapter);
  const defaultBase = useMemo(() => {
    const d = new Date(draft.createdAt);
    const ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate()
    ).padStart(2, '0')}`;
    return `${chapterLabel.replace(/\s+/g, '_')}_${ymd}`;
  }, [chapterLabel, draft.createdAt]);

  const [filenameBase, setFilenameBase] = useState(defaultBase);
  const [alsoArchive, setAlsoArchive] = useState(true);
  const [archivedSaved, setArchivedSaved] = useState(false);
  const [savingAction, setSavingAction] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const previewUrl = useMemo(() => URL.createObjectURL(draft.blob), [draft.blob]);
  useEffect(() => () => URL.revokeObjectURL(previewUrl), [previewUrl]);

  const finalFilename = sanitizeAudioFilename(filenameBase, draft.ext);
  const hasFilePicker = supportsSaveFilePicker();
  const hasDirPicker = supportsDirectoryPicker();
  const canShare = useMemo(() => {
    const f = new File([draft.blob], finalFilename, { type: draft.mimeType || 'audio/webm' });
    return canShareAudioFile(f);
  }, [draft.blob, draft.mimeType, finalFilename]);

  const ensureArchivedIfChecked = async () => {
    if (!alsoArchive || archivedSaved) return;
    await onSaveToArchive({
      id: `rec_${draft.createdAt || Date.now()}`,
      bookId: draft.bookId,
      chapter: draft.chapter,
      filename: finalFilename,
      ext: draft.ext,
      mimeType: draft.mimeType,
      durationSec: draft.durationSec,
      sizeBytes: draft.blob.size,
      createdAt: draft.createdAt || Date.now(),
      blob: draft.blob,
    });
    setArchivedSaved(true);
  };

  const handleChooseFolderAndSave = async () => {
    setErrorMsg('');
    setSavingAction('picker');
    try {
      const res = await saveBlobWithFilePicker(draft.blob, finalFilename, draft.ext);
      if (res.saved) {
        await ensureArchivedIfChecked();
        onNotify(`"${res.filename}" 파일을 선택한 폴더에 저장했습니다.`);
        onClose();
      }
    } catch (err) {
      setErrorMsg(err?.message || '폴더 저장 중 오류가 발생했습니다.');
    } finally {
      setSavingAction('');
    }
  };

  const handleSaveToRememberedFolder = async () => {
    if (!preferredDirHandle) return;
    setErrorMsg('');
    setSavingAction('dir');
    try {
      const res = await saveBlobToDirectoryHandle(preferredDirHandle, draft.blob, finalFilename);
      await ensureArchivedIfChecked();
      onNotify(`"${res.folderName}/${res.filename}"에 저장했습니다.`);
      onClose();
    } catch (err) {
      setErrorMsg(err?.message || '지정 폴더에 저장하지 못했습니다.');
    } finally {
      setSavingAction('');
    }
  };

  const handleShareToLocation = async () => {
    setErrorMsg('');
    setSavingAction('share');
    try {
      const res = await shareAudioBlob(draft.blob, finalFilename, `${chapterLabel} 성경 낭독`);
      if (res.shared) {
        await ensureArchivedIfChecked();
        onNotify(`"${finalFilename}" 파일을 공유/저장했습니다.`);
        onClose();
      }
    } catch (err) {
      setErrorMsg(err?.message || '파일 공유 시트를 열지 못했습니다.');
    } finally {
      setSavingAction('');
    }
  };

  const handleDownloadDirect = async () => {
    setErrorMsg('');
    setSavingAction('download');
    try {
      downloadAudioBlob(draft.blob, finalFilename);
      await ensureArchivedIfChecked();
      onNotify(`"${finalFilename}" 파일을 기기 다운로드 폴더에 저장했습니다.`);
      onClose();
    } catch (err) {
      setErrorMsg(err?.message || '파일 다운로드에 실패했습니다.');
    } finally {
      setSavingAction('');
    }
  };

  const handleArchiveOnly = async () => {
    setErrorMsg('');
    setSavingAction('archive');
    try {
      await onSaveToArchive({
        id: `rec_${draft.createdAt || Date.now()}`,
        bookId: draft.bookId,
        chapter: draft.chapter,
        filename: finalFilename,
        ext: draft.ext,
        mimeType: draft.mimeType,
        durationSec: draft.durationSec,
        sizeBytes: draft.blob.size,
        createdAt: draft.createdAt || Date.now(),
        blob: draft.blob,
      });
      onNotify(`"${finalFilename}" 녹음을 내 보관함에 저장했습니다.`);
      onClose();
    } catch (err) {
      setErrorMsg(err?.message || '보관함 저장에 실패했습니다.');
    } finally {
      setSavingAction('');
    }
  };

  const sizeKb = Math.max(1, Math.round(draft.blob.size / 1024));

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-panel"
        style={{ width: 'min(540px, 100%)' }}
        role="dialog"
        aria-modal="true"
        aria-label="성경 낭독 녹음 파일 저장"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2>낭독 녹음 저장 · {chapterLabel}</h2>
          <button type="button" className="icon-btn" aria-label="닫기" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Audio Preview */}
          <div className="study-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, color: 'var(--text-secondary)' }}>
              <span>녹음 길이: <strong>{formatDuration(draft.durationSec)}</strong></span>
              <span>용량: <strong>{sizeKb >= 1024 ? `${(sizeKb / 1024).toFixed(1)} MB` : `${sizeKb} KB`}</strong> ({draft.ext.toUpperCase()})</span>
            </div>
            <audio controls src={previewUrl} style={{ width: '100%', height: 40 }} />
          </div>

          {/* Custom Filename */}
          <div>
            <label className="setting-group-label" htmlFor="recording-filename-input">
              저장할 파일 이름
            </label>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <input
                id="recording-filename-input"
                type="text"
                value={filenameBase}
                onChange={(e) => setFilenameBase(e.target.value)}
                placeholder="예: 창세기_1장_아침묵상"
                className="search-input"
                style={{ height: 42, padding: '0 12px', fontSize: 14, flex: 1 }}
              />
              <span
                style={{
                  padding: '0 10px',
                  height: 42,
                  borderRadius: 10,
                  backgroundColor: 'var(--bg-subtle)',
                  border: '1px solid var(--border)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  fontSize: 13,
                  fontWeight: 700,
                  color: 'var(--text-secondary)',
                }}
              >
                .{draft.ext}
              </span>
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 5 }}>
              최종 파일명: <strong>{finalFilename}</strong>
            </div>
          </div>

          {/* Preferred Folder Selector (when File System Access Directory Picker is supported) */}
          {hasDirPicker && (
            <div className="study-card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--accent)' }}>지정 저장 폴더</div>
                <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {preferredDirHandle ? `📂 ${preferredDirHandle.name}` : '아직 지정된 폴더가 없습니다'}
                </div>
              </div>
              <button
                type="button"
                className="btn-secondary"
                style={{ padding: '6px 11px', fontSize: 12.5, flexShrink: 0 }}
                onClick={onSelectPreferredFolder}
              >
                <FolderOpen size={14} />
                폴더 선택
              </button>
            </div>
          )}

          {/* Save Destination Buttons */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
            <div className="setting-group-label" style={{ marginBottom: 0 }}>
              핸드폰 / 기기 저장 위치 선택
            </div>

            {preferredDirHandle && (
              <button
                type="button"
                className="btn-primary"
                disabled={Boolean(savingAction)}
                style={{ width: '100%', padding: '11px' }}
                onClick={handleSaveToRememberedFolder}
              >
                <FolderOpen size={16} />
                지정 폴더({preferredDirHandle.name})에 바로 저장
              </button>
            )}

            {hasFilePicker && (
              <button
                id="rec-save-file-picker-btn"
                type="button"
                className="btn-primary"
                disabled={Boolean(savingAction)}
                style={{ width: '100%', padding: '11px' }}
                onClick={handleChooseFolderAndSave}
              >
                <FolderOpen size={16} />
                저장 위치·폴더 직접 골라서 저장
              </button>
            )}

            {canShare && (
              <button
                id="rec-share-location-btn"
                type="button"
                className={hasFilePicker ? 'btn-secondary' : 'btn-primary'}
                disabled={Boolean(savingAction)}
                style={{ width: '100%', padding: '11px' }}
                onClick={handleShareToLocation}
              >
                <Share2 size={16} />
                내 파일 / 드라이브 / 폴더 선택해 저장 (공유)
              </button>
            )}

            <button
              id="rec-download-device-btn"
              type="button"
              className={!hasFilePicker && !canShare ? 'btn-primary' : 'btn-secondary'}
              disabled={Boolean(savingAction)}
              style={{ width: '100%', padding: '11px' }}
              onClick={handleDownloadDirect}
            >
              <Download size={16} />
              기기 다운로드 폴더에 저장 ({finalFilename})
            </button>

            <button
              id="rec-archive-only-btn"
              type="button"
              className="btn-secondary"
              disabled={Boolean(savingAction)}
              style={{ width: '100%', padding: '10px', fontSize: 13 }}
              onClick={handleArchiveOnly}
            >
              <HardDrive size={15} />
              앱 내 보관함(내 보관함 → 녹음)에만 저장
            </button>
          </div>

          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              fontSize: 12.5,
              color: 'var(--text-secondary)',
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              checked={alsoArchive}
              onChange={(e) => setAlsoArchive(e.target.checked)}
              style={{ width: 16, height: 16, accentColor: 'var(--accent)' }}
            />
            <span>파일로 저장할 때 앱 내 보관함에도 함께 기록 남기기</span>
            {archivedSaved && <Check size={14} style={{ color: 'var(--sage)' }} />}
          </label>

          {!hasFilePicker && (
            <div
              style={{
                padding: '9px 12px',
                borderRadius: 10,
                backgroundColor: 'var(--bg-subtle)',
                fontSize: 11.5,
                color: 'var(--text-muted)',
                lineHeight: 1.55,
              }}
            >
              안드로이드 크롬/삼성 인터넷에서 매번 폴더를 직접 고르려면 <strong>「내 파일 / 드라이브 / 폴더 선택해 저장 (공유)」</strong>을
              이용하시거나, 크롬 설정 → 다운로드 → <strong>「파일 저장 위치 묻기」</strong>를 켜두시면 다운로드 시 원하는 폴더를 직접 선택할 수 있습니다.
            </div>
          )}

          {errorMsg && (
            <div
              style={{
                padding: '10px 13px',
                borderRadius: 10,
                backgroundColor: 'var(--danger-soft)',
                color: 'var(--danger)',
                fontSize: 13,
              }}
            >
              {errorMsg}
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button type="button" className="btn-ghost-danger" onClick={onClose}>
              <Trash2 size={14} />
              저장하지 않고 닫기
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
