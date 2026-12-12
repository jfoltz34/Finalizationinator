import { createRequire } from 'node:module';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const srv = http.createServer(async (q, r) => {
  const f = q.url === '/' ? '/index.html' : q.url;
  try { r.writeHead(200, { 'content-type': types[f.slice(f.lastIndexOf('.'))] }); r.end(await readFile(new URL('.' + f, import.meta.url))); }
  catch { r.writeHead(404).end(); }
});
await new Promise(r => srv.listen(0, r));
const url = `http://localhost:${srv.address().port}/`;
const browser = await chromium.launch();
// the `close` event fires asynchronously after close()/Esc, so wait for the status text
const resultIs = (p, t) => p.waitForFunction((t) => document.getElementById('result').textContent === t, t);
const active = (p) => p.evaluate(() => document.activeElement === document.body ? 'BODY' : (document.activeElement.id || document.activeElement.textContent.trim()));
try {
  const page = await browser.newPage();
  await page.goto(url);

  // 1. Keyboard open; focus moves into the dialog onto the safe default.
  await page.focus('#review'); await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => document.getElementById('approve').open), true);
  assert.equal(await active(page), 'Cancel');
  const role = await page.locator('#approve').evaluate(e => e.matches(':modal'));
  assert.equal(role, true, ':modal matches (showModal, not open attribute)');

  // 2. Focus stays inside while tabbing; background is inert.
  const seen = new Set();
  for (let i = 0; i < 6; i++) { await page.keyboard.press('Tab'); seen.add(await active(page)); }
  // Tab past the last control hands focus to the browser UI (BODY in headless): that is not a trap.
  // What must never happen is focus landing on the inert page behind the dialog.
  assert.ok([...seen].every(t => ['Cancel', 'Approve and publish', 'BODY'].includes(t)), `focus reached background: ${[...seen]}`);
  console.log('focus order while open:', [...seen].join(' > '));
  assert.equal(await page.evaluate(() => document.getElementById('other').matches(':focus')), false);

  // 3. Escape closes, focus returns to the trigger, nothing approved.
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => document.getElementById('approve').open), false);
  assert.equal(await active(page), 'review');   // restored by the browser (verify this before relying on the JS fallback)
  await resultIs(page, 'No changes were made.');

  // 4. Cancel button: same focus return.
  await page.click('#review'); await page.click('text=Cancel');
  assert.equal(await active(page), 'review');

  // 5. Approve only on explicit activation; returnValue distinguishes it.
  await page.click('#review');
  await page.keyboard.press('Tab');                       // Cancel -> Approve
  assert.equal(await active(page), 'Approve and publish');
  await page.keyboard.press('Enter');
  await resultIs(page, 'Approved. Publishing to production.');
  assert.equal(await active(page), 'review');

  // 6. Accessibility tree: dialog has a name and description.
  await page.click('#review');
  const snap = await page.locator('#approve').ariaSnapshot();
  console.log(snap);
  assert.match(snap, /dialog "Approve this change\?"/);
  console.log('dialog checks passed');
} finally { await browser.close(); srv.close(); }
