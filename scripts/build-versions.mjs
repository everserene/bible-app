import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const CONFIG_PATH = path.join(ROOT_DIR, 'versions.config.json');

const NOOP_SW = `// Archived version build: never hijack root PWA Service Worker
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil(self.registration.unregister().catch(() => {}));
});
`;

function buildVersionSwitcherSnippet(currentId, latestVersion, allVersions) {
  const payload = JSON.stringify({ currentId, latestVersion, versions: allVersions });
  return `
<script>
/* bible-ver-switcher-root (profile-modal-only) */
(function () {
  var cfg = ${payload};
  var PROFILES_KEY = 'bible_nkrv_profiles_v1';
  var ACTIVE_KEY = 'bible_nkrv_active_profile_v1';

  function updateProfileVersion(targetId) {
    try {
      var activeId = localStorage.getItem(ACTIVE_KEY) || 'default';
      var raw = localStorage.getItem(PROFILES_KEY);
      if (!raw) return;
      var list = JSON.parse(raw);
      if (!Array.isArray(list)) return;
      var changed = false;
      for (var i = 0; i < list.length; i++) {
        if (list[i] && list[i].id === activeId) {
          list[i].codeVersion = targetId;
          changed = true;
        }
      }
      if (changed) localStorage.setItem(PROFILES_KEY, JSON.stringify(list));
    } catch (e) {}
  }

  function navigateToVersion(targetId) {
    updateProfileVersion(targetId);
    if (targetId === 'latest') {
      window.location.assign('../../');
    } else {
      window.location.assign('../' + encodeURIComponent(targetId) + '/');
    }
  }

  function injectIntoProfileModal() {
    var mottoInput = document.getElementById('profile-motto-input');
    if (!mottoInput) return;
    // Skip if this version already has native ProfileModal version switcher (v19+)
    if (document.getElementById('profile-version-opt-latest')) return;
    if (document.getElementById('bible-ver-switcher-root')) return;

    var mottoLabel = mottoInput.closest('label');
    if (!mottoLabel || !mottoLabel.parentElement) return;

    var box = document.createElement('div');
    box.id = 'bible-ver-switcher-root';
    box.style.cssText =
      'padding:12px;border-radius:12px;background:var(--bg-subtle,#f6f1e7);border:1px solid var(--border,rgba(0,0,0,0.12));display:flex;flex-direction:column;gap:8px;margin-top:2px;';

    var head = document.createElement('div');
    head.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;';

    var titleEl = document.createElement('span');
    titleEl.style.cssText = 'font-size:12.5px;font-weight:700;color:var(--text-primary,#24201b);';
    titleEl.textContent = '실행할 앱 코드 버전';

    var badge = document.createElement('span');
    badge.style.cssText =
      'font-size:11px;font-weight:700;padding:2px 8px;border-radius:999px;background:var(--accent-soft,rgba(166,94,56,0.14));color:var(--accent,#a65e38);';
    badge.textContent = '현재 실행 중: ' + cfg.currentId;

    head.appendChild(titleEl);
    head.appendChild(badge);
    box.appendChild(head);

    var listWrap = document.createElement('div');
    listWrap.style.cssText = 'display:flex;flex-direction:column;gap:6px;';

    cfg.versions.forEach(function (v) {
      var btn = document.createElement('button');
      btn.type = 'button';
      var isCur = v.id === cfg.currentId;
      var isLatest = v.id === 'latest';
      btn.style.cssText =
        'text-align:left;padding:8px 10px;border-radius:10px;cursor:' +
        (isCur ? 'default' : 'pointer') +
        ';border:' +
        (isCur ? '1.5px solid var(--accent,#a65e38)' : '1px solid var(--border,rgba(0,0,0,0.12))') +
        ';background:' +
        (isCur ? 'var(--bg-surface,#ffffff)' : 'transparent') +
        ';color:var(--text-primary,#24201b);font-size:12px;line-height:1.35;';

      var rowTitle = document.createElement('div');
      rowTitle.style.cssText = 'font-weight:700;display:flex;align-items:center;gap:6px;flex-wrap:wrap;';
      rowTitle.textContent = isLatest
        ? '✨ 최신 버전 (' + cfg.latestVersion + ')으로 전환'
        : v.label + (isCur ? ' (현재 실행 중)' : '');

      var desc = document.createElement('div');
      desc.style.cssText = 'font-size:11px;color:var(--text-secondary,#6e6459);margin-top:2px;';
      desc.textContent = v.summary || '';

      btn.appendChild(rowTitle);
      if (v.summary) btn.appendChild(desc);

      if (!isCur) {
        btn.addEventListener('click', function () {
          navigateToVersion(v.id);
        });
      }
      listWrap.appendChild(btn);
    });

    box.appendChild(listWrap);
    mottoLabel.insertAdjacentElement('afterend', box);
  }

  function startObserver() {
    injectIntoProfileModal();
    if (typeof MutationObserver === 'undefined') return;
    var observer = new MutationObserver(function () {
      injectIntoProfileModal();
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startObserver);
  } else {
    startObserver();
  }
})();
</script>
`;
}

function getCommitDate(commitRef) {
  try {
    return execFileSync('git', ['show', '-s', '--format=%cs', commitRef], {
      cwd: ROOT_DIR,
      encoding: 'utf8',
    }).trim();
  } catch {
    return '';
  }
}

function getHeadShortSha() {
  try {
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], {
      cwd: ROOT_DIR,
      encoding: 'utf8',
    }).trim();
  } catch {
    return 'head';
  }
}

function main() {
  if (!fs.existsSync(DIST_DIR)) {
    throw new Error('dist/ not found. Run `npm run build` first.');
  }

  const config = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
  const latestVersion = config.latestVersion || 'v19';
  const latestEntry = {
    id: 'latest',
    label: `최신 (${latestVersion})`,
    versionTag: latestVersion,
    commit: getHeadShortSha(),
    date: getCommitDate('HEAD'),
    summary: config.latestSummary || '최신 배포 버전',
    path: './',
  };

  const versionsRoot = path.join(DIST_DIR, 'versions');
  fs.rmSync(versionsRoot, { recursive: true, force: true });
  fs.mkdirSync(versionsRoot, { recursive: true });

  const builtArchived = [];
  const viteBin = path.join(ROOT_DIR, 'node_modules', '.bin', 'vite');
  const nodeModulesDir = path.join(ROOT_DIR, 'node_modules');

  // Pre-build full catalog metadata so each archived build's switcher knows every sibling version
  const plannedVersions = [
    latestEntry,
    ...(config.archived || []).map((item) => ({
      id: item.id,
      label: item.label || item.id,
      versionTag: item.id,
      commit: item.commit,
      date: getCommitDate(item.commit),
      summary: item.summary || '',
      path: `./versions/${item.id}/`,
    })),
  ];

  for (const item of config.archived || []) {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), `bible-app-${item.id}-`));
    try {
      // Check commit exists in local git history
      execFileSync('git', ['cat-file', '-e', `${item.commit}^{commit}`], {
        cwd: ROOT_DIR,
        stdio: 'ignore',
      });

      // Extract exact snapshot of that commit using git archive + tar
      const tarBuf = execFileSync('git', ['archive', '--format=tar', item.commit], {
        cwd: ROOT_DIR,
        maxBuffer: 50 * 1024 * 1024,
      });
      execFileSync('tar', ['-xf', '-', '-C', tmpDir], { input: tarBuf });

      // Reuse root node_modules (package.json identical across archived commits)
      fs.symlinkSync(nodeModulesDir, path.join(tmpDir, 'node_modules'), 'dir');

      // Build that exact archived version with Vite
      execFileSync(viteBin, ['build'], {
        cwd: tmpDir,
        stdio: 'pipe',
      });

      const builtDist = path.join(tmpDir, 'dist');
      const targetDir = path.join(versionsRoot, item.id);
      fs.cpSync(builtDist, targetDir, { recursive: true });

      // Neutralize archived SW so it never fights the root PWA Service Worker
      fs.writeFileSync(path.join(targetDir, 'sw.js'), NOOP_SW, 'utf8');

      // Inject floating version switcher into archived index.html so user can always return to latest
      const indexHtmlPath = path.join(targetDir, 'index.html');
      if (fs.existsSync(indexHtmlPath)) {
        const html = fs.readFileSync(indexHtmlPath, 'utf8');
        const snippet = buildVersionSwitcherSnippet(item.id, latestVersion, plannedVersions);
        const patched = html.includes('</body>')
          ? html.replace('</body>', `${snippet}\n</body>`)
          : `${html}\n${snippet}`;
        fs.writeFileSync(indexHtmlPath, patched, 'utf8');
      }

      builtArchived.push({
        id: item.id,
        label: item.label || item.id,
        versionTag: item.id,
        commit: item.commit,
        date: getCommitDate(item.commit),
        summary: item.summary || '',
        path: `./versions/${item.id}/`,
      });
      console.log(`[build-versions] Built ${item.id} (${item.commit}) -> dist/versions/${item.id}/`);
    } catch (err) {
      console.warn(`[build-versions] Skipped ${item.id} (${item.commit}): ${err.message}`);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }

  const manifest = {
    generatedAt: new Date().toISOString(),
    latestVersion,
    versions: [latestEntry, ...builtArchived],
  };

  fs.writeFileSync(path.join(DIST_DIR, 'versions.json'), JSON.stringify(manifest, null, 2), 'utf8');
  console.log(`[build-versions] Wrote dist/versions.json (${manifest.versions.length} versions)`);

  // Also publish the copyright-free `meditation-public` branch at ./meditation/ for easy group sharing
  const meditationRefCandidates = ['refs/remotes/origin/meditation-public', 'refs/heads/meditation-public'];
  let meditationRef = '';
  for (const ref of meditationRefCandidates) {
    try {
      execFileSync('git', ['cat-file', '-e', `${ref}^{commit}`], {
        cwd: ROOT_DIR,
        stdio: 'ignore',
      });
      meditationRef = ref;
      break;
    } catch {
      // Try next ref
    }
  }

  if (meditationRef) {
    const tmpMedDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bible-app-meditation-public-'));
    try {
      const tarBuf = execFileSync('git', ['archive', '--format=tar', meditationRef], {
        cwd: ROOT_DIR,
        maxBuffer: 50 * 1024 * 1024,
      });
      execFileSync('tar', ['-xf', '-', '-C', tmpMedDir], { input: tarBuf });
      fs.symlinkSync(nodeModulesDir, path.join(tmpMedDir, 'node_modules'), 'dir');
      execFileSync(viteBin, ['build'], {
        cwd: tmpMedDir,
        stdio: 'pipe',
      });
      const targetMedDir = path.join(DIST_DIR, 'meditation');
      fs.rmSync(targetMedDir, { recursive: true, force: true });
      fs.cpSync(path.join(tmpMedDir, 'dist'), targetMedDir, { recursive: true });
      console.log(`[build-versions] Built meditation-public (${meditationRef}) -> dist/meditation/`);
    } catch (err) {
      console.warn(`[build-versions] Skipped meditation-public: ${err.message}`);
    } finally {
      fs.rmSync(tmpMedDir, { recursive: true, force: true });
    }
  }
}

main();
