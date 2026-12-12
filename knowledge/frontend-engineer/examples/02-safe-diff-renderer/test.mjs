import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { parseUnifiedDiff } from './diff-render.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const EVIL = `--- a/data/rules/jp.json
+++ b/data/rules/jp.json <img src=x onerror="window.__pwned='header'">
@@ -1,3 +1,3 @@
 {
-  "note": "ok"
+  "note": "<img src=x onerror=\\"window.__pwned='body'\\"><script>window.__pwned='script'</script>"
 }
`;

test('parse: classifies lines and ignores +++/--- headers before the first hunk', () => {
  const k = parseUnifiedDiff(EVIL).map(l => l.kind);
  assert.deepEqual(k, ['meta', 'meta', 'hunk', 'ctx', 'del', 'add', 'ctx']);
});
test('parse: a removed line that starts with "--" is still a deletion inside a hunk', () => {
  const l = parseUnifiedDiff('@@ -1 +1 @@\n--- old\n+++ new\n');
  assert.deepEqual(l.map(x => x.kind), ['hunk', 'del', 'add']);
});

test('browser: injected markup renders as text, never as elements', async () => {
  const src = await readFile(new URL('./diff-render.mjs', import.meta.url), 'utf8');
  assert.ok(!/innerHTML|insertAdjacentHTML|DOMParser|outerHTML/.test(src.replace(/\/\/.*$/gm, '')), 'no HTML sinks in renderer');
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const dialogs = []; page.on('dialog', d => { dialogs.push(d.message()); d.dismiss(); });
    await page.route('**/*', r => r.request().url().startsWith('http://x.test/')
      ? r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>t</title><div id=out></div>' }) : r.continue());
    await page.goto('http://x.test/');
    await page.addScriptTag({ content: (await readFile(new URL('./diff-render.mjs', import.meta.url), 'utf8')).replace(/^export /gm, '') + '\nwindow.renderDiff = renderDiff;' });
    const changed = await page.evaluate((d) => renderDiff(document.getElementById('out'), d), EVIL);
    await page.waitForTimeout(300);            // give any onerror a chance to fire
    assert.equal(changed, 2);
    assert.equal(await page.locator('#out img, #out script').count(), 0, 'no injected elements');
    assert.equal(await page.evaluate(() => window.__pwned), undefined, 'no handler ran');
    assert.deepEqual(dialogs, []);
    const shown = await page.locator('.diff-add .diff-text').textContent();
    assert.ok(shown.includes('<img src=x onerror='), 'payload visible as literal text');
    // markers + accessible labels
    assert.equal(await page.locator('.diff-add .diff-marker').textContent(), '+');
    assert.equal(await page.locator('.diff-del .diff-marker').textContent(), '\u2212');
    assert.equal(await page.locator('.diff-add .sr-only').textContent(), 'Added: ');
    assert.equal(await page.locator('.diff-del .sr-only').textContent(), 'Removed: ');
    assert.equal(await page.locator('.diff-marker').first().getAttribute('aria-hidden'), 'true');
    console.log('rendered text of changed lines:', JSON.stringify(await page.locator('.diff-add, .diff-del').allInnerTexts()));
  } finally { await browser.close(); }
});
