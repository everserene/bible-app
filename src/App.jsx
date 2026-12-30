import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Moon, ShieldCheck, Sparkles, Sun, X } from 'lucide-react';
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

export default function App() {
  const [theme, setTheme] = useState(() => loadSavedTheme());
  const [licenseOpen, setLicenseOpen] = useState(false);
  const [meditationActive, setMeditationActive] = useState(false);
  const [toastMsg, setToastMsg] = useState('');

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
  // Walks License modal -> fullscreen highlighter -> meditation steps -> root (backgrounds PWA cleanly with auto-saved draft)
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

  useEffect(() => {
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
    if (!hasInAppBackTarget) return;
    try {
      if (window.history.state?.medPubNav !== 'guard') {
        window.history.pushState({ medPubNav: 'guard', ts: Date.now() }, '');
      }
    } catch {
      // Ignore
    }
  }, [hasInAppBackTarget, backGuardTick]);

  useEffect(() => {
    const onPopState = () => {
      if (licenseOpenRef.current) {
        setLicenseOpen(false);
        setBackGuardTick((n) => n + 1);
        return;
      }
      if (childBackRef.current.handler && childBackRef.current.handler()) {
        setBackGuardTick((n) => n + 1);
        return;
      }
      showToast('더 이상 이전 화면이 없습니다. 한 번 더 뒤로가기를 누르면 백그라운드로 전환됩니다(묵상 자동 저장됨).');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [showToast]);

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
        <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
          <Sparkles size={19} style={{ color: 'var(--accent)' }} />
          <div>
            <div style={{ fontSize: 15, fontWeight: 800, letterSpacing: '-0.02em', lineHeight: 1.2 }}>
              함께하는 오늘의 묵상
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
              퍼블릭 도메인 성경 · 무료 나눔 에디션
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            type="button"
            className="btn-ghost"
            style={{ fontSize: 12, padding: '6px 9px' }}
            onClick={() => setLicenseOpen(true)}
            title="저작권 및 퍼블릭 도메인 안내"
          >
            <ShieldCheck size={14} style={{ color: 'var(--accent)' }} />
            <span>저작권 안내</span>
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
        }}
      >
        본 공개 에디션은 저작권 문제가 없는 퍼블릭 도메인 성경(개역한글·BSB·WEB·KJV), 퍼블릭 도메인 찬송 기악곡, CC BY 4.0 음원만 사용합니다.
      </footer>

      {licenseOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="저작권 및 라이선스 안내"
          onClick={() => setLicenseOpen(false)}
        >
          <div
            className="modal-card"
            style={{ maxWidth: 480, padding: 22 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800, fontSize: 16 }}>
                <ShieldCheck size={18} style={{ color: 'var(--accent)' }} />
                <span>저작권 없는 공개 에디션 안내</span>
              </div>
              <button type="button" className="icon-btn" onClick={() => setLicenseOpen(false)} aria-label="닫기">
                <X size={16} />
              </button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 13.5, lineHeight: 1.65, color: 'var(--text-secondary)' }}>
              <p>
                이 앱(<code>meditation-public</code> 브랜치)은 가족·목장·지인과 안심하고 함께 나누기 위해 <strong>저작권 보호 대상 콘텐츠를 모두 제외</strong>하고 퍼블릭 도메인 및 자유 이용 라이선스 자료만 포함했습니다.
              </p>
              <ul style={{ paddingLeft: 18, margin: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
                <li><strong>한국어 성경(개역한글)</strong>: 저작재산권 보호기간 만료(Public Domain) 본문 · Free Use Bible API (<code>bible.helloao.org</code> / eBible.org)</li>
                <li><strong>영문 병기(선택)</strong>: BSB (CC0 1.0 Public Domain), WEB (Public Domain), KJV (Public Domain)</li>
                <li><strong>오프라인 내장 찬송 반주</strong>: 저작권 만료 전통 찬송가 원곡 기반, CC0 오케스트라/피아노 샘플 자체 렌더링</li>
                <li><strong>스트리밍 피아노 BGM</strong>: Kevin MacLeod (incompetech.com, CC BY 4.0) 및 내장 Web Audio 빗소리·패드</li>
                <li><strong>개인정보 보호</strong>: 모든 형광펜, 음성/글 고백, 묵상 노트는 서버로 전송되지 않고 본인 기기 내부에만 저장됩니다.</li>
              </ul>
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
