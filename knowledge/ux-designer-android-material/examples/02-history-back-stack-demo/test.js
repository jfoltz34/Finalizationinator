const { chromium } = require('playwright');
const http = require('node:http'), fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const dir = __dirname;
const srv = http.createServer((q, r) => {
  const f = path.join(dir, q.url === '/' ? 'index.html' : q.url.slice(1));
  if (!f.startsWith(dir) || !fs.existsSync(f)) { r.writeHead(404).end(); return; }
  r.writeHead(200, { 'content-type': f.endsWith('.js') ? 'text/javascript' : 'text/html' }).end(fs.readFileSync(f));
});
(async () => {
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  const url = `http://127.0.0.1:${srv.address().port}/`;
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 412, height: 800 } });
  const view = () => page.evaluate(() => document.body.dataset.view);
  await page.goto(url);
  assert.equal(await view(), 'home');
  await page.click('#open-pack');                 // user gesture (popstate needs interaction)
  assert.equal(await view(), 'pack');
  await page.click('#open-sheet');
  assert.equal(await view(), 'sheet');
  assert.ok(await page.isVisible('#sheet'));
  // 1st system back: closes the sheet, stays on the pack screen
  await page.goBack();
  assert.equal(await view(), 'pack');
  assert.ok(await page.isHidden('#sheet'));
  assert.equal(await page.evaluate(() => document.activeElement.id), 'open-sheet', 'focus restored');
  // 2nd back: leaves the pack screen
  await page.goBack();
  assert.equal(await view(), 'home');
  // Scrim tap == back
  await page.click('#open-pack'); await page.click('#open-sheet');
  await page.mouse.click(200, 50);
  assert.equal(await view(), 'pack');
  // Up button == back
  await page.click('#up');
  assert.equal(await view(), 'home');
  // 3rd back at root leaves the app (previous entry is about:blank)
  await page.goBack();
  assert.equal(page.url(), 'about:blank');
  console.log('OK: back closes sheet first, then screen, then leaves app');
  await browser.close(); srv.close();
})().catch((e) => { console.error(e); process.exit(1); });
