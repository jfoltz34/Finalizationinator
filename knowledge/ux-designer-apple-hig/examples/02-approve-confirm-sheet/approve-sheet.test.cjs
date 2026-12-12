// Run: node approve-sheet.test.cjs   (needs Playwright's chromium; no server, loads file://)
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');

const url = path.join(__dirname, 'prototype.html');
(async () => {
const browser = await chromium.launch();
const results = [];
const check = async (name, fn) => { await fn(); results.push(name); console.log('ok -', name); };

async function fresh(query = '') {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const page = await ctx.newPage();
  await page.goto('file://' + url + query);
  return page;
}
const active = (page) => page.evaluate(() => document.activeElement?.id || document.activeElement?.tagName);
// A modal may hand focus to the browser UI (activeElement becomes BODY) but must never reach page content behind it.
const inDialog = (page) => page.evaluate(() => { const a = document.activeElement; return a === document.body || !!a?.closest('dialog'); });

await check('keyboard opens the sheet; it is modal, named, and Cancel has initial focus', async () => {
  const page = await fresh();
  await page.focus('#open');
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => document.getElementById('confirm').matches(':modal')), true);
  assert.equal(await active(page), 'cancel');
  const dlg = page.getByRole('dialog', { name: 'Deploy 3 files to production?' });
  assert.equal(await dlg.count(), 1);
  assert.match(await dlg.getAttribute('aria-describedby'), /c-msg/);
});

await check('Return on the initially focused button does not approve', async () => {
  const page = await fresh();
  await page.focus('#open'); await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => window.__approvals), 0);
  assert.equal(await page.evaluate(() => document.getElementById('confirm').open), false);
});

await check('Tab and Shift+Tab never reach page content behind the sheet (inert background)', async () => {
  const page = await fresh();
  await page.focus('#open'); await page.keyboard.press('Enter');
  for (let i = 0; i < 6; i++) { await page.keyboard.press('Tab'); assert.equal(await inDialog(page), true, `tab ${i}`); }
  for (let i = 0; i < 6; i++) { await page.keyboard.press('Shift+Tab'); assert.equal(await inDialog(page), true, `shift-tab ${i}`); }
});

await check('Escape cancels, commits nothing and returns focus to the opener', async () => {
  const page = await fresh();
  await page.focus('#open'); await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => document.getElementById('confirm').open), false);
  assert.equal(await page.evaluate(() => window.__approvals), 0);
  assert.equal(await active(page), 'open');
  assert.equal((await page.textContent('#status')).trim(), '');
});

await check('tapping the backdrop does not dismiss (no light dismiss)', async () => {
  const page = await fresh();
  await page.tap('#open');
  await page.touchscreen.tap(195, 40); // above the sheet, on the backdrop
  assert.equal(await page.evaluate(() => document.getElementById('confirm').open), true);
});

await check('Cancel closes without approving and restores focus', async () => {
  const page = await fresh();
  await page.click('#open'); await page.click('#cancel');
  assert.equal(await page.evaluate(() => window.__approvals), 0);
  assert.equal(await active(page), 'open');
});

await check('Approve and deploy commits once and announces status in a live region', async () => {
  const page = await fresh();
  await page.click('#open'); await page.click('#approve');
  await page.waitForFunction(() => window.__approvals === 1); // the dialog 'close' event is queued, not synchronous
  await page.waitForTimeout(500);
  assert.equal(await page.evaluate(() => window.__approvals), 1); // exactly once
  assert.equal(await page.getAttribute('#status', 'role'), 'status');
  await page.waitForFunction(() => document.getElementById('status').textContent.startsWith('Committed to main'));
});

await check('red-flag variant: Approve is disabled until the checkbox is ticked; Escape still cancels', async () => {
  const page = await fresh('?redflag');
  await page.click('#open');
  assert.equal(await page.isDisabled('#approve'), true);
  await page.check('#ack');
  assert.equal(await page.isDisabled('#approve'), false);
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => window.__approvals), 0);
  await page.click('#open'); // reopening resets the acknowledgement
  assert.equal(await page.isChecked('#ack'), false);
  assert.equal(await page.isDisabled('#approve'), true);
});

await check('every control is at least 44x44 CSS px', async () => {
  const page = await fresh('?redflag');
  await page.click('#open');
  const small = await page.evaluate(() => [...document.querySelectorAll('dialog button, dialog label, #open, #reject')]
    .map(e => [e.id || e.tagName, e.getBoundingClientRect()]).filter(([, r]) => r.height < 44 || r.width < 44).map(([n]) => n));
  assert.deepEqual(small, []);
});

await check('reduced motion removes the slide animation', async () => {
  const ctx = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await ctx.newPage(); await page.goto('file://' + url);
  await page.click('#open');
  assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById('confirm')).animationName), 'none');
});

await browser.close();
console.log(`\n${results.length} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
