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
    const b = el(doc, 'button', a.text ? 'pwa-bar__btn pwa-bar__btn--text' : 'pwa-bar__btn', a.label);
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
  if (!registration || typeof registration.addEventListener !== 'function') return; // registration failed
  const check = (w) => { if (w && w.state === 'installed' && container.controller) onWaiting(w); };
  if (registration.waiting) check(registration.waiting);
  registration.addEventListener('updatefound', () => {
    const w = registration.installing;
    if (!w) return;
    w.addEventListener('statechange', () => check(w));
  });
}

/**
 * Reload once when a NEW worker takes control, but only if a controller already existed at startup
 * (a real update the user accepted). The first-ever claim must not reload: it would wipe a half-filled form.
 */
export function reloadOnControllerChange({ container, reload }) {
  const hadController = Boolean(container.controller);
  let done = false;
  container.addEventListener('controllerchange', () => {
    if (!hadController || done) return;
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

/** Mount a bar and reserve bottom space so it never covers page content. Removing the bar releases the space. */
export function mountBar(doc, bar) {
  const body = doc.body;
  body.append(bar);
  body.classList.add('pwa-bar-open');
  const win = doc.defaultView;
  // Reserve space for the tallest visible bar; re-measured on resize/rotation (bars wrap).
  const measure = () => {
    let h = 0;
    for (const b of doc.querySelectorAll('.pwa-bar')) h = Math.max(h, Math.ceil(b.getBoundingClientRect().height));
    body.style.setProperty('--pwa-bar-h', `${h + 24}px`); // CSSOM, allowed by CSP
  };
  measure();
  const ro = typeof win?.ResizeObserver === 'function' ? new win.ResizeObserver(measure) : null;
  ro?.observe(bar);
  win?.addEventListener('orientationchange', measure);
  win?.addEventListener('resize', measure);
  const orig = bar.remove.bind(bar);
  bar.remove = () => {
    orig();
    ro?.disconnect();
    win?.removeEventListener('orientationchange', measure);
    win?.removeEventListener('resize', measure);
    if (!doc.querySelector('.pwa-bar')) {
      body.classList.remove('pwa-bar-open');
      body.style.removeProperty('--pwa-bar-h');
    } else measure();
  };
  return bar;
}

/** The iOS install card appears only on the home and sign-in pages, never on working pages (/agents/ etc.). */
export function iosHelpAllowedPath(pathname) {
  return /^\/(index\.html)?$/.test(pathname) || /^\/auth\/?(index\.html)?$/.test(pathname);
}

const DAY = 24 * 60 * 60 * 1000;
export const DISMISS_DAYS = 7;

/** True while a "Not now" dismissal (timestamp in storage) is under 7 days old. */
export function isDismissed(storage, key, now = Date.now()) {
  try {
    const t = Number(storage.getItem(key));
    return Number.isFinite(t) && t > 0 && now - t < DISMISS_DAYS * DAY;
  } catch { return false; }
}

export function rememberDismissal(storage, key, now = Date.now()) {
  try { storage.setItem(key, String(now)); } catch { /* private mode */ }
}
