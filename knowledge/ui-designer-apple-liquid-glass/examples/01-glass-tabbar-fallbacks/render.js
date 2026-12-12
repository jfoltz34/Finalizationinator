// Renders index.html under light/dark x fallback states with real browser media emulation.
// Usage: node render.js   (needs `playwright` resolvable; Chromium preinstalled)
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const root = __dirname;
const out = path.join(root, 'shots');
fs.mkdirSync(out, { recursive: true });

const states = [
  { name: 'glass',               media: {} },
  { name: 'reduced-transparency', cdp: [{ name: 'prefers-reduced-transparency', value: 'reduce' }] },
  { name: 'increased-contrast',  media: { contrast: 'more' } },
  { name: 'forced-colors',       media: { forcedColors: 'active' } },
  { name: 'no-backdrop-filter',  stripBackdrop: true },
  { name: 'glass-sheet',         sheet: true },
];

(async () => {
  const browser = await chromium.launch();
  const report = [];
  for (const scheme of ['light', 'dark']) {
    for (const s of states) {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 760 }, deviceScaleFactor: 1 });
      const page = await ctx.newPage();
      if (s.stripBackdrop) {
        // Make the browser genuinely not support the property: rename it everywhere in the CSS,
        // including inside @supports, so the @supports fallback branch is what gets exercised.
        await page.route('**/glass.css', async (route) => {
          const body = fs.readFileSync(path.join(root, 'glass.css'), 'utf8').replace(/(-webkit-)?backdrop-filter/g, 'x-backdrop-filter');
          await route.fulfill({ status: 200, contentType: 'text/css', body });
        });
      }
      await page.emulateMedia({ colorScheme: scheme, ...(s.media || {}) });
      if (s.cdp) await (await ctx.newCDPSession(page)).send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }, ...s.cdp] });
      await page.goto('file://' + path.join(root, 'index.html'));
      if (s.sheet) await page.evaluate(() => document.body.setAttribute('data-state', 'sheet'));
      // Probe what the browser actually applied, so the screenshot name can be trusted.
      const probe = await page.evaluate(() => {
        const bar = document.querySelector(document.body.dataset.state === 'sheet' ? '.sheet' : '.tabbar');
        const cs = getComputedStyle(bar);
        return { backdrop: cs.backdropFilter || cs.webkitBackdropFilter, bg: cs.backgroundColor, rt: matchMedia('(prefers-reduced-transparency: reduce)').matches,
                 pc: matchMedia('(prefers-contrast: more)').matches, fc: matchMedia('(forced-colors: active)').matches };
      });
      await page.screenshot({ path: path.join(out, `${scheme}-${s.name}.png`) });
      report.push({ scheme, state: s.name, ...probe });
      await ctx.close();
    }
  }
  await browser.close();
  console.table(report);
  fs.writeFileSync(path.join(out, 'probe.json'), JSON.stringify(report, null, 1));
})();
