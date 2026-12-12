// Real-Chromium check of the wiring. Headless Chromium never fires beforeinstallprompt itself,
// so we dispatch a synthetic event shaped like BeforeInstallPromptEvent. iOS path uses an iPhone UA context.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = join(dirname(fileURLToPath(import.meta.url)), 'public');
const types = { '.html': 'text/html', '.js': 'text/javascript' };
const server = createServer(async (req, res) => {
  const p = req.url === '/' ? '/index.html' : req.url.split('?')[0];
  try { res.writeHead(200, { 'content-type': types[extname(p)] }).end(await readFile(join(root, p))); } catch { res.writeHead(404).end(); }
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();

// Android/Chromium path
{
  const page = await (await browser.newContext()).newPage();
  await page.goto(origin);
  assert.equal(await page.isHidden('#install'), true, 'button hidden until the browser says installable');
  await page.evaluate(() => {
    const e = new Event('beforeinstallprompt', { cancelable: true });
    e.prompt = async () => { window.__prompted = (window.__prompted ?? 0) + 1; return { outcome: 'accepted' }; };
    window.dispatchEvent(e);
    window.__defaultPrevented = e.defaultPrevented;
  });
  assert.equal(await page.evaluate(() => window.__defaultPrevented), true);
  assert.equal(await page.isVisible('#install'), true);
  await page.click('#install');
  await page.waitForFunction(() => window.__outcome === 'accepted');
  assert.equal(await page.evaluate(() => window.__prompted), 1);
  assert.equal(await page.isHidden('#install'), true, 'button hides after use');
  assert.equal(await page.isHidden('#ios-help'), true, 'no iOS card on Android');
  console.log('chromium: capture -> show -> prompt() once -> hide: ok');
}
// iOS path: iPhone UA, no event ever fires
{
  const ctx = await browser.newContext({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1' });
  const page = await ctx.newPage();
  await page.goto(origin);
  assert.equal(await page.isVisible('#ios-help'), true);
  assert.equal(await page.isHidden('#install'), true);
  await page.click('#ios-dismiss');
  await page.reload();
  assert.equal(await page.isHidden('#ios-help'), true, 'dismissal persists');
  console.log('iPhone UA: help card shown, dismissible, stays dismissed: ok');
}
await browser.close(); server.close();
console.log('ALL OK');
