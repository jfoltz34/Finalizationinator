import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');   // global install; use a normal import if playwright is a devDependency
import assert from 'node:assert/strict';
import { createServer } from './server.mjs';

const srv = createServer({ chunkDelay: 60 });
await new Promise(r => srv.listen(0, r));
const base = `http://localhost:${srv.address().port}`;
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.addInitScript(() => {   // record every live-region mutation
    window.__log = [];
    addEventListener('DOMContentLoaded', () => {
      new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => window.__log.push(n.textContent))))
        .observe(document.getElementById('log'), { childList: true });
    });
  });
  await page.goto(base);
  assert.equal(await page.getAttribute('#log', 'role'), 'log');
  await page.click('#start');
  await page.waitForFunction(() => document.getElementById('pending').textContent.length > 0);
  const midPending = await page.textContent('#pending');
  await page.waitForSelector('#state:has-text("Reply complete")');
  const sentences = await page.evaluate(() => window.__log);
  console.log('announced:', JSON.stringify(sentences));
  assert.deepEqual(sentences, ['Gelatin source must be declared.', 'Halal certificate is on file.', 'Review the 日本語 label next.', 'Done.']);
  assert.ok(midPending.length > 0 && !sentences.includes(midPending), 'partial text shown visually, not announced');
  assert.equal(await page.getAttribute('#pending', 'aria-hidden'), 'true');

  // Stop button aborts the fetch mid-stream.
  await page.click('#start');
  await page.waitForFunction(() => document.getElementById('log').children.length >= 1);
  await page.click('#stop');
  await page.waitForSelector('#state:has-text("Stopped")');
  const n = await page.evaluate(() => document.getElementById('log').children.length);
  console.log('sentences before stop:', n);
  assert.ok(n < 4);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'start');   // focus restored to a live control
  console.log('browser checks passed');
} finally { await browser.close(); srv.close(); }
