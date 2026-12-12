// Dialogs and the History API (Android back closes the dialog, not the page). A dialog pushes one
// history entry when it opens. Back (popstate) closes it. Closing any other way pops that entry.
let open = 0;
let ignore = 0;

export const dialogOpen = () => open > 0;
/** The router calls this at the top of its popstate handler: true = this pop was ours, skip routing. */
export function popIsOurs() {
  if (open > 0) return true;
  if (ignore > 0) { ignore -= 1; return true; }
  return false;
}

/** @param {HTMLDialogElement} dlg @param {{isBusy?: () => boolean}} [o] */
export function bindDialogHistory(dlg, { isBusy = () => false } = {}) {
  history.pushState({ dialog: true }, '');
  open += 1;
  let closedByBack = false;
  let finished = false;
  const onPop = () => {
    if (isBusy()) { history.pushState({ dialog: true }, ''); return; } // a request is running: stay
    closedByBack = true;
    dlg.close();
  };
  window.addEventListener('popstate', onPop);
  dlg.addEventListener('close', () => {
    if (finished) return;
    finished = true;
    open -= 1;
    window.removeEventListener('popstate', onPop);
    if (!closedByBack) { ignore += 1; history.back(); } // button, Escape or success: drop our entry
  });
}
