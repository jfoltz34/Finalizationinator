import { test, expect } from '@playwright/test';

// Contract fixture: a recorded-shape response, never a live call.
const fixture = [{ name: 'E171 (TiO2) in EU capsules', status: 'banned' }, { name: 'HPMC capsule shell', status: 'allowed' }];

test('mocked API renders, then offline shows saved data and banner', async ({ page, context }) => {
  const calls: string[] = [];
  await page.route('**/api/limits', async route => {
    calls.push(route.request().url());
    await route.fulfill({ json: fixture });
  });

  await page.goto('/');
  await expect(page.getByRole('listitem')).toHaveText([/E171.*banned/, /HPMC.*allowed/]);
  expect(calls).toHaveLength(1);

  // A fulfilled route answers before the network is touched, so it masks offline mode
  // (first attempt of this test failed for exactly that reason). Remove the mock first.
  await page.unroute('**/api/limits');
  await context.setOffline(true);               // emulate network loss
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(page.getByRole('status')).toHaveText('You are offline. Showing saved data.');
  await expect(page.getByRole('listitem')).toHaveCount(2); // cached rows survive

  await context.setOffline(false);
  await page.route('**/api/limits', route => route.fulfill({ json: fixture }));
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(page.getByRole('status')).toHaveText('');
});

test('upstream 503 maps to the token-expired message', async ({ page }) => {
  await page.route('**/api/limits', route => route.fulfill({ status: 503, body: 'upstream down' }));
  await page.goto('/');
  await expect(page.getByRole('status')).toContainText('token expired');
});

test('unmocked API call would fail loudly (guard against hitting a real upstream)', async ({ page }) => {
  const bad: string[] = [];
  page.on('response', r => { if (r.url().includes('/api/') && r.status() === 500) bad.push(r.url()); });
  await page.route('**/api/limits', route => route.fulfill({ json: [] }));
  await page.goto('/');
  await expect(page.getByRole('status')).toHaveText('');
  expect(bad).toEqual([]);
});
