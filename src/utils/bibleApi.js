/* External Bible API adapter + GitHub private/public repository file loader:
   1) Same-origin /api/github-fetch pass-through proxy (avoids preview iframe CSP & CORS issues)
      with automatic fallback to direct GitHub REST API (directory SHA + Git Blobs base64 decode).
   2) API.Bible (scripture.api.bible v1) using API key + Bible ID
   3) Custom REST JSON endpoint using URL template (e.g. https://api.example.com/bible/{book}/{chapter})
*/

import { BOOKS_META } from '../data/booksMeta.js';

export const DEFAULT_GITHUB_SOURCE = {
  owner: 'everserene',
  repo: 'script',
  branch: 'main',
  path: 'bible-data/bible_data.json',
};

/**
 * Parses a GitHub blob or raw URL into { owner, repo, branch, path }.
 */
export function parseGithubUrl(input) {
  if (!input) return null;
  const trimmed = input.trim();

  const blobMatch = trimmed.match(
    /^https?:\/\/github\.com\/([^/]+)\/([^/]+)\/(?:blob|raw)\/(?:refs\/heads\/)?([^/]+)\/(.+?)(?:\?.*)?$/i
  );
  if (blobMatch) {
    return {
      owner: blobMatch[1],
      repo: blobMatch[2],
      branch: decodeURIComponent(blobMatch[3]),
      path: decodeURIComponent(blobMatch[4]),
    };
  }

  const rawMatch = trimmed.match(
    /^https?:\/\/raw\.githubusercontent\.com\/([^/]+)\/([^/]+)\/(?:refs\/heads\/)?([^/]+)\/(.+?)(?:\?.*)?$/i
  );
  if (rawMatch) {
    return {
      owner: rawMatch[1],
      repo: rawMatch[2],
      branch: decodeURIComponent(rawMatch[3]),
      path: decodeURIComponent(rawMatch[4]),
    };
  }

  return null;
}

function decodeBase64ToArrayBuffer(b64) {
  const clean = String(b64 || '').replace(/\s+/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

async function fetchGithubDirect({ owner, repo, branch, path, token }) {
  const headers = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const segments = path.split('/').filter(Boolean);
  const fileName = segments[segments.length - 1];
  const parentDir = segments.slice(0, -1).map(encodeURIComponent).join('/');
  const dirUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${parentDir}?ref=${encodeURIComponent(branch)}`;

  const dirRes = await fetch(dirUrl, { headers });
  if (dirRes.status === 401) {
    throw new Error('GitHub 토큰 인증에 실패했습니다. 토큰이 만료되었거나 올바르지 않은지 확인해 주세요.');
  }
  if (dirRes.status === 403) {
    throw new Error('GitHub API 접근이 거부되었습니다. 토큰의 Contents(Read-only) 권한 또는 요청 한도를 확인해 주세요.');
  }
  if (dirRes.status === 404) {
    if (!token) {
      throw new Error(
        `프라이빗 저장소이거나 경로를 찾을 수 없습니다(${owner}/${repo}). 비공개 저장소라면 Contents: Read-only 권한의 토큰(PAT)을 입력해 주세요.`
      );
    }
    throw new Error(
      `파일 경로(${path}) 또는 브랜치(${branch})를 찾을 수 없습니다. 토큰에 ${owner}/${repo} 접근 권한이 포함되어 있는지 확인해 주세요.`
    );
  }
  if (!dirRes.ok) {
    throw new Error(`GitHub 저장소 조회 실패 (HTTP ${dirRes.status})`);
  }

  const dirEntries = await dirRes.json();
  if (!Array.isArray(dirEntries)) {
    throw new Error('지정한 상위 경로가 폴더가 아닙니다. 파일 경로를 다시 확인해 주세요.');
  }

  const targetEntry = dirEntries.find((item) => item.name === fileName && item.type === 'file');
  if (!targetEntry || !targetEntry.sha) {
    throw new Error(`폴더 안에서 "${fileName}" 파일을 찾을 수 없습니다.`);
  }

  // Use default JSON response (no custom Accept header) and decode base64 so CORS preflight never rejects Accept
  const blobUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/blobs/${encodeURIComponent(targetEntry.sha)}`;
  const blobRes = await fetch(blobUrl, { headers });
  if (!blobRes.ok) {
    throw new Error(`GitHub 파일 본문 다운로드 실패 (HTTP ${blobRes.status})`);
  }
  const blobJson = await blobRes.json();
  if (!blobJson?.content) {
    throw new Error('GitHub Blob 응답에서 본문 데이터를 찾지 못했습니다.');
  }

  const buffer = decodeBase64ToArrayBuffer(blobJson.content);
  return {
    buffer,
    fileName,
    size: targetEntry.size || buffer.byteLength,
    sha: targetEntry.sha,
  };
}

async function decompressGzipBuffer(compressedBytes) {
  const ds = new DecompressionStream('gzip');
  const writer = ds.writable.getWriter();
  writer.write(compressedBytes);
  writer.close();
  const response = new Response(ds.readable);
  return await response.arrayBuffer();
}

function concatUint8Arrays(parts) {
  const totalLength = parts.reduce((sum, p) => sum + p.byteLength, 0);
  const out = new Uint8Array(totalLength);
  let offset = 0;
  parts.forEach((p) => {
    out.set(p, offset);
    offset += p.byteLength;
  });
  return out;
}

/**
 * Fetch a file from a public or private GitHub repository.
 * Uses same-origin /api/github-fetch with gzip + 2 MB chunked transfer so large JSON files
 * never get truncated by the 4 MB preview proxy response cap, falling back to direct GitHub API
 * when hosted statically without the middleware.
 */
export async function fetchGithubRepoFile({
  owner,
  repo,
  branch = 'main',
  path,
  token = '',
  onProgress,
}) {
  const cleanOwner = (owner || '').trim();
  const cleanRepo = (repo || '').trim();
  const cleanBranch = (branch || 'main').trim();
  const cleanPath = (path || '').trim().replace(/^\/+/, '');
  const cleanToken = (token || '').replace(/\s+/g, '');

  if (!cleanOwner || !cleanRepo || !cleanPath) {
    throw new Error('GitHub 저장소(owner/repo)와 파일 경로를 모두 입력해 주세요.');
  }

  if (cleanToken && /[^\x21-\x7E]/.test(cleanToken)) {
    throw new Error(
      'GitHub 토큰에 허용되지 않는 문자(한글/공백 등)가 포함되어 있습니다. 토큰을 다시 복사해 입력해 주세요.'
    );
  }

  const canDecompressGzip = typeof DecompressionStream !== 'undefined';

  // 1. Prefer same-origin chunked+gzipped proxy endpoint when available
  try {
    const firstRes = await fetch('/api/github-fetch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        owner: cleanOwner,
        repo: cleanRepo,
        branch: cleanBranch,
        path: cleanPath,
        token: cleanToken,
        chunkIndex: 0,
        allowGzip: canDecompressGzip,
      }),
    });

    if (firstRes.ok) {
      const firstBytes = new Uint8Array(await firstRes.arrayBuffer());
      const totalChunks = Math.max(1, parseInt(firstRes.headers.get('X-Total-Chunks') || '1', 10));
      const sha = firstRes.headers.get('X-File-Sha') || '';
      const compressed = firstRes.headers.get('X-Compressed') === 'gzip';
      const rawName = firstRes.headers.get('X-File-Name');
      const fileName = rawName
        ? decodeURIComponent(rawName)
        : cleanPath.split('/').pop() || 'bible.json';

      const parts = [firstBytes];
      onProgress?.({ current: 1, total: totalChunks });

      for (let idx = 1; idx < totalChunks; idx += 1) {
        const nextRes = await fetch('/api/github-fetch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            owner: cleanOwner,
            repo: cleanRepo,
            branch: cleanBranch,
            path: cleanPath,
            token: cleanToken,
            sha,
            chunkIndex: idx,
            allowGzip: canDecompressGzip,
          }),
        });
        if (!nextRes.ok) {
          throw new Error(`파일 분할 수신 실패 (${idx + 1}/${totalChunks}, HTTP ${nextRes.status})`);
        }
        parts.push(new Uint8Array(await nextRes.arrayBuffer()));
        onProgress?.({ current: idx + 1, total: totalChunks });
      }

      const merged = concatUint8Arrays(parts);
      const finalBuffer = compressed ? await decompressGzipBuffer(merged) : merged.buffer;

      return {
        buffer: finalBuffer,
        fileName,
        size: finalBuffer.byteLength,
        sha,
      };
    }

    // If middleware returned a structured JSON error (400/401/403/404/502), surface it immediately
    const ct = firstRes.headers.get('content-type') || '';
    if (ct.includes('application/json')) {
      const errData = await firstRes.json().catch(() => null);
      if (errData?.error) {
        throw new Error(errData.error);
      }
    }

    // Only fall back to direct browser fetch when proxy route itself does not exist (404/405)
    if (firstRes.status !== 404 && firstRes.status !== 405) {
      throw new Error(`서버 프록시 요청 실패 (HTTP ${firstRes.status})`);
    }
  } catch (err) {
    if (err instanceof Error && !/Failed to fetch|NetworkError|Load failed/i.test(err.message)) {
      throw err;
    }
  }

  // 2. Fallback: Direct browser fetch to api.github.com (no custom Accept header)
  try {
    return await fetchGithubDirect({
      owner: cleanOwner,
      repo: cleanRepo,
      branch: cleanBranch,
      path: cleanPath,
      token: cleanToken,
    });
  } catch (err) {
    if (/Failed to fetch|NetworkError|Load failed/i.test(err?.message || '')) {
      throw new Error(
        '네트워크 또는 브라우저 보안 정책(CORS/CSP)으로 GitHub에 연결하지 못했습니다. 토큰과 인터넷 연결을 확인하거나, 로컬 파일 탭에서 JSON 파일을 직접 올려 사용해 주세요.'
      );
    }
    throw err;
  }
}

// Standard USFM 3-letter book codes matching API.Bible
export const USFM_CODES = [
  'GEN', 'EXO', 'LEV', 'NUM', 'DEU', 'JOS', 'JDG', 'RUT', '1SA', '2SA',
  '1KI', '2KI', '1CH', '2CH', 'EZR', 'NEH', 'EST', 'JOB', 'PSA', 'PRO',
  'ECC', 'SNG', 'ISA', 'JER', 'LAM', 'EZK', 'DAN', 'HOS', 'JOL', 'AMO',
  'OBA', 'JON', 'MIC', 'NAM', 'HAB', 'ZEP', 'HAG', 'ZEC', 'MAL',
  'MAT', 'MRK', 'LUK', 'JHN', 'ACT', 'ROM', '1CO', '2CO', 'GAL', 'EPH',
  'PHP', 'COL', '1TH', '2TH', '1TI', '2TI', 'TIT', 'PHM', 'HEB', 'JAS',
  '1PE', '2PE', '1JN', '2JN', '3JN', 'JUD', 'REV',
];

function stripHtmlAndSplitVerses(rawContent) {
  if (!rawContent) return [];
  const plain = String(rawContent)
    .replace(/<span[^>]*class="v"[^>]*>(\d+)<\/span>/gi, '\n[$1] ')
    .replace(/<sup[^>]*>(\d+)<\/sup>/gi, '\n[$1] ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const matches = [...plain.matchAll(/\[(\d+)\]\s*([^[]*)/g)];
  if (matches.length > 0) {
    const out = [];
    matches.forEach((m) => {
      const vNum = parseInt(m[1], 10);
      const text = m[2].trim();
      if (vNum >= 1 && text) {
        while (out.length < vNum) out.push('');
        out[vNum - 1] = text;
      }
    });
    if (out.some(Boolean)) return out;
  }

  return plain
    .split(/\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function normalizeCustomChapterPayload(json) {
  if (!json) return [];
  if (Array.isArray(json)) {
    return json.map((item) => {
      if (typeof item === 'string') return item.trim();
      return String(item?.text ?? item?.content ?? item?.verseText ?? '').trim();
    });
  }
  if (Array.isArray(json.verses)) {
    return normalizeCustomChapterPayload(json.verses);
  }
  if (json.data && Array.isArray(json.data.verses)) {
    return normalizeCustomChapterPayload(json.data.verses);
  }
  if (json.data && typeof json.data.content === 'string') {
    return stripHtmlAndSplitVerses(json.data.content);
  }
  if (typeof json.content === 'string') {
    return stripHtmlAndSplitVerses(json.content);
  }
  return [];
}

export async function fetchChapterFromApi(apiConfig, bookId, chapter) {
  if (!apiConfig || !apiConfig.mode) {
    throw new Error('연결된 성경 API 설정이 없습니다.');
  }

  const meta = BOOKS_META[bookId];
  const usfm = USFM_CODES[bookId];

  if (apiConfig.mode === 'apibible') {
    const base = (apiConfig.baseUrl || 'https://api.scripture.api.bible/v1').replace(/\/+$/, '');
    const bibleId = (apiConfig.bibleId || '').trim();
    const apiKey = (apiConfig.apiKey || '').trim();
    if (!bibleId || !apiKey) {
      throw new Error('API.Bible의 API Key와 Bible ID를 모두 입력해 주세요.');
    }

    const chapterId = `${usfm}.${chapter}`;
    const url = `${base}/bibles/${encodeURIComponent(bibleId)}/chapters/${encodeURIComponent(chapterId)}?content-type=text&include-notes=false&include-titles=false&include-chapter-numbers=false&include-verse-numbers=true`;
    const res = await fetch(url, {
      headers: {
        'api-key': apiKey,
        Accept: 'application/json',
      },
    });
    if (!res.ok) {
      throw new Error(`API 요청 실패 (HTTP ${res.status})`);
    }
    const json = await res.json();
    const verses = stripHtmlAndSplitVerses(json?.data?.content || '');
    if (verses.length === 0) {
      throw new Error('API 응답에서 본문 구절을 찾지 못했습니다.');
    }
    return verses;
  }

  const template = (apiConfig.urlTemplate || '').trim();
  if (!template) {
    throw new Error('성경 API 엔드포인트 URL 템플릿을 입력해 주세요.');
  }
  const url = template
    .replaceAll('{bookId}', String(bookId + 1))
    .replaceAll('{bookIndex}', String(bookId))
    .replaceAll('{book}', encodeURIComponent(meta.name))
    .replaceAll('{abbr}', encodeURIComponent(meta.abbr))
    .replaceAll('{usfm}', usfm)
    .replaceAll('{chapter}', String(chapter));

  const headers = { Accept: 'application/json' };
  if (apiConfig.apiKey?.trim()) {
    const headerName = (apiConfig.authHeader || 'Authorization').trim();
    headers[headerName] =
      headerName.toLowerCase() === 'authorization' && !apiConfig.apiKey.includes(' ')
        ? `Bearer ${apiConfig.apiKey.trim()}`
        : apiConfig.apiKey.trim();
  }

  const res = await fetch(url, { headers });
  if (!res.ok) {
    throw new Error(`API 요청 실패 (HTTP ${res.status})`);
  }
  const json = await res.json();
  const verses = normalizeCustomChapterPayload(json);
  if (verses.length === 0) {
    throw new Error('API 응답 JSON에서 구절 배열을 찾지 못했습니다.');
  }
  return verses;
}
