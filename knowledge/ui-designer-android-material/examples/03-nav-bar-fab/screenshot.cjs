// Renders index.html at a Pixel-like viewport in light and dark, writes small PNGs.
const { chromium } = require('playwright');
const path = require('node:path');
(async () => {
  const browser = await chromium.launch();
  for (const scheme of ['light', 'dark']) {
    const ctx = await browser.newContext({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 1, colorScheme: scheme, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    await page.goto('file://' + path.join(__dirname, 'index.html'));
    await page.screenshot({ path: path.join(__dirname, `screenshot-${scheme}.png`) });
    await ctx.close();
  }
  await browser.close();
  console.log('ok');
})();
