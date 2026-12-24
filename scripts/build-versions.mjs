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

  function mount() {
    if (document.getElementById('bible-ver-switcher-root')) return;
    var root = document.createElement('div');
    root.id = 'bible-ver-switcher-root';
    root.style.cssText = 'position:fixed;right:12px;bottom:74px;z-index:99999;font-family:"Noto Sans KR",-apple-system,sans-serif;';

    var panel = document.createElement('div');
    panel.style.cssText = 'display:none;position:absolute;right:0;bottom:44px;width:252px;max-width:calc(100vw - 24px);background:#fffdf8;color:#24201b;border:1px solid rgba(36,32,27,0.18);border-radius:14px;box-shadow:0 12px 32px rgba(0,0,0,0.22);padding:10px;';

    var header = document.createElement('div');
    header.style.cssText = 'font-size:12px;font-weight:700;color:#6e6459;margin-bottom:8px;display:flex;justify-content:space-between;align-items:center;';
    header.textContent = '앱 코드 버전 전환';
    panel.appendChild(header);

    var listWrap = document.createElement('div');
    listWrap.style.cssText = 'display:flex;flex-direction:column;gap:5px;max-height:240px;overflow-y:auto;';

    cfg.versions.forEach(function (v) {
      var btn = document.createElement('button');
      btn.type = 'button';
      var isCur = v.id === cfg.currentId;
      var isLatest = v.id === 'latest';
      btn.style.cssText =
        'text-align:left;padding:7px 9px;border-radius:9px;cursor:pointer;border:1px solid ' +
        (isLatest ? '#a65e38' : isCur ? '#8a7f72' : 'rgba(36,32,27,0.12)') +
        ';background:' +
        (isLatest ? '#a65e38' : isCur ? '#f3ece1' : '#ffffff') +
        ';color:' +
        (isLatest ? '#ffffff' : '#24201b') +
        ';font-size:12px;line-height:1.35;';
      var title = document.createElement('div');
      title.style.cssText = 'font-weight:700;';
      title.textContent = isLatest
        ? '✨ 최신 버전 (' + cfg.latestVersion + ')으로 복귀'
        : v.label + (isCur ? ' (현재 실행 중)' : '');
      var desc = document.createElement('div');
      desc.style.cssText = 'font-size:10.5px;opacity:' + (isLatest ? '0.9' : '0.72') + ';margin-top:2px;';
      desc.textContent = v.summary;
      btn.appendChild(title);
      btn.appendChild(desc);
      if (!isCur) {
        btn.addEventListener('click', function () {
          navigateToVersion(v.id);
        });
      }
      listWrap.appendChild(btn);
    });

    panel.appendChild(listWrap);

    var pill = document.createElement('button');
    pill.type = 'button';
    pill.style.cssText = 'display:inline-flex;align-items:center;gap:6px;padding:7px 12px;border-radius:999px;border:1px solid rgba(255,255,255,0.22);background:#2c2520;color:#fffaf2;font-size:12px;font-weight:700;cursor:pointer;box-shadow:0 6px 18px rgba(0,0,0,0.28);';
    pill.textContent = cfg.currentId + ' 실행 중 · 버전 전환 ▴';
    pill.addEventListener('click', function () {
      var open = panel.style.display !== 'none';
      panel.style.display = open ? 'none' : 'block';
    });

    document.addEventListener('click', function (ev) {
      if (!root.contains(ev.target)) {
        panel.style.display = 'none';
      }
    });

    root.appendChild(panel);
    root.appendChild(pill);
    document.body.appendChild(root);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount);
  } else {
    mount();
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
}

main();
