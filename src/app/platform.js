// Detect the platform once and set <html data-platform="ios|android|other"> (L-1).
// "other" (desktop, unknown) uses the neutral token defaults. `?platform=ios|android|other` forces a
// variant for design review and tests; it changes styling only.
const VALID = new Set(['ios', 'android', 'other']);

export function detectPlatform(nav = globalThis.navigator, search = globalThis.location?.search ?? '') {
  const forced = new URLSearchParams(search).get('platform');
  if (forced && VALID.has(forced)) return forced;
  const ua = nav?.userAgent ?? '';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'ios';
  // iPadOS 13+ reports as a Mac but has touch.
  if (/Macintosh/i.test(ua) && (nav?.maxTouchPoints ?? 0) > 1) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  return 'other';
}

export function applyPlatform() {
  const platform = detectPlatform();
  document.documentElement.dataset.platform = platform;
  return platform;
}
