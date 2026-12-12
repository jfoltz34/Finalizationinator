const trigger = document.getElementById('review');
const dialog = document.getElementById('approve');
const result = document.getElementById('result');

trigger.addEventListener('click', () => {
  result.textContent = '';
  dialog.showModal();                 // modal: rest of page inert, Esc closes, focus moves in
});

dialog.addEventListener('close', () => {
  // The browser restores focus to the opener; do it explicitly if it was removed or lost.
  if (document.activeElement === document.body || document.activeElement === null) trigger.focus();
  // returnValue is "cancel" | "approve"; Esc leaves it as the empty string.
  if (dialog.returnValue === 'approve') {
    result.textContent = 'Approved. Publishing to production.';   // real app: POST /api/proposals/:id/approve
  } else {
    result.textContent = 'No changes were made.';
  }
  dialog.returnValue = '';
});
