// Example service worker. Mirrors the project's rules (skill service-worker-offline):
//  - versioned precache of the app shell, old caches deleted on activate
//  - network-first + cache fallback for GET /api/ecfr|fda|hts/*
//  - NEVER cache or even intercept /api/auth|agents|jobs|proposals, or responses with Cache-Control: no-store
//  - update flow: new worker waits; page posts 'skipWaiting'; clients.claim() on activate
const VERSION = '__VERSION__'; // replaced by the demo server; in the real build use a content hash
const SHELL_CACHE = `shell-${VERSION}`;
const DATA_CACHE = `data-${VERSION}`;
const SHELL = ['/', '/index.html', '/app.js'];

const NEVER_CACHE = /^\/api\/(auth|agents|jobs|proposals)(\/|$)/;
const CACHEABLE_DATA = /^\/api\/(ecfr|fda|hts)(\/|$)/;

self.addEventListener('install', (event) => {
  // No skipWaiting() here: an update waits until the user accepts the banner.
  event.waitUntil(caches.open(SHELL_CACHE).then((c) => c.addAll(SHELL)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keep = new Set([SHELL_CACHE, DATA_CACHE]);
    for (const key of await caches.keys()) if (!keep.has(key)) await caches.delete(key);
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data === 'skipWaiting') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;            // POST etc: never cached (MDN Caching guide)
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (NEVER_CACHE.test(url.pathname)) return;      // no respondWith => straight to network, untouched
  if (CACHEABLE_DATA.test(url.pathname)) { event.respondWith(networkFirst(request)); return; }
  if (url.pathname.startsWith('/api/')) return;    // any other API: network only
  event.respondWith(shellFirst(request));
});

async function shellFirst(request) {
  const cached = await caches.match(request, { ignoreSearch: true });
  if (cached) return cached;
  try {
    return await fetch(request);
  } catch {
    // Offline navigation to an uncached route: serve the shell so the SPA can render its offline state.
    if (request.mode === 'navigate') return (await caches.match('/index.html')) ?? Response.error();
    return Response.error();
  }
}

async function networkFirst(request) {
  const cache = await caches.open(DATA_CACHE);
  try {
    const res = await fetch(request);
    const cc = res.headers.get('cache-control') ?? '';
    if (res.ok && !/no-store/i.test(cc)) {
      // Stamp when we cached it so the UI can say "offline, data from {date}".
      const headers = new Headers(res.headers);
      headers.set('x-sw-cached-at', new Date().toISOString());
      const body = await res.clone().blob();
      await cache.put(request, new Response(body, { status: res.status, statusText: res.statusText, headers }));
    }
    return res;
  } catch {
    const hit = await cache.match(request);
    if (hit) {
      const headers = new Headers(hit.headers);
      headers.set('x-sw-from-cache', '1');
      return new Response(await hit.blob(), { status: hit.status, headers });
    }
    return Response.error();
  }
}
