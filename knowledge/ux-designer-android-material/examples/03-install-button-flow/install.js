// Install button state machine. States: hidden | available | prompting | installed | declined
export function createInstaller({ win, button, status, isStandalone }) {
  let deferred = null;
  const set = (state, text) => {
    button.hidden = !(state === 'available' || state === 'prompting');
    button.disabled = state === 'prompting';
    button.setAttribute('aria-busy', String(state === 'prompting'));
    status.textContent = text ?? '';
    button.dataset.state = state;
  };
  set('hidden');
  if (isStandalone()) return { state: () => 'installed' };
  win.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();            // suppress browser mini-infobar, keep event for later
    deferred = e;
    set('available');
  });
  win.addEventListener('appinstalled', () => { deferred = null; set('installed', 'Installed. Open it from your home screen.'); button.hidden = true; });
  button.addEventListener('click', async () => {
    if (!deferred) return;         // prompt() works once per event
    const ev = deferred; deferred = null;
    set('prompting');
    const { outcome } = await ev.prompt();
    if (outcome === 'accepted') set('installed', 'Installing. Open it from your home screen.');
    else set('declined', 'Not installed. You can install any time from the browser menu.');
    // After a dismissal Chrome fires beforeinstallprompt again later [verify]; button re-arms then.
  });
  return { state: () => button.dataset.state };
}
