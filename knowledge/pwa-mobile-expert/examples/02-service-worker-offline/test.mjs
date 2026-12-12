// Verifies the service worker in real Chromium, including offline mode.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { start } from './server.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const { server, state } = await start(join(dirname(fileURLToPath(import.meta.url)), 'public'));
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
const context = await browser.newContext();
const page = await context.newPage();

const api = (p) => page.evaluate(async (path) => {
  try { const r = await fetch(path); return { ok: r.ok, fromCache: r.headers.get('x-sw-from-cache'), cachedAt: r.headers.get('x-sw-cached-at'), body: await r.json() }; }
  catch (e) { return { error: String(e) }; }
}, p);
const cacheKeys = () => page.evaluate(async () => { const out = {}; for (const k of await caches.keys()) out[k] = (await (await caches.open(k)).keys()).map((r) => new URL(r.url).pathname); return out; });

// 1. install: first load registers; clients.claim() makes this page controlled without reload
await page.goto(origin);
await page.evaluate(() => navigator.serviceWorker.ready);
await page.waitForFunction(() => !!navigator.serviceWorker.controller);
console.log('1 controlled by SW after first load: ok');

// 2. online: data API is network-first and gets cached; sensitive APIs are hit but never cached
const online = await api('/api/ecfr/title-21');
assert.equal(online.ok, true); assert.equal(online.fromCache, null);
for (const p of ['/api/auth/session', '/api/agents/list', '/api/jobs/1', '/api/proposals/1', '/api/ecfr/nostore']) assert.equal((await api(p)).ok, true);
const keys = await cacheKeys();
console.log('2 caches:', JSON.stringify(keys));
assert.deepEqual(keys['shell-v1'].sort(), ['/', '/app.js', '/index.html']);
assert.deepEqual(keys['data-v1'], ['/api/ecfr/title-21']);   // nothing else: auth/agents/jobs/proposals/no-store excluded

// 3. offline: shell loads, cached data served with marker, never-cache routes fail honestly
await context.setOffline(true);
const off = await api('/api/ecfr/title-21');
assert.equal(off.fromCache, '1'); assert.ok(off.cachedAt);
console.log('3a offline data served from cache, cached-at:', off.cachedAt);
for (const p of ['/api/auth/session', '/api/agents/list', '/api/jobs/1', '/api/proposals/1', '/api/ecfr/nostore', '/api/hts/never-seen']) {
  const r = await api(p); assert.ok(r.error, `${p} must fail offline, got ${JSON.stringify(r)}`);
}
console.log('3b offline: auth/agents/jobs/proposals/no-store/uncached all fail (not served stale)');
await page.reload();                                   // offline navigation answered from precache
assert.equal(await page.textContent('h1'), 'SW demo');
console.log('3c offline reload renders the cached shell');
await context.setOffline(false);

// 4. update flow: new version waits, banner shows, skipWaiting -> controllerchange, old caches deleted
state.version = 'v2';
await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r.update()));
await page.waitForSelector('#update:not([hidden])');
assert.ok((await cacheKeys())['shell-v1'], 'v1 still present while v2 waits');
await page.click('#reload');
await page.waitForFunction(() => window.__controllerChanged === true);
for (let i = 0; i < 50; i++) { // poll: waitForFunction does not reliably await async predicates
  if (Object.keys(await cacheKeys()).every((k) => k.endsWith('-v2'))) break;
  await new Promise((r) => setTimeout(r, 100));
}
assert.deepEqual(Object.keys(await cacheKeys()), ['shell-v2'], 'old caches deleted on activate');
console.log('4 update accepted; caches now:', JSON.stringify(Object.keys(await cacheKeys())));

await browser.close(); server.close();
console.log('ALL OK');
