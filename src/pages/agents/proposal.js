// Proposal review (docs/13 §4.8-4.10): server diff as text, badges, Approve with step-up TOTP, Reject.
import { h, setChildren, focusHeading } from '../../app/dom.js';
import { api, ApiError, describeError } from '../../app/api.js';
import { supabase } from '../../app/supabase.js';
import { listTotp, verifyTotp, MSG } from '../auth/flows.js';
import { renderDiff } from './diff.js';
import { bindDialogHistory } from './dialogs.js';

const FLAG_TEXT = {
  external_script: 'Check: loads a script from outside the site',
  eval: 'Check: uses eval or similar dynamic code',
  foreign_fetch: 'Check: contacts another website',
  service_worker: 'Check: touches the service worker',
  secret_like: 'Check: contains something that looks like a secret',
  base64_blob: 'Check: contains a large encoded blob',
  csp_meta: 'Check: sets a security policy or redirect in HTML',
  iframe: 'Check: embeds a frame',
  token_access: 'Check: reads storage, cookies or sign-in tokens',
  approve_call: 'Check: mentions the approve endpoint',
  html_sink: 'Check: writes HTML into the page',
  dynamic_import: 'Check: imports code at run time',
};
const STATUS_TEXT = {
  pending: 'Waiting for review', approving: 'Being approved', committed: 'Committed',
  rejected: 'Rejected', stale: 'Stale: main changed', failed: 'Failed',
};
export const TOO_LARGE = 'This change is too large to show in full, so it can\'t be approved here. Ask the agent to split it.';
const isTruncated = (p) => Boolean(p.truncated) || p.files.some((f) => f.diff?.truncated);
const summary = (p) => {
  const add = p.files.reduce((n, f) => n + (f.diff?.added ?? 0), 0);
  const del = p.files.reduce((n, f) => n + (f.diff?.removed ?? 0), 0);
  return `${p.files.length} file${p.files.length === 1 ? '' : 's'}, +${add} \u2212${del}`;
};
const local = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? String(iso ?? '') : d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }); };
const PRP = /^prp_[0-9A-HJKMNP-TV-Z]{26}$/;
export const isProposalId = (v) => typeof v === 'string' && PRP.test(v);
const kb = (n) => (n < 1024 ? `${n} B` : `${(n / 1024).toFixed(1)} KB`);
const badge = (text, kind = 'info') => h('span', { class: `badge badge--${kind}` }, text);

function fileSection(f) {
  return h('section', { class: 'prop-file', 'aria-label': `File ${f.path}` },
    h('h3', {}, h('code', {}, f.path)),
    h('p', { class: 'prop-file__meta' },
      badge(f.action === 'create' ? 'New file' : 'Update'),
      ' ', badge(f.allowed ? 'Allowed path' : 'Path not allowed', f.allowed ? 'ok' : 'bad'),
      ' ', badge(f.executable ? 'Executable' : 'Content', f.executable ? 'warn' : 'info'),
      ' ', h('span', {}, `${kb(f.bytes ?? 0)}, +${f.diff?.added ?? 0} −${f.diff?.removed ?? 0}`)),
    f.diff?.unified ? renderDiff(f.diff.unified) : h('p', {}, 'No diff available.'),
    f.diff?.truncated ? h('p', { class: 'msg msg--error' }, TOO_LARGE) : null);
}

/** Approve dialog: step-up TOTP on every Approve (D8), second confirmation on red flags. */
export function openApproveDialog(p, { trigger, onDone }) {
  const dlg = h('dialog', { class: 'dialog', 'aria-labelledby': 'ap-h', 'aria-describedby': 'ap-d' });
  const n = p.files.length;
  const code = h('input', { id: 'ap-code', type: 'text', inputmode: 'numeric', autocomplete: 'one-time-code', pattern: '[0-9]*', maxlength: '8', 'aria-describedby': 'ap-err' });
  const err = h('p', { id: 'ap-err', class: 'msg msg--error', role: 'alert' });
  const flagBox = p.redFlags?.length ? h('input', { id: 'ap-flags', type: 'checkbox' }) : null;
  const cancel = h('button', { type: 'button', class: 'btn btn--secondary' }, 'Cancel');
  const go = h('button', { type: 'submit', class: 'btn' }, 'Approve and deploy');
  let busy = false;
  const setBusy = (b) => { busy = b; go.disabled = b; cancel.disabled = b; dlg.setAttribute('aria-busy', String(b)); };
  const say = (text) => { err.textContent = text; };

  const form = h('form', { novalidate: true, class: 'form', method: 'dialog' },
    h('h2', { id: 'ap-h', tabindex: '-1' }, 'Approve this change?'),
    h('p', { id: 'ap-d' }, `Commit ${n} file${n === 1 ? '' : 's'} to main in `, h('code', {}, p.repo), ' and redeploy the live site. The live site will update in a few minutes.'),
    n <= 3 ? h('ul', { class: 'paths' }, p.files.map((f) => h('li', {}, h('code', {}, f.path)))) : null,
    p.executable ? h('p', { class: 'msg msg--error' }, h('span', { class: 'msg__icon', 'aria-hidden': 'true' }, '!'), h('span', {}, "Executable change: runs in every visitor's browser.")) : null,
    p.redFlags?.length ? h('div', { class: 'flags' },
      h('p', {}, h('strong', {}, 'Security review needed.')),
      h('ul', {}, p.redFlags.map((c) => h('li', {}, FLAG_TEXT[c] ?? c))),
      h('div', { class: 'check' }, flagBox, h('label', { for: 'ap-flags' }, 'I reviewed these flags and still want to commit.'))) : null,
    h('div', { class: 'field' },
      h('label', { for: 'ap-code' }, 'Authenticator code'),
      h('p', { class: 'field__hint' }, 'Enter a fresh 6-digit code, even if you signed in just now.'), code, err),
    h('div', { class: 'actions' }, cancel, go));

  cancel.addEventListener('click', () => dlg.close());
  dlg.addEventListener('cancel', (e) => { if (busy) e.preventDefault(); }); // Esc ignored mid-request
  dlg.addEventListener('close', () => { dlg.remove(); trigger?.focus(); });
  bindDialogHistory(dlg, { isBusy: () => busy });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    say('');
    const v = code.value.replace(/\s+/g, '');
    if (!/^\d{6,8}$/.test(v)) { say('Enter the 6-digit code from your authenticator app.'); code.focus(); return; }
    if (p.redFlags?.length && !flagBox.checked) { say('Tick the box to confirm you reviewed the flags.'); flagBox.focus(); return; }
    setBusy(true);
    try {
      // 1. step-up: challenge + verify a TOTP code; this refreshes the session (new aal2 amr timestamp).
      const t = await listTotp();
      const factor = t.verified?.[0];
      if (!factor) { say('No authenticator is set up. Set up two-step verification first.'); setBusy(false); return; }
      const { error } = await verifyTotp(factor.id, v);
      if (error) { say(MSG.badCode); code.value = ''; setBusy(false); code.focus(); return; }
      await supabase.auth.getSession(); // make sure the refreshed token is what api() sends
      // 2. Approve with the refreshed token.
      const body = { contentHash: p.contentHash };
      if (p.redFlags?.length) body.confirmRedFlags = true;
      const res = await api(`/api/proposals/${encodeURIComponent(p.id)}/approve`, { method: 'POST', body, redirect: false });
      dlg.close();
      onDone?.(res);
    } catch (e2) {
      setBusy(false);
      say(describeError(e2));
      if (e2 instanceof ApiError && e2.code === 'step_up_required') { code.value = ''; code.focus(); } // keep the dialog, ask again
      else if (e2 instanceof ApiError && e2.status === 401) location.replace('/auth/?mode=signin&next=%2Fagents%2F');
      else if (e2 instanceof ApiError && e2.code === 'mfa_required') location.replace('/auth/?mode=mfa&next=%2Fagents%2F');
    }
  });
  dlg.append(form);
  document.body.append(dlg);
  dlg.showModal();
  document.getElementById('ap-h')?.focus(); // heading first: the whole message is read before any control
  return dlg;
}

function openRejectDialog(p, { trigger, onDone }) {
  const dlg = h('dialog', { class: 'dialog', 'aria-labelledby': 'rj-h' });
  const reason = h('textarea', { id: 'rj-reason', rows: '3', maxlength: '500' });
  const err = h('p', { class: 'msg msg--error', role: 'alert' });
  const form = h('form', { class: 'form', method: 'dialog' },
    h('h2', { id: 'rj-h', tabindex: '-1' }, 'Reject this proposal?'),
    h('div', { class: 'field' }, h('label', { for: 'rj-reason' }, 'Reason (optional)'), reason),
    err,
    h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn btn--secondary', onclick: () => dlg.close() }, 'Cancel'), h('button', { type: 'submit', class: 'btn' }, 'Reject')));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const body = reason.value.trim() ? { reason: reason.value.trim() } : {};
      const res = await api(`/api/proposals/${encodeURIComponent(p.id)}/reject`, { method: 'POST', body, redirect: false });
      dlg.close(); onDone?.(res);
    } catch (e2) { err.textContent = describeError(e2); }
  });
  dlg.addEventListener('close', () => { dlg.remove(); trigger?.focus(); });
  bindDialogHistory(dlg);
  dlg.append(form);
  document.body.append(dlg);
  dlg.showModal();
  document.getElementById('rj-h')?.focus();
  return dlg;
}

export async function renderProposal(root, id, { backHref, navigate }) {
  setChildren(root, h('p', { role: 'status' }, 'Loading proposal...'));
  let p;
  try {
    p = (await api(`/api/proposals/${encodeURIComponent(id)}`)).proposal;
  } catch (err) {
    setChildren(root, h('h1', { id: 'view-h', tabindex: '-1' }, 'Proposal'), h('p', { class: 'msg msg--error', role: 'alert' }, h('span', {}, describeError(err))),
      h('p', {}, h('a', { class: 'back-link', href: backHref, onclick: navigate(backHref) }, 'Back')));
    return focusHeading(document.getElementById('view-h'));
  }
  const reload = () => renderProposal(root, id, { backHref, navigate });
  const approveBtn = h('button', { type: 'button', class: 'btn' }, 'Approve');
  const rejectBtn = h('button', { type: 'button', class: 'btn btn--secondary' }, 'Reject');
  const allAllowed = p.files.every((f) => f.allowed);
  const tooLarge = isTruncated(p);
  approveBtn.addEventListener('click', () => openApproveDialog(p, { trigger: approveBtn, onDone: reload }));
  rejectBtn.addEventListener('click', () => openRejectDialog(p, { trigger: rejectBtn, onDone: reload }));
  const commit = p.status === 'committed' && p.commitSha;
  const commitHref = typeof p.commitUrl === 'string' && p.commitUrl.startsWith('https://github.com/') ? p.commitUrl : null;

  setChildren(root,
    h('p', {}, h('a', { href: backHref, onclick: navigate(backHref) }, '← Back')),
    h('h1', { id: 'view-h', tabindex: '-1' }, p.message),
    h('p', { class: 'prop-meta' }, badge(STATUS_TEXT[p.status] ?? p.status, p.status === 'committed' ? 'ok' : p.status === 'pending' ? 'info' : 'warn'),
      ' ', p.executable ? badge('Executable change', 'warn') : badge('Content change', 'info'),
      p.redFlags?.length ? [' ', badge('Security review', 'bad')] : null),
    p.executable ? h('p', { class: 'msg msg--info' }, h('span', {}, "Executable change: runs in every visitor's browser.")) : null,
    h('dl', { class: 'facts' },
      h('dt', {}, 'Agent'), h('dd', {}, p.agent),
      h('dt', {}, 'Repository'), h('dd', {}, h('code', {}, `${p.repo} (${p.branch})`)),
      h('dt', {}, 'Base commit'), h('dd', {}, h('code', { title: p.baseCommit }, String(p.baseCommit).slice(0, 7))),
      h('dt', {}, 'Expires'), h('dd', {}, h('time', { datetime: p.expiresAt ?? '' }, local(p.expiresAt)))),
    h('h2', {}, 'Rationale'), h('p', { class: 'prewrap' }, p.rationale),
    p.redFlags?.length ? h('div', { class: 'flags' }, h('h2', {}, 'Security flags'), h('ul', {}, p.redFlags.map((c) => h('li', {}, FLAG_TEXT[c] ?? c)))) : null,
    h('h2', {}, `Files (${p.files.length})`),
    p.files.map(fileSection),
    p.status === 'pending'
      ? h('div', { class: 'actions actions--sticky' },
        h('p', { class: 'summary' }, summary(p)),
        tooLarge ? [h('button', { type: 'button', class: 'btn', disabled: true }, 'Approve'), h('p', { class: 'msg msg--error', role: 'alert' }, h('span', {}, TOO_LARGE))]
          : allAllowed ? approveBtn : h('p', { class: 'msg msg--error' }, 'A path is not allowed, so this cannot be approved.'), rejectBtn)
      : null,
    commit ? h('p', { class: 'msg msg--ok', role: 'status' }, h('span', { class: 'msg__icon', 'aria-hidden': 'true' }, '✓'),
      h('span', {}, 'Committed ', h('code', {}, p.commitSha.slice(0, 7)), '. ', commitHref ? [h('a', { href: commitHref, rel: 'noopener noreferrer', target: '_blank' }, 'View the commit on GitHub'), '. '] : null, 'Netlify is redeploying the site.')) : null,
    p.status === 'rejected' && p.rejectReason ? h('p', {}, 'Reason: ', p.rejectReason) : null);
  focusHeading(document.getElementById('view-h'));
}
