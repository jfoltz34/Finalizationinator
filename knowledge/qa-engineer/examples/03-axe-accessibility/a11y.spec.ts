import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { bad, good } from './pages.mjs';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const scan = async (page) => new AxeBuilder({ page }).withTags(TAGS).analyze();

test('FAILING page: axe reports the known defects (documents what the rule catches)', async ({ page }) => {
  await page.setContent(bad);
  const { violations } = await scan(page);
  const ids = violations.map(v => v.id).sort();
  console.log('violations:', ids.join(', '));
  expect(ids).toEqual(expect.arrayContaining(['color-contrast', 'html-has-lang', 'image-alt', 'label']));
});

test('FIXED page: zero violations, and zero serious/critical in particular', async ({ page }, testInfo) => {
  await page.setContent(good);
  const results = await scan(page);
  await testInfo.attach('axe-results', { body: JSON.stringify(results, null, 2), contentType: 'application/json' });
  expect(results.violations).toEqual([]);
});

test('scope a scan to one region after a state change', async ({ page }) => {
  await page.setContent(good + '');
  const results = await new AxeBuilder({ page }).include('main').analyze();
  expect(results.violations.filter(v => ['serious', 'critical'].includes(v.impact ?? ''))).toEqual([]);
});
