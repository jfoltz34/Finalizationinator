// Service worker for Supplement Export QA. Human-reviewed changes only (Console deny-list).
//
// Rules (docs/03 section 6, baseline B-9):
//  - Handles ONLY same-origin GET requests for the static page shells and static assets.
//  - NEVER touches /api/**, cross-origin requests (Supabase, Google), any request that carries an
//    Authorization header, or /auth/ URLs with query strings other than mode=signin|signup|forgot
//    (callback and reset links carry ?code= / tokens). Not intercepted = straight to the network.
//  - Never stores a response that is not 200, is a redirect, or says Cache-Control: no-store/private.
//  - Update: a new worker installs and WAITS; the page asks the user, then posts 'skipWaiting'.
//
// BUILD_ID: bump on every release that changes this file's rules. Page HTML is fetched
// network-first, so a stale BUILD_ID does not serve stale pages; it only controls cache names.
const BUILD_ID = 'v1';
const SHELL_CACHE = `shell-${BUILD_ID}`;
const ASSET_CACHE = `assets-${BUILD_ID}`;

// Page shells of the L-1 pages (Vite multi-page output).
const SHELLS = ['/', '/auth/', '/agents/', '/how-it-works/', '/resources/', '/guide/'];
const STATIC = ['/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png', '/icons/apple-touch-icon-180.png'];
const AUTH_OK_MODES = new Set(['signin', 'signup', 'forgot']);

function normalizeShell(pathname) {
  // '/agents' and '/agents/index.html' both map to '/agents/'.
  let p = pathname.replace(/index\.html$/, '');
  if (!p.endsWith('/') && SHELLS.includes(`${p}/`)) p += '/';
  return p;
}

/** Decide what the worker does with a request: 'shell' | 'asset' | 'static' | null (do not intercept). */
function classify(request, selfOrigin) {
  if (request.method !== 'GET') return null;
  if (request.headers.has('authorization')) return null;
  if (request.headers.has('range')) return null;
  if (request.cache === 'only-if-cached' && request.mode !== 'same-origin') return null;
  let url;
  try { url = new URL(request.url); } catch { return null; }
  if (url.origin !== selfOrigin) return null;
  const path = url.pathname;
  if (path === '/api' || path.startsWith('/api/')) return null;
  if (path === '/sw.js') return null;
  if (path.startsWith('/assets/')) return 'asset';
  if (STATIC.includes(path) || path.startsWith('/icons/')) return 'static';
  const shellPath = normalizeShell(path);
  if (SHELLS.includes(shellPath) && request.mode === 'navigate') {
    if (shellPath === '/auth/' && url.search) {
      const params = new URLSearchParams(url.search);
      const keys = [...params.keys()];
      const ok = keys.length === 1 && keys[0] === 'mode' && AUTH_OK_MODES.has(params.get('mode'));
      if (!ok) return null;
    }
    return 'shell';
  }
  return null;
}

function storable(response) {
  if (!response || response.status !== 200 || response.redirected || response.type !== 'basic') return false;
  const cc = response.headers.get('cache-control') || '';
  return !/no-store|private/i.test(cc);
}

self.addEventListener('install', (event) => {
  // No skipWaiting() here: updates wait for the user.
  event.waitUntil((async () => {
    const shell = await caches.open(SHELL_CACHE);
    const assets = await caches.open(ASSET_CACHE);
    const found = new Set();
    for (const path of SHELLS) {
      let res = null;
      try { res = await fetch(path, { cache: 'reload', credentials: 'omit' }); } catch { /* handled below */ }
      if (!storable(res)) {
        if (path === '/') throw new Error('precache failed: /'); // the home shell is required
        console.warn(`sw: skipping ${path} (not available)`);
        continue;
      }
      const html = await res.clone().text();
      for (const m of html.matchAll(/(?:src|href)="(\/assets\/[^"?#]+)"/g)) found.add(m[1]);
      await shell.put(path, res);
    }
    for (const path of STATIC) {
      const res = await fetch(path, { cache: 'reload', credentials: 'omit' });
      if (storable(res)) await shell.put(path, res);
    }
    // Hashed bundles referenced by the shells: best effort (lazy chunks are cached at runtime).
    await Promise.all([...found].map(async (path) => {
      try {
        const res = await fetch(path, { credentials: 'omit' });
        if (storable(res)) await assets.put(path, res);
      } catch { /* runtime caching will fill it */ }
    }));
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keep = new Set([SHELL_CACHE, ASSET_CACHE]);
    for (const key of await caches.keys()) if (!keep.has(key)) await caches.delete(key);
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  const d = event.data;
  if (d === 'skipWaiting' || (d && d.type === 'skipWaiting')) self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const kind = classify(event.request, self.location.origin);
  if (!kind) return; // no respondWith: the browser handles it as if no worker existed
  event.respondWith(kind === 'shell' ? networkFirstShell(event) : cacheFirst(event, kind));
});

async function networkFirstShell(event) {
  const { request } = event;
  const shellPath = normalizeShell(new URL(request.url).pathname);
  try {
    const res = await fetch(request);
    if (storable(res)) {
      const copy = res.clone();
      event.waitUntil(caches.open(SHELL_CACHE).then((c) => c.put(shellPath, copy)).catch(() => {}));
    }
    return res;
  } catch {
    const hit = await caches.match(shellPath, { cacheName: SHELL_CACHE });
    return hit || Response.error();
  }
}

async function cacheFirst(event, kind) {
  const { request } = event;
  const name = kind === 'asset' ? ASSET_CACHE : SHELL_CACHE;
  const hit = await caches.match(request, { cacheName: name, ignoreSearch: true });
  if (hit) return hit;
  const res = await fetch(request);
  if (storable(res)) {
    const copy = res.clone();
    event.waitUntil(caches.open(name).then((c) => c.put(request, copy)).catch(() => {}));
  }
  return res;
}
