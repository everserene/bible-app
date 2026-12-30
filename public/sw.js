const CACHE_PREFIX = 'meditation-public-shell-';
const CACHE_NAME = 'meditation-public-shell-v1';
const FONT_CACHE_NAME = 'meditation-public-fonts-v1';
const HYMN_AUDIO_CACHE_NAME = 'meditation-public-audio-v1';

const CORE_SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',
  './favicon.svg',
];

// Automatically populated at Vite build time with every generated ./assets/* JS/CSS/worker chunk
const PRECACHE_ASSETS = [];

function fetchWithTimeout(request, timeoutMs) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(new Error('SW network timeout'));
      }
    }, timeoutMs);

    fetch(request)
      .then((res) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(res);
        }
      })
      .catch((err) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(err);
        }
      });
  });
}

self.addEventListener('install', (event) => {
  const urlsToCache = [...new Set([...CORE_SHELL, ...PRECACHE_ASSETS])];
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(
        urlsToCache.map((url) =>
          cache.add(new Request(url, { cache: 'reload' })).catch(() => cache.add(url))
        )
      )
    )
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  // ONLY remove older app-shell caches. Preserve transformers-cache (95MB Whisper model),
  // experimental_transformers-hash-cache, and bible-nkrv-fonts-v1 forever across updates!
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME)
          .map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Cache Google Fonts stylesheets & font binaries so offline launch never blocks or loses fonts
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(
      caches.open(FONT_CACHE_NAME).then((fontCache) =>
        fontCache.match(request).then((cached) => {
          const networkPromise = fetchWithTimeout(request, 2500)
            .then((res) => {
              if (res && (res.ok || res.type === 'opaque')) {
                fontCache.put(request, res.clone()).catch(() => {});
              }
              return res;
            })
            .catch(() => cached || new Response('', { status: 204 }));
          return cached || networkPromise;
        })
      )
    );
    return;
  }

  if (
    url.origin !== self.location.origin ||
    url.pathname.startsWith('/api/') ||
    url.pathname.includes('/versions/') ||
    url.pathname.endsWith('/versions.json')
  ) {
    return;
  }

  // Fast offline-resilient navigation: try network with 2.2s timeout, instant fallback to precached index.html
  if (request.mode === 'navigate') {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cachedShell =
          (await cache.match(request, { ignoreSearch: true })) ||
          (await cache.match('./index.html')) ||
          (await cache.match('./'));

        try {
          const networkRes = await fetchWithTimeout(request, cachedShell ? 2200 : 6000);
          if (networkRes && networkRes.ok) {
            cache.put(request, networkRes.clone()).catch(() => {});
            cache.put('./index.html', networkRes.clone()).catch(() => {});
            return networkRes;
          }
          if (cachedShell) return cachedShell;
          return networkRes;
        } catch {
          if (cachedShell) return cachedShell;
          return new Response(
            '<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>오프라인</title><body style="font-family:sans-serif;padding:32px;text-align:center"><h2>오프라인 상태입니다</h2><p>네트워크가 연결된 상태에서 한 번 열어두시면 이후에는 오프라인에서도 바로 열립니다.</p></body></html>',
            { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
          );
        }
      })
    );
    return;
  }

  // Auto-synced church feed JSON (/data/church-feed-*.json): network-first with offline cache fallback
  if (url.pathname.includes('/data/church-feed-')) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cleanKey = `${url.origin}${url.pathname}`;
        try {
          const networkRes = await fetchWithTimeout(request, 3500);
          if (networkRes && networkRes.ok) {
            cache.put(cleanKey, networkRes.clone()).catch(() => {});
            return networkRes;
          }
        } catch {
          // Offline or timeout: fall back to cached feed below
        }
        return (
          (await cache.match(cleanKey)) ||
          new Response(JSON.stringify({ offline: true }), {
            status: 503,
            headers: { 'Content-Type': 'application/json' },
          })
        );
      })
    );
    return;
  }

  // High-quality hymn performance audio (/audio/hymns/*.mp3|m4a):
  // Cache full 200 OK binary in persistent HYMN_AUDIO_CACHE_NAME and slice 206 Partial Content
  // locally so offline seeking & A-B looping work smoothly on Samsung Internet & Chrome Android!
  if (url.pathname.includes('/audio/hymns/')) {
    event.respondWith(
      caches.open(HYMN_AUDIO_CACHE_NAME).then(async (audioCache) => {
        const cleanUrl = `${url.origin}${url.pathname}`;
        let fullRes = await audioCache.match(cleanUrl);
        if (!fullRes) {
          const fetched = await fetch(cleanUrl, { credentials: 'same-origin' });
          if (fetched && fetched.ok && fetched.status === 200) {
            await audioCache.put(cleanUrl, fetched.clone()).catch(() => {});
            fullRes = fetched;
          } else {
            return fetched;
          }
        }

        const rangeHeader = request.headers.get('range');
        if (!rangeHeader) {
          return fullRes;
        }

        const buf = await fullRes.arrayBuffer();
        const total = buf.byteLength;
        const m = rangeHeader.match(/bytes=(\d+)-(\d*)/i);
        const start = m ? Math.min(total - 1, Number.parseInt(m[1], 10) || 0) : 0;
        const end =
          m && m[2] ? Math.min(total - 1, Number.parseInt(m[2], 10)) : total - 1;
        const chunk = buf.slice(start, end + 1);
        const contentType = fullRes.headers.get('content-type') || 'audio/mpeg';

        return new Response(chunk, {
          status: 206,
          statusText: 'Partial Content',
          headers: {
            'Content-Type': contentType,
            'Content-Length': String(chunk.byteLength),
            'Content-Range': `bytes ${start}-${end}/${total}`,
            'Accept-Ranges': 'bytes',
          },
        });
      })
    );
    return;
  }

  // Static app shell & Vite hashed JS/CSS/worker chunks: cache-first for instant offline execution
  // Large .wasm binaries & Verovio engraving WASM bundle go into a persistent cache so they are never re-downloaded across app updates
  const targetCacheName =
    url.pathname.endsWith('.wasm') || /verovio-module/i.test(url.pathname)
      ? 'bible-nkrv-wasm-v1'
      : CACHE_NAME;
  event.respondWith(
    caches.open(targetCacheName).then((cache) =>
      cache.match(request).then((cached) => {
        if (cached) {
          // For unhashed root files (manifest/icons), refresh gently in background when online
          if (!url.pathname.includes('/assets/')) {
            fetch(request)
              .then((res) => {
                if (res && res.ok) cache.put(request, res.clone()).catch(() => {});
              })
              .catch(() => {});
          }
          return cached;
        }

        return fetch(request)
          .then((res) => {
            if (res && res.ok) {
              cache.put(request, res.clone()).catch(() => {});
            }
            return res;
          })
          .catch(
            () =>
              cache.match(request, { ignoreSearch: true }) ||
              new Response('', { status: 504 })
          );
      })
    )
  );
});
