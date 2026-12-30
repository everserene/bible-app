import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const CHUNK_SIZE = 2 * 1024 * 1024; // 2 MB per HTTP response (well below 4 MB proxy limit)
const CACHE_TTL_MS = 90_000;
const transientChunkCache = new Map();

function pruneCache() {
  const now = Date.now();
  for (const [k, entry] of transientChunkCache.entries()) {
    if (entry.expiresAt <= now) transientChunkCache.delete(k);
  }
}

function isSafeSegment(str) {
  return typeof str === 'string' && str.length > 0 && /^[a-zA-Z0-9._-]+$/.test(str);
}

function sendJson(res, statusCode, payload) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

function createGithubProxyMiddleware() {
  return async (req, res, next) => {
    if (req.url !== '/api/github-fetch') {
      next();
      return;
    }

    if (req.method !== 'POST') {
      sendJson(res, 405, { error: 'POST 요청만 지원합니다.' });
      return;
    }

    try {
      pruneCache();
      const chunks = [];
      for await (const chunk of req) {
        chunks.push(chunk);
      }
      const rawBody = Buffer.concat(chunks).toString('utf8');
      const body = JSON.parse(rawBody || '{}');

      const owner = String(body.owner || '').trim();
      const repo = String(body.repo || '').trim();
      const branch = String(body.branch || 'main').trim();
      const cleanPath = String(body.path || '')
        .trim()
        .replace(/^\/+/, '');
      const token = String(body.token || '').replace(/\s+/g, '');
      const chunkIndex = Math.max(0, Number.parseInt(body.chunkIndex ?? '0', 10) || 0);
      const allowGzip = body.allowGzip !== false;
      const requestedSha = typeof body.sha === 'string' ? body.sha.trim() : '';

      if (!isSafeSegment(owner) || !isSafeSegment(repo) || !cleanPath || cleanPath.includes('..')) {
        sendJson(res, 400, { error: '저장소 이름 또는 파일 경로 형식이 올바르지 않습니다.' });
        return;
      }

      if (token && /[^\x21-\x7E]/.test(token)) {
        sendJson(res, 400, {
          error:
            'GitHub 토큰에 허용되지 않는 문자(한글/특수공백 등)가 포함되어 있습니다. 토큰을 다시 복사해 붙여넣어 주세요.',
        });
        return;
      }

      const tokenDigest = crypto.createHash('sha256').update(token).digest('hex');

      // Fast path: serve subsequent chunk from short-lived in-memory cache keyed by sha + tokenDigest
      if (chunkIndex > 0 && requestedSha) {
        const cacheKey = `${owner}/${repo}:${requestedSha}:${allowGzip ? 'gz' : 'raw'}:${tokenDigest}`;
        const cached = transientChunkCache.get(cacheKey);
        if (cached) {
          const totalChunks = Math.max(1, Math.ceil(cached.payload.length / CHUNK_SIZE));
          const start = chunkIndex * CHUNK_SIZE;
          const slice = cached.payload.subarray(start, Math.min(cached.payload.length, start + CHUNK_SIZE));
          if (chunkIndex >= totalChunks - 1) {
            transientChunkCache.delete(cacheKey);
          }
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/octet-stream');
          res.setHeader('X-File-Name', encodeURIComponent(cached.fileName));
          res.setHeader('X-File-Sha', requestedSha);
          res.setHeader('X-Compressed', cached.compressed ? 'gzip' : 'none');
          res.setHeader('X-Chunk-Index', String(chunkIndex));
          res.setHeader('X-Total-Chunks', String(totalChunks));
          res.end(slice);
          return;
        }
      }

      const baseHeaders = {
        'User-Agent': 'bible-app-client',
      };
      if (token) {
        baseHeaders.Authorization = `Bearer ${token}`;
      }

      const segments = cleanPath.split('/').filter(Boolean);
      const fileName = segments[segments.length - 1];
      const parentDir = segments.slice(0, -1).map(encodeURIComponent).join('/');
      const dirUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${parentDir}?ref=${encodeURIComponent(branch)}`;

      const dirRes = await fetch(dirUrl, {
        headers: {
          ...baseHeaders,
          Accept: 'application/vnd.github+json',
        },
      });

      if (!dirRes.ok) {
        let message = `GitHub 저장소 조회 실패 (HTTP ${dirRes.status})`;
        if (dirRes.status === 401) {
          message = 'GitHub 토큰 인증에 실패했습니다. 토큰이 올바른지 또는 만료되지 않았는지 확인해 주세요.';
        } else if (dirRes.status === 403) {
          const remaining = dirRes.headers.get('x-ratelimit-remaining');
          if (remaining === '0' && !token) {
            message = '비인증 GitHub API 요청 한도에 도달했습니다. GitHub 토큰(PAT)을 입력해 다시 시도해 주세요.';
          } else {
            message = 'GitHub API 접근이 거부되었습니다. 토큰의 Repository permissions → Contents를 Read-only로 설정했는지 확인해 주세요.';
          }
        } else if (dirRes.status === 404) {
          if (!token) {
            message = `프라이빗 저장소이거나 경로를 찾을 수 없습니다(${owner}/${repo}). 비공개 저장소라면 GitHub 토큰(Contents: Read-only)을 입력해 주세요.`;
          } else {
            const repoCheck = await fetch(
              `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`,
              { headers: { ...baseHeaders, Accept: 'application/vnd.github+json' } }
            ).catch(() => null);

            if (!repoCheck || repoCheck.status === 404) {
              message = `입력한 토큰에 ${owner}/${repo} 저장소 접근 권한이 없습니다. 토큰 발급 시 ① Repository access에서 '${repo}' 저장소를 선택하고, ② Repository permissions → Contents를 'Read-only'로 설정해 주세요.`;
            } else if (repoCheck.ok) {
              const repoMeta = await repoCheck.json().catch(() => ({}));
              if (repoMeta.default_branch && repoMeta.default_branch !== branch) {
                message = `브랜치 '${branch}'를 찾을 수 없습니다. 이 저장소의 기본 브랜치는 '${repoMeta.default_branch}'입니다. 브랜치 칸을 '${repoMeta.default_branch}'로 변경해 다시 시도해 주세요.`;
              } else {
                message = `저장소(${owner}/${repo}) 접근은 성공했지만, '${branch}' 브랜치에서 '${cleanPath}' 경로를 찾지 못했습니다. 폴더/파일 이름의 철자와 대소문자를 확인해 주세요.`;
              }
            } else {
              message = `저장소(${owner}/${repo}) 확인 실패 (HTTP ${repoCheck.status}). 토큰 권한(Contents: Read-only)을 확인해 주세요.`;
            }
          }
        }
        sendJson(res, dirRes.status, { error: message });
        return;
      }

      const dirEntries = await dirRes.json();
      if (!Array.isArray(dirEntries)) {
        sendJson(res, 400, { error: '지정한 경로의 상위 항목이 폴더가 아닙니다.' });
        return;
      }

      const targetEntry = dirEntries.find((item) => item.name === fileName && item.type === 'file');
      if (!targetEntry || !targetEntry.sha) {
        sendJson(res, 404, { error: `폴더 안에서 "${fileName}" 파일을 찾을 수 없습니다.` });
        return;
      }

      const blobUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/blobs/${encodeURIComponent(targetEntry.sha)}`;
      const blobRes = await fetch(blobUrl, {
        headers: {
          ...baseHeaders,
          Accept: 'application/vnd.github.raw+json',
        },
      });

      if (!blobRes.ok) {
        sendJson(res, blobRes.status, { error: `GitHub 파일 본문 다운로드 실패 (HTTP ${blobRes.status})` });
        return;
      }

      const rawBuf = Buffer.from(await blobRes.arrayBuffer());
      const payload = allowGzip ? zlib.gzipSync(rawBuf, { level: 6 }) : rawBuf;
      const totalChunks = Math.max(1, Math.ceil(payload.length / CHUNK_SIZE));

      if (totalChunks > 1) {
        const cacheKey = `${owner}/${repo}:${targetEntry.sha}:${allowGzip ? 'gz' : 'raw'}:${tokenDigest}`;
        transientChunkCache.set(cacheKey, {
          payload,
          fileName,
          compressed: allowGzip,
          expiresAt: Date.now() + CACHE_TTL_MS,
        });
      }

      const start = chunkIndex * CHUNK_SIZE;
      const slice = payload.subarray(start, Math.min(payload.length, start + CHUNK_SIZE));

      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('X-File-Name', encodeURIComponent(fileName));
      res.setHeader('X-File-Sha', targetEntry.sha);
      res.setHeader('X-Compressed', allowGzip ? 'gzip' : 'none');
      res.setHeader('X-Chunk-Index', String(chunkIndex));
      res.setHeader('X-Total-Chunks', String(totalChunks));
      res.end(slice);
    } catch (err) {
      sendJson(res, 502, {
        error: `GitHub API 통신 중 오류가 발생했습니다: ${err?.message || '알 수 없는 네트워크 오류'}`,
      });
    }
  };
}

function swPrecacheManifestPlugin() {
  return {
    name: 'sw-precache-manifest',
    apply: 'build',
    closeBundle() {
      const distDir = path.resolve(process.cwd(), 'dist');
      const swPath = path.join(distDir, 'sw.js');
      if (!fs.existsSync(swPath)) return;

      const collected = [];
      const walk = (dir, relBase = '') => {
        if (!fs.existsSync(dir)) return;
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          const rel = relBase ? `${relBase}/${entry.name}` : entry.name;
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            if (rel === 'versions' || rel === 'meditation') continue;
            walk(full, rel);
          } else if (entry.isFile()) {
            if (
              rel === 'sw.js' ||
              rel === 'versions.json' ||
              rel.endsWith('.map') ||
              rel.endsWith('.wasm') ||
              /verovio-module/i.test(rel)
            ) {
              continue;
            }
            if (rel.startsWith('assets/')) {
              collected.push(`./${rel}`);
            }
          }
        }
      };

      walk(distDir);
      collected.sort();

      const swSource = fs.readFileSync(swPath, 'utf8');
      const marker = 'const PRECACHE_ASSETS = [];';
      if (swSource.includes(marker)) {
        const injected = `const PRECACHE_ASSETS = ${JSON.stringify(collected)};`;
        fs.writeFileSync(swPath, swSource.replace(marker, injected), 'utf8');
      }
    },
  };
}

function githubProxyPlugin() {
  return {
    name: 'github-same-origin-proxy',
    configureServer(server) {
      server.middlewares.use(createGithubProxyMiddleware());
    },
    configurePreviewServer(server) {
      server.middlewares.use(createGithubProxyMiddleware());
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), githubProxyPlugin(), swPrecacheManifestPlugin()],
  worker: {
    format: 'es',
  },
});
