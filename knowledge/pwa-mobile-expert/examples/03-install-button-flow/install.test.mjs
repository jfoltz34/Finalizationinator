import test from 'node:test';
import assert from 'node:assert/strict';
import { detectPlatform, isInstalled, shouldShowIosHelp, createInstallController } from './public/install.js';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const PIXEL = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15';
const win = (nav, standaloneMedia = false) => ({ navigator: nav, matchMedia: (q) => ({ matches: standaloneMedia && q.includes('standalone') }) });
const store = (init = {}) => ({ getItem: (k) => init[k] ?? null, setItem: (k, v) => { init[k] = v; } });

test('platform detection', () => {
  assert.equal(detectPlatform({ userAgent: IPHONE }), 'ios');
  assert.equal(detectPlatform({ userAgent: MAC, platform: 'MacIntel', maxTouchPoints: 5 }), 'ios'); // iPadOS desktop-class UA
  assert.equal(detectPlatform({ userAgent: MAC, platform: 'MacIntel', maxTouchPoints: 0 }), 'other'); // a real Mac
  assert.equal(detectPlatform({ userAgent: PIXEL }), 'android');
});

test('iOS help card only when iOS, not installed, not dismissed', () => {
  assert.equal(shouldShowIosHelp({ win: win({ userAgent: IPHONE }), storage: store() }), true);
  assert.equal(shouldShowIosHelp({ win: win({ userAgent: IPHONE, standalone: true }), storage: store() }), false); // launched from Home Screen
  assert.equal(shouldShowIosHelp({ win: win({ userAgent: IPHONE }, true), storage: store() }), false);            // display-mode: standalone
  assert.equal(shouldShowIosHelp({ win: win({ userAgent: IPHONE }), storage: store({ iosHelpDismissed: '1' }) }), false);
  assert.equal(shouldShowIosHelp({ win: win({ userAgent: PIXEL }), storage: store() }), false);                   // Android uses the event
  assert.equal(isInstalled(win({ userAgent: PIXEL }, true)), true);
});

function fakeWindow() {
  const l = {};
  return { addEventListener: (t, f) => { (l[t] ??= []).push(f); }, fire: (t, e) => (l[t] ?? []).forEach((f) => f(e)) };
}
function fakeBip(outcome = 'accepted') {
  return { prevented: false, prompts: 0, preventDefault() { this.prevented = true; }, async prompt() { this.prompts++; return { outcome }; } };
}

test('beforeinstallprompt is captured, button shown, prompt() used once', async () => {
  const w = fakeWindow(); const log = []; const outcomes = [];
  const c = createInstallController({ win: w, ui: { show: () => log.push('show'), hide: () => log.push('hide') }, onOutcome: (o) => outcomes.push(o) });
  assert.equal(c.ready, false);
  assert.equal(await c.install(), null);              // click before event: no-op
  const e = fakeBip('dismissed'); w.fire('beforeinstallprompt', e);
  assert.equal(e.prevented, true); assert.equal(c.ready, true); assert.deepEqual(log, ['show']);
  assert.equal(await c.install(), 'dismissed');
  assert.equal(e.prompts, 1); assert.equal(c.ready, false); assert.deepEqual(outcomes, ['dismissed']);
  assert.equal(await c.install(), null);              // cannot reuse the same event
  assert.equal(e.prompts, 1);
});

test('appinstalled hides the button and drops the event', () => {
  const w = fakeWindow(); const log = [];
  const c = createInstallController({ win: w, ui: { show: () => log.push('show'), hide: () => log.push('hide') } });
  w.fire('beforeinstallprompt', fakeBip());
  w.fire('appinstalled', {});
  assert.equal(c.ready, false); assert.deepEqual(log, ['show', 'hide']);
});
