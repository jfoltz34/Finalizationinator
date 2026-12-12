// Shared page start-up: tokens, base styles, platform, header/footer, service worker, install help.
import '../styles/tokens/ios.css';
import '../styles/tokens/android.css';
import '../styles/base.css';
import { applyPlatform } from './platform.js';
import { mountShell } from './shell.js';
import { registerSW } from '../pwa/register.js';
import { showInstallHelp, initInstallPrompt } from '../pwa/install-help.js';

export function boot({ current }) {
  applyPlatform();
  const main = mountShell({ current });
  registerSW();
  showInstallHelp();
  initInstallPrompt();
  return main;
}
