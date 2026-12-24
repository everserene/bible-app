import React, { useRef, useState } from 'react';
import {
  CheckCircle2,
  Columns2,
  Download,
  ExternalLink,
  FileUp,
  FolderGit2,
  Globe,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  SAMPLE_JSON_TEMPLATE,
  SAMPLE_TXT_TEMPLATE,
  parseBibleBuffer,
  parseBibleFile,
} from '../utils/bibleParser';
import {
  DEFAULT_GITHUB_SOURCE,
  fetchChapterFromApi,
  fetchGithubRepoFile,
  parseGithubUrl,
} from '../utils/bibleApi';

export default function ImportModal({
  translations,
  activeSourceId,
  apiConfig,
  parallelMode,
  initialTab = 'github',
  onSelectSource,
  onToggleParallel,
  onSaveTranslation,
  onDeleteTranslation,
  onSaveApiConfig,
  onDisconnectApi,
  onClose,
}) {
  const [tab, setTab] = useState(initialTab); // 'github' | 'file' | 'api'
  const [label, setLabel] = useState('개역개정');
  const [parsedPreview, setParsedPreview] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [isParsing, setIsParsing] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef(null);

  // GitHub Repository Form State (pre-filled with user's repository)
  const [ghUrlInput, setGhUrlInput] = useState(
    `https://github.com/${DEFAULT_GITHUB_SOURCE.owner}/${DEFAULT_GITHUB_SOURCE.repo}/blob/${DEFAULT_GITHUB_SOURCE.branch}/${DEFAULT_GITHUB_SOURCE.path}`
  );
  const [ghRepoFull, setGhRepoFull] = useState(
    `${DEFAULT_GITHUB_SOURCE.owner}/${DEFAULT_GITHUB_SOURCE.repo}`
  );
  const [ghBranch, setGhBranch] = useState(DEFAULT_GITHUB_SOURCE.branch);
  const [ghPath, setGhPath] = useState(DEFAULT_GITHUB_SOURCE.path);
  const [ghToken, setGhToken] = useState('');
  const [ghLoading, setGhLoading] = useState(false);
  const [ghError, setGhError] = useState('');

  // API Form State
  const [apiMode, setApiMode] = useState(apiConfig?.mode || 'apibible');
  const [apiLabel, setApiLabel] = useState(apiConfig?.name || '개역개정 (API)');
  const [apiBaseUrl, setApiBaseUrl] = useState(
    apiConfig?.baseUrl || 'https://api.scripture.api.bible/v1'
  );
  const [apiKey, setApiKey] = useState(apiConfig?.apiKey || '');
  const [bibleId, setBibleId] = useState(apiConfig?.bibleId || '');
  const [urlTemplate, setUrlTemplate] = useState(
    apiConfig?.urlTemplate || 'https://your-bible-api.example.com/v1/nkrv/{bookId}/{chapter}'
  );
  const [authHeader, setAuthHeader] = useState(apiConfig?.authHeader || 'Authorization');
  const [apiTestState, setApiTestState] = useState({ status: 'idle', message: '', sample: '' });

  const handleGhUrlChange = (val) => {
    setGhUrlInput(val);
    const parsed = parseGithubUrl(val);
    if (parsed) {
      setGhRepoFull(`${parsed.owner}/${parsed.repo}`);
      setGhBranch(parsed.branch);
      setGhPath(parsed.path);
    }
  };

  const handleFetchFromGithub = async () => {
    setGhError('');
    setParsedPreview(null);
    const parts = ghRepoFull.trim().split('/').filter(Boolean);
    if (parts.length !== 2) {
      setGhError('저장소는 "소유자/저장소명" 형식(예: everserene/script)으로 입력해 주세요.');
      return;
    }
    const [owner, repo] = parts;
    setGhLoading(true);
    try {
      const { buffer, fileName } = await fetchGithubRepoFile({
        owner,
        repo,
        branch: ghBranch,
        path: ghPath,
        token: ghToken,
      });
      const parsed = parseBibleBuffer(buffer, fileName);
      setParsedPreview({
        ...parsed,
        fileName: `${owner}/${repo}/${ghPath}`,
        sourceMeta: `GitHub (${owner}/${repo}@${ghBranch})`,
      });
      setLabel('개역개정');
    } catch (err) {
      setGhError(err?.message || 'GitHub에서 파일을 불러오는 중 오류가 발생했습니다.');
    } finally {
      setGhLoading(false);
    }
  };

  const handleFile = async (file) => {
    if (!file) return;
    setErrorMsg('');
    setParsedPreview(null);
    setIsParsing(true);
    try {
      const result = await parseBibleFile(file);
      setParsedPreview({ ...result, fileName: file.name, sourceMeta: '로컬 파일' });
      if (file.name.includes('새번역')) setLabel('새번역');
      else if (file.name.includes('공동번역')) setLabel('공동번역');
      else setLabel('개역개정');
    } catch (err) {
      setErrorMsg(err?.message || '파일을 읽는 중 오류가 발생했습니다.');
    } finally {
      setIsParsing(false);
    }
  };

  const handleSaveParsed = async () => {
    if (!parsedPreview) return;
    const cleanName = label.trim() || '개역개정';
    const record = {
      id: `nkrv_${Date.now()}`,
      name: cleanName,
      sourceMeta: parsedPreview.sourceMeta || '로컬 파일',
      verseCount: parsedPreview.matchedVerses,
      bookCount: parsedPreview.matchedBooks,
      importedAt: Date.now(),
      books: parsedPreview.books,
    };
    await onSaveTranslation(record);
    setParsedPreview(null);
  };

  const buildApiPayload = () => ({
    mode: apiMode,
    name: apiLabel.trim() || '개역개정 (API)',
    baseUrl: apiBaseUrl.trim(),
    apiKey: apiKey.trim(),
    bibleId: bibleId.trim(),
    urlTemplate: urlTemplate.trim(),
    authHeader: authHeader.trim(),
  });

  const handleTestApi = async () => {
    setApiTestState({ status: 'testing', message: '창세기 1장을 요청하는 중입니다...', sample: '' });
    try {
      const cfg = buildApiPayload();
      const verses = await fetchChapterFromApi(cfg, 0, 1);
      setApiTestState({
        status: 'ok',
        message: `연결 성공! 창세기 1장 (${verses.length}절)을 정상적으로 수신했습니다.`,
        sample: verses[0] || '',
      });
    } catch (err) {
      setApiTestState({
        status: 'error',
        message: err?.message || 'API 연결에 실패했습니다.',
        sample: '',
      });
    }
  };

  const handleSaveApi = () => {
    const cfg = buildApiPayload();
    if (cfg.mode === 'apibible' && (!cfg.apiKey || !cfg.bibleId)) {
      setApiTestState({
        status: 'error',
        message: 'API Key와 Bible ID를 모두 입력해 주세요.',
        sample: '',
      });
      return;
    }
    if (cfg.mode === 'custom' && !cfg.urlTemplate) {
      setApiTestState({
        status: 'error',
        message: 'API 엔드포인트 URL 템플릿을 입력해 주세요.',
        sample: '',
      });
      return;
    }
    onSaveApiConfig(cfg);
  };

  const downloadTemplate = (filename, content, mime) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-panel"
        role="dialog"
        aria-modal="true"
        aria-label="개역개정 성경 본문 연결"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2>개역개정 본문 연결 · 관리</h2>
          <button type="button" className="icon-btn" aria-label="닫기" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {/* Connected Sources List */}
          {(translations.length > 0 || apiConfig) && (
            <div>
              <div className="setting-group-label">연결된 개역개정 본문</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {translations.map((tr) => {
                  const isActive = tr.id === activeSourceId;
                  return (
                    <div
                      key={tr.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                        padding: '12px 14px',
                        borderRadius: 12,
                        border: `1.5px solid ${isActive ? 'var(--accent)' : 'var(--border)'}`,
                        backgroundColor: isActive ? 'var(--accent-soft)' : 'var(--bg-page)',
                      }}
                    >
                      <div>
                        <div style={{ fontSize: 14.5, fontWeight: 700 }}>{tr.name}</div>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                          {tr.sourceMeta || '로컬 파일'} · {tr.bookCount}권 ·{' '}
                          {tr.verseCount.toLocaleString()}절
                        </div>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        {isActive ? (
                          <span
                            style={{
                              fontSize: 12.5,
                              fontWeight: 700,
                              color: 'var(--accent)',
                              padding: '5px 10px',
                            }}
                          >
                            사용 중
                          </span>
                        ) : (
                          <button
                            type="button"
                            className="btn-secondary"
                            style={{ padding: '6px 11px', fontSize: 12.5 }}
                            onClick={() => onSelectSource(tr.id)}
                          >
                            선택
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn-ghost-danger"
                          aria-label={`${tr.name} 삭제`}
                          onClick={() => onDeleteTranslation(tr.id)}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                  );
                })}

                {apiConfig && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      padding: '12px 14px',
                      borderRadius: 12,
                      border: `1.5px solid ${activeSourceId === 'api' ? 'var(--accent)' : 'var(--border)'}`,
                      backgroundColor: activeSourceId === 'api' ? 'var(--accent-soft)' : 'var(--bg-page)',
                    }}
                  >
                    <div>
                      <div style={{ fontSize: 14.5, fontWeight: 700 }}>
                        {apiConfig.name || '개역개정 (API)'}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                        {apiConfig.mode === 'apibible'
                          ? `API.Bible · ID: ${apiConfig.bibleId}`
                          : `REST API · ${apiConfig.urlTemplate}`}
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      {activeSourceId === 'api' ? (
                        <span
                          style={{
                            fontSize: 12.5,
                            fontWeight: 700,
                            color: 'var(--accent)',
                            padding: '5px 10px',
                          }}
                        >
                          사용 중
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="btn-secondary"
                          style={{ padding: '6px 11px', fontSize: 12.5 }}
                          onClick={() => onSelectSource('api')}
                        >
                          선택
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn-ghost-danger"
                        aria-label="API 연결 해제"
                        onClick={onDisconnectApi}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {translations.length > 1 && activeSourceId !== 'api' && (
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginTop: 10,
                    padding: '10px 14px',
                    borderRadius: 11,
                    backgroundColor: 'var(--bg-subtle)',
                    fontSize: 13.5,
                    cursor: 'pointer',
                  }}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600 }}>
                    <Columns2 size={16} style={{ color: 'var(--accent)' }} />
                    불러온 두 번역본 대조 읽기
                  </span>
                  <input
                    type="checkbox"
                    checked={parallelMode}
                    onChange={(e) => onToggleParallel(e.target.checked)}
                    style={{ width: 17, height: 17, accentColor: 'var(--accent)' }}
                  />
                </label>
              )}
            </div>
          )}

          {/* 3-Mode Switcher */}
          <div className="segmented-tabs" style={{ width: '100%' }}>
            <button
              id="connect-tab-github"
              type="button"
              className={`segmented-tab ${tab === 'github' ? 'active' : ''}`}
              style={{ flex: 1, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
              onClick={() => {
                setTab('github');
                setParsedPreview(null);
              }}
            >
              <FolderGit2 size={15} />
              GitHub 저장소
            </button>
            <button
              id="connect-tab-file"
              type="button"
              className={`segmented-tab ${tab === 'file' ? 'active' : ''}`}
              style={{ flex: 1, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
              onClick={() => {
                setTab('file');
                setParsedPreview(null);
              }}
            >
              <FileUp size={15} />
              로컬 파일
            </button>
            <button
              id="connect-tab-api"
              type="button"
              className={`segmented-tab ${tab === 'api' ? 'active' : ''}`}
              style={{ flex: 1, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
              onClick={() => {
                setTab('api');
                setParsedPreview(null);
              }}
            >
              <Globe size={15} />
              성경 API
            </button>
          </div>

          {/* Tab 1: GitHub Repository Direct Loader */}
          {tab === 'github' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <label className="setting-group-label" htmlFor="gh-url-input">
                  GitHub 파일 링크 붙여넣기 (자동 분석)
                </label>
                <input
                  id="gh-url-input"
                  type="text"
                  value={ghUrlInput}
                  onChange={(e) => handleGhUrlChange(e.target.value)}
                  placeholder="https://github.com/owner/repo/blob/main/path/to/bible_data.json"
                  className="search-input"
                  style={{ height: 40, padding: '0 12px', fontSize: 13.5 }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1.3fr 0.7fr', gap: 10 }}>
                <div>
                  <label className="setting-group-label" htmlFor="gh-repo-input">
                    저장소 (owner/repo)
                  </label>
                  <input
                    id="gh-repo-input"
                    type="text"
                    value={ghRepoFull}
                    onChange={(e) => setGhRepoFull(e.target.value)}
                    className="search-input"
                    style={{ height: 38, padding: '0 12px', fontSize: 13.5 }}
                  />
                </div>
                <div>
                  <label className="setting-group-label" htmlFor="gh-branch-input">
                    브랜치
                  </label>
                  <input
                    id="gh-branch-input"
                    type="text"
                    value={ghBranch}
                    onChange={(e) => setGhBranch(e.target.value)}
                    className="search-input"
                    style={{ height: 38, padding: '0 12px', fontSize: 13.5 }}
                  />
                </div>
              </div>

              <div>
                <label className="setting-group-label" htmlFor="gh-path-input">
                  파일 경로
                </label>
                <input
                  id="gh-path-input"
                  type="text"
                  value={ghPath}
                  onChange={(e) => setGhPath(e.target.value)}
                  className="search-input"
                  style={{ height: 38, padding: '0 12px', fontSize: 13.5 }}
                />
              </div>

              <div>
                <div
                  className="setting-group-label"
                  style={{ flexWrap: 'wrap', gap: 6, alignItems: 'center' }}
                >
                  <label htmlFor="gh-token-input">GitHub 토큰 (PAT · 프라이빗 필수)</label>
                  <a
                    href="https://github.com/settings/personal-access-tokens/new"
                    target="_blank"
                    rel="noreferrer"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      color: 'var(--accent)',
                      textDecoration: 'none',
                      fontSize: 12,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    토큰 발급 페이지
                    <ExternalLink size={12} />
                  </a>
                </div>
                <input
                  id="gh-token-input"
                  type="password"
                  value={ghToken}
                  onChange={(e) => setGhToken(e.target.value)}
                  placeholder="github_pat_... (퍼블릭 저장소면 비워두세요)"
                  className="search-input"
                  style={{ height: 40, padding: '0 12px', fontSize: 13.5 }}
                />
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 5, lineHeight: 1.5 }}>
                  GitHub Fine-grained PAT에서 대상 저장소(<code>{ghRepoFull || 'owner/repo'}</code>)의{' '}
                  <strong>Contents: Read-only</strong> 권한만 부여해 입력하시면 안전합니다. 한 번 불러온
                  본문은 브라우저 <code>IndexedDB</code>에 캐시되어 토큰을 다시 입력하지 않아도 오프라인으로 읽을 수 있습니다.
                </div>
              </div>

              {ghError && (
                <div
                  style={{
                    padding: '10px 14px',
                    borderRadius: 10,
                    backgroundColor: 'var(--danger-soft)',
                    color: 'var(--danger)',
                    fontSize: 13,
                    lineHeight: 1.55,
                    fontWeight: 500,
                  }}
                >
                  {ghError}
                </div>
              )}

              <button
                id="fetch-github-bible-btn"
                type="button"
                className="btn-primary"
                disabled={ghLoading}
                style={{ width: '100%', padding: '11px' }}
                onClick={handleFetchFromGithub}
              >
                <FolderGit2 size={16} />
                {ghLoading ? 'GitHub에서 파일을 불러와 분석하는 중...' : 'GitHub 저장소에서 불러오기'}
              </button>
            </div>
          )}

          {/* Tab 2: Local File Import */}
          {tab === 'file' && (
            <div>
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  handleFile(e.dataTransfer.files?.[0]);
                }}
                onClick={() => fileInputRef.current?.click()}
                style={{
                  border: `2px dashed ${isDragging ? 'var(--accent)' : 'var(--border-strong)'}`,
                  backgroundColor: isDragging ? 'var(--accent-soft)' : 'var(--bg-page)',
                  borderRadius: 14,
                  padding: '28px 20px',
                  textAlign: 'center',
                  cursor: 'pointer',
                  transition: 'all 0.16s ease',
                }}
              >
                <input
                  ref={fileInputRef}
                  id="bible-file-input"
                  type="file"
                  accept=".json,.txt,.csv,.tsv,.xml"
                  style={{ display: 'none' }}
                  onChange={(e) => handleFile(e.target.files?.[0])}
                />
                <FileUp size={28} style={{ color: 'var(--accent)', marginBottom: 8 }} />
                <div style={{ fontSize: 14.5, fontWeight: 700, marginBottom: 4 }}>
                  {isParsing
                    ? '개역개정 파일을 분석하는 중입니다...'
                    : '개역개정 파일을 이곳에 끌어놓거나 클릭해 선택하세요'}
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                  JSON · TXT (예: 창1:1 본문) · CSV · XML 지원 · UTF-8 및 EUC-KR 자동 인식
                </div>
              </div>

              {errorMsg && (
                <div
                  style={{
                    marginTop: 10,
                    padding: '10px 14px',
                    borderRadius: 10,
                    backgroundColor: 'var(--danger-soft)',
                    color: 'var(--danger)',
                    fontSize: 13,
                    fontWeight: 500,
                  }}
                >
                  {errorMsg}
                </div>
              )}

              <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ fontSize: 12.5, padding: '6px 11px' }}
                  onClick={() =>
                    downloadTemplate(
                      'nkrv_sample.txt',
                      SAMPLE_TXT_TEMPLATE,
                      'text/plain;charset=utf-8'
                    )
                  }
                >
                  <Download size={13} />
                  TXT 형식 예시 받기
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ fontSize: 12.5, padding: '6px 11px' }}
                  onClick={() =>
                    downloadTemplate(
                      'nkrv_sample.json',
                      SAMPLE_JSON_TEMPLATE,
                      'application/json;charset=utf-8'
                    )
                  }
                >
                  <Download size={13} />
                  JSON 형식 예시 받기
                </button>
              </div>
            </div>
          )}

          {/* Shared Parse Preview Card (for both GitHub and Local File tabs) */}
          {parsedPreview && (tab === 'github' || tab === 'file') && (
            <div
              style={{
                padding: '16px',
                borderRadius: 14,
                border: '1px solid var(--sage)',
                backgroundColor: 'var(--sage-soft)',
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  color: 'var(--sage)',
                  fontWeight: 700,
                  fontSize: 14,
                }}
              >
                <CheckCircle2 size={18} />
                분석 완료: {parsedPreview.matchedBooks}권 ·{' '}
                {parsedPreview.matchedVerses.toLocaleString()}절 인식됨
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                출처: {parsedPreview.fileName} · 형식: {parsedPreview.detectedFormat} · 인코딩:{' '}
                {parsedPreview.encoding}
              </div>

              {parsedPreview.samples.length > 0 && (
                <div
                  style={{
                    padding: '10px 12px',
                    borderRadius: 10,
                    backgroundColor: 'var(--bg-surface)',
                    fontSize: 12.5,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                  }}
                >
                  <div style={{ fontWeight: 700, color: 'var(--text-muted)' }}>미리보기</div>
                  {parsedPreview.samples.map((s) => (
                    <div key={s.ref}>
                      <strong style={{ color: 'var(--accent)' }}>{s.ref}</strong> {s.text}
                    </div>
                  ))}
                </div>
              )}

              <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <input
                  type="text"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="번역본 이름 (예: 개역개정)"
                  style={{
                    flex: 1,
                    minWidth: 160,
                    height: 38,
                    padding: '0 12px',
                    borderRadius: 9,
                    border: '1px solid var(--border-strong)',
                    backgroundColor: 'var(--bg-surface)',
                    fontSize: 14,
                  }}
                />
                <button
                  id="save-imported-bible-btn"
                  type="button"
                  className="btn-primary"
                  onClick={handleSaveParsed}
                >
                  <Upload size={15} />
                  저장하고 바로 읽기
                </button>
              </div>
            </div>
          )}

          {/* Tab 3: API Connection */}
          {tab === 'api' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
              <div className="segmented-tabs" style={{ width: '100%' }}>
                <button
                  type="button"
                  className={`segmented-tab ${apiMode === 'apibible' ? 'active' : ''}`}
                  style={{ flex: 1 }}
                  onClick={() => setApiMode('apibible')}
                >
                  API.Bible (표준)
                </button>
                <button
                  type="button"
                  className={`segmented-tab ${apiMode === 'custom' ? 'active' : ''}`}
                  style={{ flex: 1 }}
                  onClick={() => setApiMode('custom')}
                >
                  사용자 지정 REST API
                </button>
              </div>

              <div>
                <label className="setting-group-label" htmlFor="api-label-input">
                  표시 이름
                </label>
                <input
                  id="api-label-input"
                  type="text"
                  value={apiLabel}
                  onChange={(e) => setApiLabel(e.target.value)}
                  className="search-input"
                  style={{ height: 40, padding: '0 12px', fontSize: 14 }}
                />
              </div>

              {apiMode === 'apibible' ? (
                <>
                  <div>
                    <label className="setting-group-label" htmlFor="api-key-input">
                      API.Bible Key (`api-key` 헤더)
                    </label>
                    <input
                      id="api-key-input"
                      type="password"
                      value={apiKey}
                      onChange={(e) => setApiKey(e.target.value)}
                      placeholder="발급받은 API Key 입력"
                      className="search-input"
                      style={{ height: 40, padding: '0 12px', fontSize: 14 }}
                    />
                  </div>
                  <div>
                    <label className="setting-group-label" htmlFor="api-bible-id-input">
                      Bible ID (개역개정 라이선스 ID)
                    </label>
                    <input
                      id="api-bible-id-input"
                      type="text"
                      value={bibleId}
                      onChange={(e) => setBibleId(e.target.value)}
                      placeholder="예: API.Bible에서 허가받은 번역본 ID"
                      className="search-input"
                      style={{ height: 40, padding: '0 12px', fontSize: 14 }}
                    />
                  </div>
                  <div>
                    <label className="setting-group-label" htmlFor="api-base-url-input">
                      Base URL
                    </label>
                    <input
                      id="api-base-url-input"
                      type="text"
                      value={apiBaseUrl}
                      onChange={(e) => setApiBaseUrl(e.target.value)}
                      className="search-input"
                      style={{ height: 40, padding: '0 12px', fontSize: 13.5 }}
                    />
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <label className="setting-group-label" htmlFor="api-template-input">
                      장 조회 URL 템플릿
                    </label>
                    <input
                      id="api-template-input"
                      type="text"
                      value={urlTemplate}
                      onChange={(e) => setUrlTemplate(e.target.value)}
                      className="search-input"
                      style={{ height: 40, padding: '0 12px', fontSize: 13.5 }}
                    />
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 5 }}>
                      사용 가능한 치환자: <code>{'{bookId}'}</code> (1~66), <code>{'{book}'}</code> (창세기),{' '}
                      <code>{'{abbr}'}</code> (창), <code>{'{usfm}'}</code> (GEN), <code>{'{chapter}'}</code>
                    </div>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.6fr', gap: 10 }}>
                    <div>
                      <label className="setting-group-label" htmlFor="api-auth-header">
                        인증 헤더명 (선택)
                      </label>
                      <input
                        id="api-auth-header"
                        type="text"
                        value={authHeader}
                        onChange={(e) => setAuthHeader(e.target.value)}
                        className="search-input"
                        style={{ height: 40, padding: '0 12px', fontSize: 13.5 }}
                      />
                    </div>
                    <div>
                      <label className="setting-group-label" htmlFor="api-custom-key">
                        API Key / Token (선택)
                      </label>
                      <input
                        id="api-custom-key"
                        type="password"
                        value={apiKey}
                        onChange={(e) => setApiKey(e.target.value)}
                        placeholder="비워두면 인증 없이 호출"
                        className="search-input"
                        style={{ height: 40, padding: '0 12px', fontSize: 13.5 }}
                      />
                    </div>
                  </div>
                </>
              )}

              {apiTestState.status !== 'idle' && (
                <div
                  style={{
                    padding: '10px 13px',
                    borderRadius: 10,
                    fontSize: 13,
                    backgroundColor:
                      apiTestState.status === 'ok'
                        ? 'var(--sage-soft)'
                        : apiTestState.status === 'error'
                        ? 'var(--danger-soft)'
                        : 'var(--bg-subtle)',
                    color:
                      apiTestState.status === 'ok'
                        ? 'var(--sage)'
                        : apiTestState.status === 'error'
                        ? 'var(--danger)'
                        : 'var(--text-secondary)',
                  }}
                >
                  <div>{apiTestState.message}</div>
                  {apiTestState.sample && (
                    <div style={{ marginTop: 6, color: 'var(--text-primary)', fontSize: 12.5 }}>
                      창 1:1 — {apiTestState.sample}
                    </div>
                  )}
                </div>
              )}

              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={apiTestState.status === 'testing'}
                  onClick={handleTestApi}
                >
                  창세기 1장 연결 테스트
                </button>
                <button
                  id="save-api-config-btn"
                  type="button"
                  className="btn-primary"
                  onClick={handleSaveApi}
                >
                  API 저장 및 연결
                </button>
              </div>
            </div>
          )}

          {/* Copyright & Privacy Note */}
          <div
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: 10,
              padding: '12px 14px',
              borderRadius: 12,
              backgroundColor: 'var(--bg-subtle)',
              fontSize: 12.5,
              lineHeight: 1.6,
              color: 'var(--text-secondary)',
            }}
          >
            <ShieldCheck size={18} style={{ color: 'var(--accent)', flexShrink: 0, marginTop: 2 }} />
            <div>
              <strong>개역개정 저작권 및 로컬 보안 안내</strong>
              <br />
              입력하신 GitHub 토큰과 불러온 성경 본문은 제3자 서버로 전송되지 않으며, 오직 현재
              브라우저에서 GitHub API와 직접 통신한 뒤 로컬 저장소(IndexedDB)에만 보관됩니다.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
