// Install help. showInstallHelp() = iOS "Share -> Add to Home Screen" card (dismissible, remembered).
// initInstallPrompt() = Android/Chromium "Install app" button via beforeinstallprompt.
import './pwa.css';
import { buildBar, mountBar, shouldShowIosHelp, createInstallController, iosHelpAllowedPath, isDismissed, rememberDismissal } from './core.js';

const INSTALL_DISMISS_KEY = 'pwa:installDismissedAt';

/** @returns {HTMLElement|null} the card, or null when not applicable (not iOS, installed, dismissed, or not / or /auth/). */
export function showInstallHelp() {
  if (!iosHelpAllowedPath(window.location.pathname)) return null;
  if (!shouldShowIosHelp({ win: window, storage: window.localStorage })) return null;
  if (document.getElementById('pwa-ios-help')) return null;
  const bar = buildBar(document, {
    id: 'pwa-ios-help',
    message: 'To install this app, tap Share, then Add to Home Screen.',
    actions: [{
      label: 'Got it',
      onClick: (b) => { try { localStorage.setItem('iosHelpDismissed', '1'); } catch { /* ignore */ } b.remove(); },
    }],
  });
  mountBar(document, bar);
  return bar;
}

/** Call once per page. Shows an Install button when the browser offers installation. */
export function initInstallPrompt() {
  let bar = null;
  const ctl = createInstallController({
    win: window,
    ui: {
      show() {
        if (bar || document.getElementById('pwa-install')) return;
        if (isDismissed(window.localStorage, INSTALL_DISMISS_KEY)) return;
        bar = buildBar(document, {
          id: 'pwa-install',
          message: 'Install this app for quick access.',
          actions: [
            { label: 'Install', onClick: () => ctl.install() },
            { label: 'Not now', text: true, onClick: (b) => { rememberDismissal(window.localStorage, INSTALL_DISMISS_KEY); b.remove(); bar = null; } },
          ],
        });
        mountBar(document, bar);
      },
      hide() { bar?.remove(); bar = null; },
    },
  });
  return ctl;
}
