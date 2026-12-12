// Shared page start-up: tokens, base styles, platform, header/footer, service worker, install help.
import '../styles/tokens/ios.css';
import '../styles/tokens/android.css';
import '../styles/base.css';
import { applyPlatform } from './platform.js';
import { mountShell } from './shell.js';
import { scrubAuthParams } from './scrub.js';
import { registerSW } from '../pwa/register.js';
import { showInstallHelp, initInstallPrompt } from '../pwa/install-help.js';

/**
 * @param {{current: string, keep?: string[]|true}} o
 *   keep: query/hash names this page must still read (only /auth/ consumes links; / forwards then stops).
 */
export function boot({ current, keep = [] }) {
  if (keep !== true) scrubAuthParams(keep); // true: the page scrubs for itself (home forwards a stray code first)
  applyPlatform();
  const main = mountShell({ current });
  registerSW();
  showInstallHelp();
  initInstallPrompt();
  return main;
}
