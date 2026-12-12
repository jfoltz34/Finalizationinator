const { chromium } = require('playwright');
const http = require('node:http'), fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const srv = http.createServer((q, r) => { const f = path.join(__dirname, q.url === '/' ? 'index.html' : q.url.slice(1));
  r.writeHead(200, { 'content-type': f.endsWith('.js') ? 'text/javascript' : 'text/html' }).end(fs.readFileSync(f)); });
// Fires a synthetic event shaped like BeforeInstallPromptEvent (real one cannot be forced in headless).
const fire = (page, outcome) => page.evaluate((outcome) => {
  const e = new Event('beforeinstallprompt', { cancelable: true });
  window.__calls = 0;
  e.prompt = async () => { window.__calls++; await new Promise(r => setTimeout(r, 50)); return { outcome, platform: outcome === 'accepted' ? 'web' : '' }; };
  window.dispatchEvent(e); return e.defaultPrevented;
}, outcome);
(async () => {
  await new Promise(ok => srv.listen(0, '127.0.0.1', ok));
  const b = await chromium.launch(); const p = await b.newPage();
  await p.goto(`http://127.0.0.1:${srv.address().port}/`);
  assert.ok(await p.isHidden('#install'), 'hidden by default');
  assert.equal(await fire(p, 'dismissed'), true, 'preventDefault called');
  assert.ok(await p.isVisible('#install'));
  await p.click('#install');
  assert.equal(await p.getAttribute('#install', 'data-state'), 'prompting');
  await p.waitForFunction(() => install.dataset.state === 'declined');
  assert.match(await p.textContent('#msg'), /Not installed/);
  assert.ok(await p.isHidden('#install'), 'no dead button after dismissal'); assert.equal(await p.evaluate(() => window.__calls), 1);
  await fire(p, 'accepted'); await p.click('#install');
  await p.waitForFunction(() => install.dataset.state === 'installed');
  await p.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
  assert.ok(await p.isHidden('#install'));
  assert.match(await p.textContent('#msg'), /Installed/);
  console.log('OK: install flow states hidden>available>prompting>declined>available>installed');
  await b.close(); srv.close();
})().catch(e => { console.error(e); process.exit(1); });
