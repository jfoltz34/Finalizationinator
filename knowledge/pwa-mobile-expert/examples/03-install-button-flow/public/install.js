// Install UX logic with no DOM dependency so it can be unit-tested with fake objects.
// Rules (skill pwa-manifest-install): Chromium -> capture beforeinstallprompt, own button, prompt() once, appinstalled.
// iOS/iPadOS -> no event; show a dismissible help card when not already standalone.

/** @returns {'ios'|'android'|'other'} */
export function detectPlatform(nav) {
  const ua = nav.userAgent ?? '';
  if (/iPhone|iPad|iPod/.test(ua)) return 'ios';
  // iPadOS 13+ Safari reports a desktop Mac UA; touch points distinguish it. [verify] heuristic, not from the MDN/web.dev pages read.
  if (nav.platform === 'MacIntel' && (nav.maxTouchPoints ?? 0) > 1) return 'ios';
  if (/Android/.test(ua)) return 'android';
  return 'other';
}

/** Installed = display-mode standalone (all platforms) or legacy iOS navigator.standalone [verify: not in MDN pages read]. */
export function isInstalled(win) {
  return Boolean(win.matchMedia?.('(display-mode: standalone)').matches || win.navigator.standalone === true);
}

export function shouldShowIosHelp({ win, storage }) {
  return detectPlatform(win.navigator) === 'ios' && !isInstalled(win) && storage.getItem('iosHelpDismissed') !== '1';
}

/**
 * Controller for the Chromium path. `ui` has show()/hide() for the button; events come from `win`.
 * A BeforeInstallPromptEvent can be used once: reset after prompt() (MDN "Trigger installation").
 */
export function createInstallController({ win, ui, onOutcome = () => {} }) {
  let deferred = null;
  win.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();            // suppress the browser's own mini-infobar/dialog
    deferred = e;
    ui.show();
  });
  win.addEventListener('appinstalled', () => { deferred = null; ui.hide(); });
  return {
    async install() {
      if (!deferred) return null;
      const evt = deferred; deferred = null; ui.hide();   // single-use: clear first
      const { outcome } = await evt.prompt();             // MDN: prompt() resolves { outcome: 'accepted'|'dismissed' }
      onOutcome(outcome);
      return outcome;
    },
    get ready() { return deferred !== null; },
  };
}
