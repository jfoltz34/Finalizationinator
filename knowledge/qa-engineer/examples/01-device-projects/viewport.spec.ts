import { test, expect } from '@playwright/test';

test('page loads and reports the emulated device', async ({ page, isMobile }, testInfo) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Export QA' })).toBeVisible();
  const size = await page.locator('#vw').textContent();
  console.log(`[${testInfo.project.name}] viewport ${size} isMobile=${isMobile}`);
  if (isMobile) expect(page.viewportSize()!.width).toBeLessThan(500);
});
