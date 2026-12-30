import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ExternalLink, Moon, ShieldCheck, Sparkles, Sun, X } from 'lucide-react';
import TodayAndCardView from './components/TodayAndCardView';

const THEME_KEY = 'medpub_theme_v1';

function loadSavedTheme() {
  try {
    const saved = window.localStorage.getItem(THEME_KEY);
    if (saved === 'light' || saved === 'sepia' || saved === 'dark') return saved;
  } catch {
    // Ignore storage errors
  }
  return 'sepia';
}

function detectInAppBrowser() {
  try {
    if (window.AndroidNativeBridge) return false;
    const ua = navigator.userAgent || '';
    return /KAKAOTALK|NAVER\(inapp|FBAN|FBAV|Instagram|Line\//i.test(ua);
  } catch {
    return false;
  }
}

export default function App() {
  const [theme, setTheme] = useState(() => loadSavedTheme());
  const [licenseOpen, setLicenseOpen] = useState(false);
  const [meditationActive, setMeditationActive] = useState(false);
  const [toastMsg, setToastMsg] = useState('');
  const [inAppBannerDismissed, setInAppBannerDismissed] = useState(false);
  const [isInAppBrowser] = useState(() => detectInAppBrowser());

  const showToast = useCallback((msg) => {
    setToastMsg(msg);
  }, []);

  useEffect(() => {
    if (!toastMsg) return undefined;
    const t = setTimeout(() => setToastMsg(''), 3000);
    return () => clearTimeout(t);
  }, [toastMsg]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      window.localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Ignore storage quota errors
    }
  }, [theme]);

  // Keep Screen Wake Lock active while meditating
  const wakeLockRef = useRef(null);
  useEffect(() => {
    if (!meditationActive || !navigator.wakeLock?.request) return undefined;
    let released = false;
    const acquire = async () => {
      try {
        if (document.visibilityState !== 'visible' || released) return;
        wakeLockRef.current = await navigator.wakeLock.request('screen');
      } catch {
        // Ignore unsupported wake lock
      }
    };
    acquire();
    const onVis = () => {
      if (document.visibilityState === 'visible') acquire();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      released = true;
      document.removeEventListener('visibilitychange', onVis);
      wakeLockRef.current?.release?.().catch(() => {});
      wakeLockRef.current = null;
    };
  }, [meditationActive]);

  // Hardware/Gesture Back Button Controller:
  // - Inside Play Store Android app: window.__handleAndroidBack() steps back cleanly, returning false at root so native moveTaskToBack(true) runs!
  // - On web/PWA: popstate steps back through modals -> highlighter -> meditation steps -> root.
  const childBackRef = useRef({ handler: null, hasBack: false });
  const [childHasBack, setChildHasBack] = useState(false);
  const [backGuardTick, setBackGuardTick] = useState(0);

  const handleRegisterChildBack = useCallback((handler, hasBack) => {
    childBackRef.current = { handler: handler || null, hasBack: Boolean(hasBack) };
    setChildHasBack(Boolean(hasBack));
  }, []);

  const hasInAppBackTarget = Boolean(licenseOpen || childHasBack);
  const licenseOpenRef = useRef(false);
  useEffect(() => {
    licenseOpenRef.current = licenseOpen;
  }, [licenseOpen]);

  const performInAppBack = useCallback(() => {
    if (licenseOpenRef.current) {
      setLicenseOpen(false);
      return true;
    }
    if (childBackRef.current.handler && childBackRef.current.handler()) {
      return true;
    }
    return false;
  }, []);

  // Native Android OnBackPressedDispatcher bridge
  useEffect(() => {
    window.__handleAndroidBack = () => {
      const handled = performInAppBack();
      return handled ? 'handled' : 'root';
    };
    return () => {
      delete window.__handleAndroidBack;
    };
  }, [performInAppBack]);

  useEffect(() => {
    if (window.AndroidNativeBridge) return;
    try {
      if (!window.history.state?.medPubNav) {
        window.history.replaceState(
          { ...(window.history.state || {}), medPubNav: 'root' },
          ''
        );
      }
    } catch {
      // Ignore
    }
  }, []);

  useEffect(() => {
    if (window.AndroidNativeBridge || !hasInAppBackTarget) return;
    try {
      if (window.history.state?.medPubNav !== 'guard') {
        window.history.pushState({ medPubNav: 'guard', ts: Date.now() }, '');
      }
    } catch {
      // Ignore
    }
  }, [hasInAppBackTarget, backGuardTick]);

  useEffect(() => {
    if (window.AndroidNativeBridge) return undefined;
    const onPopState = () => {
      if (performInAppBack()) {
        setBackGuardTick((n) => n + 1);
        return;
      }
      showToast('더 이상 이전 화면이 없습니다. 한 번 더 뒤로가기를 누르면 백그라운드로 전환됩니다(묵상 자동 저장됨).');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [performInAppBack, showToast]);

  const cycleTheme = () => {
    setTheme((prev) => (prev === 'light' ? 'sepia' : prev === 'sepia' ? 'dark' : 'light'));
  };

  return (
    <div style={{ minHeight: '100dvh', display: 'flex', flexDirection: 'column', background: 'var(--bg-canvas)' }}>
      <header
        className="top-bar"
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 40,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '10px 16px',
          borderBottom: '1px solid var(--border)',
          background: 'var(--bg-surface)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0 }}>
          <Sparkles size={19} style={{ color: 'var(--accent)', flexShrink: 0 }} />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 15, fontWeight: 800, letterSpacing: '-0.02em', lineHeight: 1.2, whiteSpace: 'nowrap' }}>
              함께하는 오늘의 묵상
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              퍼블릭 도메인 · 무료 나눔
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
          <button
            type="button"
            className="btn-ghost"
            style={{ fontSize: 12, padding: '6px 9px', whiteSpace: 'nowrap' }}
            onClick={() => setLicenseOpen(true)}
            title="저작권·오픈소스 라이선스 및 개인정보처리방침"
          >
            <ShieldCheck size={14} style={{ color: 'var(--accent)' }} />
            <span>안내</span>
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={cycleTheme}
            aria-label="화면 테마 전환"
            title={`테마 전환 (현재: ${theme === 'light' ? '밝음' : theme === 'sepia' ? '미색' : '어둠'})`}
          >
            {theme === 'dark' ? <Moon size={16} /> : <Sun size={16} />}
          </button>
        </div>
      </header>

      {isInAppBrowser && !inAppBannerDismissed && (
        <div
          style={{
            background: 'var(--accent-soft)',
            borderBottom: '1px solid var(--border)',
            padding: '8px 14px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            fontSize: 12.5,
            color: 'var(--text-primary)',
          }}
        >
          <span>
            음성 고백과 카드 저장을 위해 우측 메뉴에서 <strong>Chrome / Safari로 열기</strong>를 권장합니다.
          </span>
          <button
            type="button"
            className="icon-btn"
            style={{ width: 24, height: 24, flexShrink: 0 }}
            aria-label="안내 닫기"
            onClick={() => setInAppBannerDismissed(true)}
          >
            <X size={14} />
          </button>
        </div>
      )}

      <main style={{ flex: 1, paddingBottom: 40 }}>
        <TodayAndCardView
          onNotify={showToast}
          onMeditationActiveChange={setMeditationActive}
          onRegisterBackHandler={handleRegisterChildBack}
        />
      </main>

      <footer
        style={{
          textAlign: 'center',
          fontSize: 11.5,
          color: 'var(--text-muted)',
          padding: '16px 16px 28px',
          borderTop: '1px solid var(--border)',
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
          alignItems: 'center',
        }}
      >
        <div>
          퍼블릭 도메인 성경(개역한글·BSB·WEB·KJV) 및 오프라인 내장 퍼블릭 도메인 찬송 반주만 사용합니다.
        </div>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          <button
            type="button"
            className="btn-ghost"
            style={{ fontSize: 11.5, padding: '2px 6px' }}
            onClick={() => setLicenseOpen(true)}
          >
            저작권·오픈소스 라이선스
          </button>
          <span>·</span>
          <a
            href="./privacy.html"
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: 'var(--accent)', textDecoration: 'none', fontWeight: 600 }}
          >
            개인정보처리방침
          </a>
        </div>
      </footer>

      {licenseOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="저작권, 오픈소스 라이선스 및 개인정보처리방침"
          onClick={() => setLicenseOpen(false)}
        >
          <div
            className="modal-card"
            style={{ maxWidth: 500, maxHeight: '86dvh', overflowY: 'auto', padding: 22 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800, fontSize: 16 }}>
                <ShieldCheck size={18} style={{ color: 'var(--accent)' }} />
                <span>저작권·라이선스 &amp; 개인정보 안내</span>
              </div>
              <button type="button" className="icon-btn" onClick={() => setLicenseOpen(false)} aria-label="닫기">
                <X size={16} />
              </button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 11, fontSize: 13.2, lineHeight: 1.65, color: 'var(--text-secondary)' }}>
              <p style={{ margin: 0 }}>
                <strong>함께하는 오늘의 묵상</strong>은 누구나 안심하고 사용할 수 있도록 저작권 보호 대상 콘텐츠를 모두 제외하고 퍼블릭 도메인 및 자유 이용 라이선스 자료만 포함했습니다.
              </p>
              <ul style={{ paddingLeft: 18, margin: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
                <li><strong>한국어 성경(개역한글)</strong>: 대한성서공회 개역한글판(저작재산권 보호기간 만료 · Public Domain) · Free Use Bible API (<code>bible.helloao.org</code> / eBible.org)</li>
                <li><strong>영문 병기(선택)</strong>: Berean Standard Bible (CC0 1.0 Public Domain), World English Bible (Public Domain), King James Version (Public Domain)</li>
                <li><strong>내장 묵상 배경음악</strong>: 저작권 만료 전통 찬송가(Amazing Grace, Nearer My God to Thee, What a Friend We Have in Jesus, Holy Holy Holy, Rock of Ages) 원곡 기반 자체 기악 편곡 · VSCO-2-CE (CC0) &amp; FluidR3_GM (MIT) 샘플 렌더링 + 내장 Web Audio 빗소리/예배 패드</li>
                <li><strong>오픈소스 소프트웨어</strong>: React (MIT), Lucide Icons (ISC), Vite (MIT), AndroidX WebKit / AppCompat (Apache-2.0), Google Fonts Noto/Gowun Batang (SIL OFL 1.1)</li>
                <li><strong>개인정보 보호</strong>: 회원가입이나 외부 서버 전송이 없으며 모든 형광펜·고백·묵상 노트는 본인 기기에만 저장됩니다.</li>
              </ul>
              <div style={{ marginTop: 4, display: 'flex', justifyContent: 'flex-end' }}>
                <a
                  href="./privacy.html"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-secondary"
                  style={{ fontSize: 12.5, textDecoration: 'none' }}
                >
                  <ExternalLink size={13} /> 개인정보처리방침 전문 보기
                </a>
              </div>
            </div>
          </div>
        </div>
      )}

      {toastMsg && (
        <div className="toast-pill" role="status" aria-live="polite">
          {toastMsg}
        </div>
      )}
    </div>
  );
}
