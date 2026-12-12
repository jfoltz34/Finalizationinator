// Service worker registration + "Update available" prompt.
//   import { registerSW } from '/src/pwa/register.js'; registerSW();
// Safe to call on every page; no-ops where service workers are unsupported or in dev.
import './pwa.css';
import { buildBar, mountBar, watchForUpdate, reloadOnControllerChange } from './core.js';

// CSP has require-trusted-types-for 'script': the worker URL must be a TrustedScriptURL.
// The policy allows exactly '/sw.js' and nothing else.
function swUrl() {
  const tt = window.trustedTypes;
  if (!tt?.createPolicy) return '/sw.js';
  const policy = tt.createPolicy('sw', {
    createScriptURL(u) {
      if (u !== '/sw.js') throw new TypeError('blocked script URL');
      return u;
    },
  });
  return policy.createScriptURL('/sw.js');
}

/**
 * @param {{ force?: boolean, onUpdate?: (apply: () => void) => void }} [opts]
 *  force: register in dev too. onUpdate: supply your own UI; call apply() when the user agrees.
 * @returns {Promise<ServiceWorkerRegistration|null>}
 */
export async function registerSW(opts = {}) {
  if (!('serviceWorker' in navigator)) return null;
  if (import.meta.env?.DEV && !opts.force) return null;
  // Capture the startup controller before registering, so the first-ever claim never reloads.
  reloadOnControllerChange({ container: navigator.serviceWorker, reload: () => location.reload() });
  let registration;
  try {
    registration = await navigator.serviceWorker.register(swUrl(), { scope: '/' });
  } catch {
    return null; // private mode etc.: the app works online without the worker
  }
  watchForUpdate({
    registration,
    container: navigator.serviceWorker,
    onWaiting: (worker) => {
      const apply = () => worker.postMessage('skipWaiting');
      if (opts.onUpdate) return opts.onUpdate(apply);
      if (document.getElementById('pwa-update')) return;
      mountBar(document, buildBar(document, {
        id: 'pwa-update',
        message: 'A new version is available.',
        actions: [
          { label: 'Reload', onClick: apply },
          { label: 'Later', text: true, onClick: (bar) => bar.remove() },
        ],
      }));
    },
  });
  // Pick up new releases when the app returns to the foreground.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') registration.update().catch(() => {});
  });
  return registration;
}
