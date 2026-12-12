// DOM-light logic for the PWA layer, written so it can be unit-tested with fake objects.
// No innerHTML anywhere: all text goes through textContent.

/** @returns {'ios'|'android'|'other'} */
export function detectPlatform(nav) {
  const ua = nav.userAgent ?? '';
  if (/iPhone|iPad|iPod/.test(ua)) return 'ios';
  // iPadOS 13+ Safari reports a Mac UA; touch points tell them apart [verify heuristic on real iPad].
  if (nav.platform === 'MacIntel' && (nav.maxTouchPoints ?? 0) > 1) return 'ios';
  if (/Android/.test(ua)) return 'android';
  return 'other';
}

/** Installed = display-mode standalone, or legacy iOS navigator.standalone. */
export function isInstalled(win) {
  return Boolean(win.matchMedia?.('(display-mode: standalone)').matches || win.navigator.standalone === true);
}

export function shouldShowIosHelp({ win, storage }) {
  let dismissed = false;
  try { dismissed = storage.getItem('iosHelpDismissed') === '1'; } catch { /* storage blocked */ }
  return detectPlatform(win.navigator) === 'ios' && !isInstalled(win) && !dismissed;
}

function el(doc, tag, className, text) {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

/** Build a dismissible bar: message + action button(s). Returns the root element. */
export function buildBar(doc, { id, message, actions }) {
  const root = el(doc, 'div', 'pwa-bar');
  root.id = id;
  root.setAttribute('role', 'status');
  root.append(el(doc, 'span', 'pwa-bar__text', message));
  for (const a of actions) {
    const b = el(doc, 'button', 'pwa-bar__btn', a.label);
    b.type = 'button';
    b.addEventListener('click', () => a.onClick(root));
    root.append(b);
  }
  return root;
}

/**
 * Watch a registration for an updated worker waiting behind a live one.
 * `onWaiting(worker)` runs only for updates (a controller already exists), never for the first install.
 */
export function watchForUpdate({ registration, container, onWaiting }) {
  const check = (w) => { if (w && w.state === 'installed' && container.controller) onWaiting(w); };
  if (registration.waiting) check(registration.waiting);
  registration.addEventListener('updatefound', () => {
    const w = registration.installing;
    if (!w) return;
    w.addEventListener('statechange', () => check(w));
  });
}

/** Reload once when the new worker takes control (guards against reload loops). */
export function reloadOnControllerChange({ container, reload }) {
  let done = false;
  container.addEventListener('controllerchange', () => {
    if (done) return;
    done = true;
    reload();
  });
}

/** Chromium install button controller: capture beforeinstallprompt, prompt() once, listen for appinstalled. */
export function createInstallController({ win, ui, onOutcome = () => {} }) {
  let deferred = null;
  win.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; ui.show(); });
  win.addEventListener('appinstalled', () => { deferred = null; ui.hide(); });
  return {
    async install() {
      if (!deferred) return null;
      const evt = deferred; deferred = null; ui.hide(); // single use
      const { outcome } = await evt.prompt();
      onOutcome(outcome);
      return outcome;
    },
    get ready() { return deferred !== null; },
  };
}
