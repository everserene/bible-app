/* Audio recording & file-saving helpers for Bible reading narration:
   - Picks best browser-supported audio MIME type (.m4a / .webm / .ogg)
   - Supports choosing folder/path via File System Access API (showSaveFilePicker / showDirectoryPicker)
   - Supports Android/iOS native Share Sheet (Web Share API with files) to save into My Files / Drive / etc.
   - Supports standard direct download with custom filename */

export function pickSupportedAudioMime() {
  if (typeof MediaRecorder === 'undefined') {
    return { mimeType: 'audio/webm', ext: 'webm' };
  }
  const candidates = [
    { mimeType: 'audio/mp4;codecs=mp4a.40.2', ext: 'm4a' },
    { mimeType: 'audio/mp4', ext: 'm4a' },
    { mimeType: 'audio/webm;codecs=opus', ext: 'webm' },
    { mimeType: 'audio/webm', ext: 'webm' },
    { mimeType: 'audio/ogg;codecs=opus', ext: 'ogg' },
  ];
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c.mimeType)) {
      return c;
    }
  }
  return { mimeType: '', ext: 'webm' };
}

export function sanitizeAudioFilename(rawName, ext = 'webm') {
  const cleanBase = String(rawName || '')
    .trim()
    .replace(/\.(m4a|webm|ogg|mp3|wav)$/i, '')
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, '_')
    .slice(0, 80);
  const safeBase = cleanBase || `성경녹음_${new Date().toISOString().slice(0, 10)}`;
  return `${safeBase}.${ext}`;
}

export function formatDuration(seconds) {
  const s = Math.max(0, Math.floor(seconds || 0));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function supportsSaveFilePicker() {
  return typeof window !== 'undefined' && typeof window.showSaveFilePicker === 'function';
}

export function supportsDirectoryPicker() {
  return typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function';
}

export function canShareAudioFile(file) {
  try {
    return (
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      typeof navigator.canShare === 'function' &&
      navigator.canShare({ files: [file] })
    );
  } catch {
    return false;
  }
}

/**
 * Save audio Blob directly to a user-selected folder & filename via File System Access API.
 * Returns { saved: boolean, cancelled?: boolean, filename: string }.
 */
export async function saveBlobWithFilePicker(blob, filename, ext) {
  if (!supportsSaveFilePicker()) {
    throw new Error('이 브라우저는 저장 위치 직접 선택(showSaveFilePicker)을 지원하지 않습니다.');
  }
  const acceptMap =
    ext === 'm4a'
      ? { 'audio/mp4': ['.m4a'] }
      : ext === 'ogg'
      ? { 'audio/ogg': ['.ogg'] }
      : { 'audio/webm': ['.webm'] };

  try {
    const handle = await window.showSaveFilePicker({
      suggestedName: filename,
      types: [
        {
          description: '성경 낭독 녹음 파일',
          accept: acceptMap,
        },
      ],
    });
    const writable = await handle.createWritable();
    await writable.write(blob);
    await writable.close();
    return { saved: true, filename: handle.name || filename };
  } catch (err) {
    if (err?.name === 'AbortError') {
      return { saved: false, cancelled: true, filename };
    }
    throw err;
  }
}

/**
 * Save audio Blob into a previously chosen FileSystemDirectoryHandle.
 */
export async function saveBlobToDirectoryHandle(dirHandle, blob, filename) {
  const perm = await dirHandle.requestPermission?.({ mode: 'readwrite' });
  if (perm && perm !== 'granted') {
    throw new Error('선택한 폴더에 쓰기 권한이 허용되지 않았습니다.');
  }
  const fileHandle = await dirHandle.getFileHandle(filename, { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(blob);
  await writable.close();
  return { saved: true, filename, folderName: dirHandle.name };
}

/**
 * Share audio Blob via native Android/iOS Share Sheet so user can pick My Files / Drive / folder.
 */
export async function shareAudioBlob(blob, filename, title = '성경 낭독 녹음') {
  const file = new File([blob], filename, { type: blob.type || 'audio/webm' });
  if (!canShareAudioFile(file)) {
    throw new Error('이 브라우저에서는 파일 공유 시트를 지원하지 않습니다.');
  }
  try {
    await navigator.share({
      title,
      files: [file],
    });
    return { shared: true };
  } catch (err) {
    if (err?.name === 'AbortError') {
      return { shared: false, cancelled: true };
    }
    throw err;
  }
}

/**
 * Standard browser file download with user's custom filename.
 */
export function downloadAudioBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
