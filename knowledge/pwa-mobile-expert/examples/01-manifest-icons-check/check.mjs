// Verifies the manifest against Chromium's required members (MDN "Making PWAs installable")
// and asks Chromium itself what it sees (CDP Page.getAppManifest / getInstallabilityErrors).
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright'); // global install; use `npm i -D playwright` elsewhere
import { start } from './server.mjs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const server = await start(join(here, 'public'));
const origin = `http://127.0.0.1:${server.address().port}`;

/** Pure check of the manifest JSON. Returns a list of problems (empty = ok). */
export function checkManifest(m) {
  const errs = [];
  if (!m.name && !m.short_name) errs.push('name or short_name required');
  if (!m.short_name) errs.push('short_name recommended (home-screen label)');
  if (!m.id) errs.push('id recommended (stable app identity)');
  if (!m.start_url) errs.push('start_url required');
  if (!['standalone', 'fullscreen', 'minimal-ui'].includes(m.display) && !m.display_override) errs.push('display (standalone) or display_override required');
  if (m.prefer_related_applications === true) errs.push('prefer_related_applications must be false/absent');
  const icons = m.icons ?? [];
  const has = (px) => icons.some((i) => (i.sizes ?? '').split(' ').includes(`${px}x${px}`));
  if (!has(192)) errs.push('missing 192x192 icon');
  if (!has(512)) errs.push('missing 512x512 icon');
  if (!icons.some((i) => (i.purpose ?? '').split(' ').includes('maskable'))) errs.push('missing maskable icon');
  if (m.scope && m.start_url && !new URL(m.start_url, 'http://x/').pathname.startsWith(new URL(m.scope, 'http://x/').pathname)) errs.push('start_url must be inside scope');
  if (!(m.screenshots ?? []).some((s) => s.form_factor === 'narrow')) errs.push('narrow screenshot recommended');
  if (!m.description) errs.push('description recommended (Android rich install sheet)');
  return errs;
}

const res = await fetch(`${origin}/manifest.webmanifest`);
const ctype = res.headers.get('content-type');
const json = await res.json();
const problems = checkManifest(json);
console.log('content-type:', ctype);
console.log('static check problems:', problems);
if (ctype !== 'application/manifest+json' || problems.length) process.exitCode = 1;

// Every icon URL must resolve to an image.
for (const i of json.icons) {
  const r = await fetch(new URL(i.src, origin));
  if (!r.ok || !r.headers.get('content-type').startsWith('image/')) { console.log('icon broken', i.src); process.exitCode = 1; }
}

const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(origin);
const cdp = await page.context().newCDPSession(page);
const { url, errors, data } = await cdp.send('Page.getAppManifest');
console.log('chromium manifest url:', url);
console.log('chromium manifest parse errors:', errors.map((e) => e.message));
const parsed = JSON.parse(data);
console.log('chromium sees name/id/display:', parsed.name, parsed.id, parsed.display);
if (!url.endsWith('/manifest.webmanifest') || errors.length || parsed.display !== 'standalone') process.exitCode = 1;
const inst = await cdp.send('Page.getInstallabilityErrors');
console.log('chromium installability errors:', inst.installabilityErrors.map((e) => e.errorId));
const apple = await page.$eval('link[rel=apple-touch-icon]', (l) => l.getAttribute('href'));
console.log('apple-touch-icon:', apple);
await browser.close(); server.close();
console.log(process.exitCode ? 'FAIL' : 'OK');
