/* Runtime App Code Version Manager.
   Reads ./versions.json generated at GitHub Pages deploy time, detects the currently running
   version path, verifies target version availability before navigating, and switches cleanly
   while preserving all shared localStorage & IndexedDB user data across the same origin. */

export const CURRENT_LATEST_VERSION = 'v37';

export const FALLBACK_VERSIONS = [
  {
    id: 'latest',
    label: `최신 (${CURRENT_LATEST_VERSION})`,
    versionTag: CURRENT_LATEST_VERSION,
    commit: 'HEAD',
    date: '',
    summary: '안 읽은 단어·절 선행 Bold 완전 차단(확정된 위치까지만 60fps 부드러운 글자 스윕 + 42% 어절 확정·3자모 보호)',
    path: './',
  },
  {
    id: 'v36',
    label: 'v36',
    versionTag: 'v36',
    commit: '208ae43',
    date: '',
    summary: '다음 장 이동 시 마이크 끊김 없이 실시간 따라읽기 연속 유지(삼성 인터넷 클릭 제스처 동기 전환 + 에포크 버퍼 분리)',
    path: './versions/v36/',
  },
  {
    id: 'v35',
    label: 'v35',
    versionTag: 'v35',
    commit: 'f1e4a57',
    date: '',
    summary: '다음 장·다른 장 이동 시 실시간 따라읽기 자동 연속 동작 수정(새 장 본문 즉시 동기화 + STT 버퍼 자동 초기화)',
    path: './versions/v35/',
  },
  {
    id: 'v34',
    label: 'v34',
    versionTag: 'v34',
    commit: '7a067fb',
    date: '',
    summary: '글자 단위 60fps 실시간 카라오케 Bold 동기화(onspeechstart 즉시 추적·일시정지 시 즉시 멈춤) + 상단 인식 바 숨김',
    path: './versions/v34/',
  },
  {
    id: 'v33',
    label: 'v33',
    versionTag: 'v33',
    commit: '51d85c3',
    date: '',
    summary: '모바일 브라우저(삼성 인터넷 등) 따라읽기 탭 크래시 긴급 수정(SpeechRecognition.available 제거) + 앞음절 즉시 Bold·지연 보정 유지',
    path: './versions/v33/',
  },
  {
    id: 'v32',
    label: 'v32',
    versionTag: 'v32',
    commit: '238fa5f',
    date: '',
    summary: '상단 고정바 따라읽기·녹음·S펜 아이콘 추가 + 초저지연 Bold(온디바이스 스트리밍 STT·앞음절 즉시 매칭·속도 지연 보정)',
    path: './versions/v32/',
  },
  {
    id: 'v31',
    label: 'v31',
    versionTag: 'v31',
    commit: '16be4dd',
    date: '',
    summary: '듣기 시간 확대(14초 기본·20초 선택) + 모델 재다운로드 방지(SW 캐시 보존) + 초고속 Gemini 3.5 Flash-Lite 오디오 분석·자동 폴백',
    path: './versions/v31/',
  },
  {
    id: 'v30',
    label: 'v30',
    versionTag: 'v30',
    commit: 'c7b2d2d',
    date: '',
    summary: '오프라인 온디바이스 전주 인식(내 악보 6초 전주 지문 등록 + 찬송가 12곡 크로마 매칭) + 안드로이드 Whisper q8 안정화',
    path: './versions/v30/',
  },
  {
    id: 'v29',
    label: 'v29',
    versionTag: 'v29',
    commit: 'f9f9934',
    date: '',
    summary: '갤럭시 Adreno WebGPU 파이프라인 오류 자동 감지 및 고속 SIMD WASM 자동 전환 + 오류 줄바꿈 수정',
    path: './versions/v29/',
  },
  {
    id: 'v28',
    label: 'v28',
    versionTag: 'v28',
    commit: '8a76b13',
    date: '',
    summary: '온디바이스 AI 찬양 가속(WebGPU Whisper + Chrome Gemini Nano 하이브리드 · 기기별 켜기/끄기)',
    path: './versions/v28/',
  },
  {
    id: 'v27',
    label: 'v27',
    versionTag: 'v27',
    commit: 'e58aff3',
    date: '',
    summary: '찬양 오디오 무한로딩 수정(타임아웃·취소·OfflineAudio 제거) + 보이스 추출 노이즈캔슬 필터 자동 재분석',
    path: './versions/v27/',
  },
  {
    id: 'v26',
    label: 'v26',
    versionTag: 'v26',
    commit: '3595b5e',
    date: '',
    summary: '미완료 절 화면 이탈 방지 자동스크롤 정지 + 찬양 오디오 AI 인식 수정(4096토큰·웹교차·전주 AudD·녹음확인)',
    path: './versions/v26/',
  },
  {
    id: 'v25',
    label: 'v25',
    versionTag: 'v25',
    commit: '17a57b4',
    date: '',
    summary: '찬양 노래·반주 직접 듣기(스피커 음악 AI 오디오 인식 + 실시간 음량 바) 및 말로 찾기 안정화',
    path: './versions/v25/',
  },
  {
    id: 'v24',
    label: 'v24',
    versionTag: 'v24',
    commit: '318d8ba',
    date: '',
    summary: 'S펜 모드 전역 컨텍스트·선택·드래그 메뉴 차단 강화 + 연속 속도 싱크 스크롤',
    path: './versions/v24/',
  },
  {
    id: 'v23',
    label: 'v23',
    versionTag: 'v23',
    commit: 'e4dc125',
    date: '',
    summary: '읽는 동안 끊기지 않는 순수 속도 싱크 연속 스크롤(급스크롤 차단) + 중간 절 자동 인식',
    path: './versions/v23/',
  },
  {
    id: 'v22',
    label: 'v22',
    versionTag: 'v22',
    commit: '87c9ad9',
    date: '',
    summary: '중간 절부터 읽어도 즉시 탐색(1절 편향 제거) + 1프레임(~16ms) 초저지연 반영',
    path: './versions/v22/',
  },
  {
    id: 'v21',
    label: 'v21',
    versionTag: 'v21',
    commit: '714e93b',
    date: '',
    summary: '연속 60fps 텔레프롬프터 자동 스크롤 + 실시간 읽기 속도 자동 싱크',
    path: './versions/v21/',
  },
  {
    id: 'v20',
    label: 'v20',
    versionTag: 'v20',
    commit: '24d9f5b',
    date: '',
    summary: '안정 구간 스크롤 + 빠른 초기 잠금 + 프로필 전용 버전 전환',
    path: './versions/v20/',
  },
  {
    id: 'v19',
    label: 'v19',
    versionTag: 'v19',
    commit: 'e79dc17',
    date: '',
    summary: '프로필별 코드 버전 선택 실행 + 멀티버전 배포 추가',
    path: './versions/v19/',
  },
  {
    id: 'v18',
    label: 'v18',
    versionTag: 'v18',
    commit: '516af75',
    date: '',
    summary: '한국어 자모 정밀 음성 동기화 (읽은 어절 누적 Bold · 오인식/끊김 보정)',
    path: './versions/v18/',
  },
  {
    id: 'v17',
    label: 'v17',
    versionTag: 'v17',
    commit: '2f89f6d',
    date: '',
    summary: '실시간 따라읽기 모드 + 300~3400Hz 글자 수 기반 녹음 추적 + 원탭 절 맞춤',
    path: './versions/v17/',
  },
  {
    id: 'v16',
    label: 'v16',
    versionTag: 'v16',
    commit: '68b9edc',
    date: '',
    summary: 'S펜 가운데 버튼 지우개 토글 선택 + 녹음 시작 1절 Bold 수정',
    path: './versions/v16/',
  },
  {
    id: 'v15',
    label: 'v15',
    versionTag: 'v15',
    commit: '1e180d1',
    date: '',
    summary: '읽는 구절 Bold 강조 + 무음 자동스크롤 정지 + S펜 버튼확인/두손가락 취소',
    path: './versions/v15/',
  },
];

/**
 * Inspect window.location.pathname to determine whether we are running root ('latest')
 * or an archived version under `/versions/<id>/`.
 */
export function getRunningVersionId() {
  if (typeof window === 'undefined') return 'latest';
  const match = window.location.pathname.match(/\/versions\/([a-zA-Z0-9._-]+)\/?/);
  return match ? match[1] : 'latest';
}

/**
 * Compute relative navigation URL from the current page location to the target version.
 */
export function resolveVersionUrl(targetVersionId) {
  const target = targetVersionId || 'latest';
  const running = getRunningVersionId();
  if (running === 'latest') {
    return target === 'latest' ? './' : `./versions/${encodeURIComponent(target)}/`;
  }
  return target === 'latest' ? '../../' : `../${encodeURIComponent(target)}/`;
}

/**
 * Fetch the live deployed versions manifest (`versions.json`).
 * Falls back gracefully to FALLBACK_VERSIONS in local dev mode.
 */
export async function fetchAvailableVersions() {
  const running = getRunningVersionId();
  const manifestUrl = running === 'latest' ? './versions.json' : '../../versions.json';
  try {
    const res = await fetch(manifestUrl, { cache: 'no-store' });
    if (!res.ok) return { latestVersion: CURRENT_LATEST_VERSION, versions: FALLBACK_VERSIONS, live: false };
    const data = await res.json();
    if (Array.isArray(data?.versions) && data.versions.length > 0) {
      return {
        latestVersion: data.latestVersion || CURRENT_LATEST_VERSION,
        versions: data.versions,
        live: true,
      };
    }
  } catch {
    // Fallback below
  }
  return { latestVersion: CURRENT_LATEST_VERSION, versions: FALLBACK_VERSIONS, live: false };
}

/**
 * Verify the target version's index.html actually exists on the host (preventing 404 or redirect loops)
 * and navigate to it cleanly.
 */
export async function verifyAndLaunchVersion(targetVersionId) {
  const target = targetVersionId || 'latest';
  const running = getRunningVersionId();
  if (target === running) {
    return { ok: true, alreadyRunning: true };
  }

  const targetUrl = resolveVersionUrl(target);
  const checkUrl = `${targetUrl}index.html`;

  try {
    const res = await fetch(checkUrl, { method: 'GET', cache: 'no-store' });
    const ct = res.headers.get('content-type') || '';
    if (!res.ok || !ct.includes('text/html')) {
      return {
        ok: false,
        reason: `${target} 빌드가 아직 서버에 준비되지 않았습니다. GitHub Pages 배포 완료 후 다시 시도해 주세요.`,
      };
    }
    const html = await res.text();
    // Guard against SPA fallback returning the same root HTML when running in local `vite dev`
    if (target !== 'latest' && !html.includes('bible-ver-switcher-root') && !html.includes(target)) {
      return {
        ok: false,
        reason: `로컬 개발 서버에서는 이전 버전(${target}) 빌드가 포함되지 않습니다. 배포된 GitHub Pages에서 실행해 주세요.`,
      };
    }
  } catch {
    return {
      ok: false,
      reason: '네트워크 연결을 확인한 뒤 버전 전환을 다시 시도해 주세요.',
    };
  }

  window.location.assign(targetUrl);
  return { ok: true, navigated: true };
}
