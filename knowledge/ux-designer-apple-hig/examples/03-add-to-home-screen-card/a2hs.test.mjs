// Run: node --test a2hs.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { isIOS, isStandalone, shouldShowCard, dismiss, markInstalled, SNOOZE_DAYS } from './a2hs.mjs';

const iphone = { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', platform: 'iPhone', maxTouchPoints: 5 };
const ipadDesktopUA = { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', platform: 'MacIntel', maxTouchPoints: 5 };
const mac = { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', platform: 'MacIntel', maxTouchPoints: 0 };
const android = { userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8)', platform: 'Linux armv8l', maxTouchPoints: 5 };
const engaged = { packsOpened: 1 };
const T = 1_700_000_000_000;

test('iOS detection', () => {
  assert.equal(isIOS(iphone), true);
  assert.equal(isIOS(ipadDesktopUA), true);
  assert.equal(isIOS(mac), false);
  assert.equal(isIOS(android), false);
});

test('standalone detection uses either signal', () => {
  assert.equal(isStandalone({ navigatorStandalone: true }), true);
  assert.equal(isStandalone({ displayModeStandalone: true }), true);
  assert.equal(isStandalone({ navigatorStandalone: false, displayModeStandalone: false }), false);
});

test('shows on iOS in the browser after first engagement', () => {
  assert.equal(shouldShowCard(iphone, engaged, {}, T), true);
  assert.equal(shouldShowCard(iphone, { visits: 2 }, {}, T), true);
});

test('does not show on first launch (HIG: onboarding is not part of launch)', () => {
  assert.equal(shouldShowCard(iphone, { visits: 1 }, {}, T), false);
});

test('never on Android, desktop or when installed', () => {
  assert.equal(shouldShowCard(android, engaged, {}, T), false);
  assert.equal(shouldShowCard(mac, engaged, {}, T), false);
  assert.equal(shouldShowCard({ ...iphone, navigatorStandalone: true }, engaged, {}, T), false);
});

test('never over a sheet or in the Console/Approve area', () => {
  assert.equal(shouldShowCard(iphone, engaged, { modalOpen: true }, T), false);
  assert.equal(shouldShowCard(iphone, engaged, { route: 'approve' }, T), false);
  assert.equal(shouldShowCard(iphone, engaged, { route: 'console' }, T), false);
});

test('Not now snoozes 14 days, then returns', () => {
  const s = dismiss(engaged, 'later', T);
  assert.equal(shouldShowCard(iphone, s, {}, T + 13 * 86_400_000), false);
  assert.equal(shouldShowCard(iphone, s, {}, T + (SNOOZE_DAYS + 1) * 86_400_000), true);
});

test('third Not now is final; Do not show again is immediate', () => {
  let s = engaged;
  for (let i = 0; i < 3; i++) s = dismiss(s, 'later', T);
  assert.equal(s.dismissedForever, true);
  assert.equal(shouldShowCard(iphone, s, {}, T + 999 * 86_400_000), false);
  assert.equal(dismiss(engaged, 'never', T).dismissedForever, true);
});

test('seeing standalone mode marks installed for good', () => {
  const s = markInstalled(engaged);
  assert.equal(shouldShowCard(iphone, s, {}, T), false);
});
