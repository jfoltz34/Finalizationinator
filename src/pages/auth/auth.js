// /auth/?mode=signin|signup|forgot|reset|callback|mfa  (docs/13 §1.2)
import { boot } from '../../app/boot.js';
import { h, setChildren, focusHeading } from '../../app/dom.js';
import { supabase, getSession, signOutAndGoHome, signOutEverywhere } from '../../app/supabase.js';
import googleIcon from '../../app/google.svg';
import * as flows from './flows.js';
import { MSG, MIN_PASSWORD } from './flows.js';

// /auth/ is the only page that reads a code, a token hash or a redirect error; tokens in the hash are never parsed.
boot({ current: 'auth', keep: ['code', 'token_hash', 'type', 'error', 'error_description', 'error_code'] });
const root = document.getElementById('auth-root');
const params = new URLSearchParams(location.search);
const MODES = ['signin', 'signup', 'forgot', 'reset', 'callback', 'mfa'];
const mode = MODES.includes(params.get('mode')) ? params.get('mode') : 'signin';
const next = flows.safeNext(params.get('next'));
const qNext = next ? `&next=${encodeURIComponent(next)}` : '';
const TITLES = {
  signin: 'Sign in', signup: 'Create an account', forgot: 'Reset your password',
  reset: 'Choose a new password', callback: 'Signing you in', mfa: 'Two-step verification',
};

const go = (url) => location.replace(url); // post-auth hops replace the entry: Back never returns into a guard or a spent code
const isEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

// ---------- building blocks ----------
function heading(text) {
  document.title = `${text} - Supplement Export QA`;
  return h('h1', { id: 'auth-h', tabindex: '-1' }, text);
}
function status() {
  return h('div', { class: 'status', role: 'status', 'aria-live': 'polite' });
}
function say(el, kind, text) {
  if (!text) return setChildren(el);
  setChildren(el, h('p', { class: `msg msg--${kind}` },
    h('span', { class: 'msg__icon', 'aria-hidden': 'true' }, kind === 'error' ? '!' : kind === 'ok' ? '✓' : 'i'),
    h('span', {}, text)));
}
function field({ id, label, type = 'text', autocomplete, inputmode, hint, pattern, maxlength, minlength }) {
  const hintEl = hint ? h('p', { class: 'field__hint', id: `${id}-hint` }, hint) : null;
  const err = h('p', { class: 'field__error', id: `${id}-error` });
  const input = h('input', {
    id, name: id, type, autocomplete, inputmode, pattern, maxlength, minlength,
    'aria-describedby': [hint ? `${id}-hint` : null, `${id}-error`].filter(Boolean).join(' '),
    autocapitalize: 'none', spellcheck: 'false',
  });
  const wrap = h('div', { class: 'field' }, h('label', { for: id }, label), hintEl, input, err);
  const setError = (text) => {
    err.textContent = text || '';
    if (text) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
  };
  return { wrap, input, setError };
}
function busy(form, button, on) {
  form.setAttribute('aria-busy', on ? 'true' : 'false');
  button.disabled = on;
}
/** Validate fields in order; announce and focus the first problem. */
function validate(statusEl, checks) {
  let first = null;
  for (const { f, ok, text } of checks) {
    const bad = !ok();
    f.setError(bad ? text : '');
    if (bad && !first) first = { f, text };
  }
  if (first) { say(statusEl, 'error', first.text); first.f.input.focus(); }
  return !first;
}
function link(text, href) { return h('a', { href }, text); }
function googleButton() {
  return h('button', { type: 'button', class: 'btn btn--google', onclick: async (e) => {
    e.currentTarget.disabled = true;
    const { error } = await flows.startGoogle(next);
    if (error) { e.currentTarget.disabled = false; alert_(MSG.retry); }
  } }, h('img', { src: googleIcon, alt: '', width: '18', height: '18' }), h('span', {}, 'Continue with Google'));
}
let topStatus = null;
function alert_(text) { if (topStatus) say(topStatus, 'error', text); }
function show(...kids) { setChildren(root, ...kids); focusHeading(document.getElementById('auth-h')); }

// ---------- modes ----------
async function signinView() {
  const session = await getSession();
  if (session) {
    return show(heading("You're signed in"),
      h('p', {}, 'Signed in as ', h('strong', {}, session.user?.email ?? 'your account'), '.'),
      h('p', { class: 'actions' },
        h('a', { class: 'btn', href: next ?? '/' }, 'Continue'),
        h('a', { class: 'btn btn--secondary', href: '/auth/?mode=mfa' }, 'Two-step verification'),
        h('button', { type: 'button', class: 'btn btn--secondary', onclick: () => signOutAndGoHome() }, 'Sign out')));
  }
  const st = status(); topStatus = st;
  const email = field({ id: 'email', label: 'Email', type: 'email', autocomplete: 'email', inputmode: 'email' });
  const pw = field({ id: 'password', label: 'Password', type: 'password', autocomplete: 'current-password' });
  const submit = h('button', { type: 'submit', class: 'btn' }, 'Sign in');
  const form = h('form', { novalidate: true, class: 'form' }, email.wrap, pw.wrap, submit);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!validate(st, [
      { f: email, ok: () => isEmail(email.input.value.trim()), text: 'Enter a valid email address.' },
      { f: pw, ok: () => pw.input.value.length > 0, text: 'Enter your password.' },
    ])) return;
    say(st, 'info', 'Signing in...');
    busy(form, submit, true);
    const { error } = await flows.signInPassword(email.input.value.trim(), pw.input.value);
    if (error) {
      busy(form, submit, false);
      say(st, 'error', flows.errorKind(error) === 'retry' ? MSG.retry : MSG.signin);
      pw.input.focus();
      return;
    }
    go(await flows.routeAfterSignIn(next));
  });
  show(heading('Sign in'),
    params.get('reset') ? h('p', { class: 'msg msg--ok' }, h('span', { class: 'msg__icon', 'aria-hidden': 'true' }, '✓'),
      h('span', {}, 'Password updated. Sign in with your new password.')) : null,
    googleButton(),
    h('p', { class: 'divider' }, h('span', {}, 'or use your email')),
    form, st,
    h('p', { class: 'links' }, link('Forgot your password?', `/auth/?mode=forgot${qNext}`), ' ', link('Create an account', `/auth/?mode=signup${qNext}`)));
}

function signupView() {
  const st = status(); topStatus = st;
  const email = field({ id: 'email', label: 'Email', type: 'email', autocomplete: 'email', inputmode: 'email' });
  const pw = field({ id: 'password', label: 'Password', type: 'password', autocomplete: 'new-password', minlength: String(MIN_PASSWORD),
    hint: `At least ${MIN_PASSWORD} characters. Password managers and paste work.` });
  const submit = h('button', { type: 'submit', class: 'btn' }, 'Create account');
  const form = h('form', { novalidate: true, class: 'form' }, email.wrap, pw.wrap, submit);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!validate(st, [
      { f: email, ok: () => isEmail(email.input.value.trim()), text: 'Enter a valid email address.' },
      { f: pw, ok: () => pw.input.value.length >= MIN_PASSWORD, text: `Use at least ${MIN_PASSWORD} characters for the password.` },
    ])) return;
    busy(form, submit, true);
    flows.rememberNext(next);
    const { error } = await flows.signUp(email.input.value.trim(), pw.input.value);
    const kind = flows.errorKind(error);
    if (kind === 'weak_password') { busy(form, submit, false); pw.setError('Choose a stronger password.'); say(st, 'error', 'Choose a stronger password.'); pw.input.focus(); return; }
    if (kind === 'retry') { busy(form, submit, false); say(st, 'error', MSG.retry); return; }
    // 'neutral' (email send limit) and success look identical. Same message whether or not the address already exists.
    show(heading('Check your email'), h('p', { class: 'msg msg--ok', role: 'status' }, h('span', {}, MSG.neutral)),
      h('p', {}, link('Back to sign in', `/auth/?mode=signin${qNext}`)));
  });
  show(heading('Create an account'), googleButton(), h('p', { class: 'divider' }, h('span', {}, 'or use your email')), form, st,
    h('p', { class: 'links' }, 'Already have an account? ', link('Sign in', `/auth/?mode=signin${qNext}`)));
}

function forgotView() {
  const st = status(); topStatus = st;
  const email = field({ id: 'email', label: 'Email', type: 'email', autocomplete: 'email', inputmode: 'email' });
  const submit = h('button', { type: 'submit', class: 'btn' }, 'Send reset link');
  const form = h('form', { novalidate: true, class: 'form' }, email.wrap, submit);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!validate(st, [{ f: email, ok: () => isEmail(email.input.value.trim()), text: 'Enter a valid email address.' }])) return;
    busy(form, submit, true);
    const { error } = await flows.forgot(email.input.value.trim());
    if (flows.errorKind(error) === 'retry') { busy(form, submit, false); say(st, 'error', MSG.retry); return; }
    show(heading('Check your email'), h('p', { class: 'msg msg--ok', role: 'status' }, h('span', {}, MSG.forgot)),
      h('p', {}, link('Back to sign in', '/auth/?mode=signin')));
  });
  show(heading('Reset your password'), h('p', {}, "Enter your email and we'll send a link to choose a new password."), form, st,
    h('p', { class: 'links' }, link('Back to sign in', `/auth/?mode=signin${qNext}`)));
}

function badLinkView() {
  show(heading("That link didn't work"), h('p', { class: 'msg msg--error', role: 'alert' }, h('span', {}, MSG.badLink)),
    h('p', { class: 'links' }, link('Sign in', '/auth/?mode=signin'), ' ', link('Reset your password', '/auth/?mode=forgot')));
}

function resetForm() {
  const st = status(); topStatus = st;
  const pw = field({ id: 'password', label: 'New password', type: 'password', autocomplete: 'new-password', minlength: String(MIN_PASSWORD),
    hint: `At least ${MIN_PASSWORD} characters.` });
  const submit = h('button', { type: 'submit', class: 'btn' }, 'Update password');
  const form = h('form', { novalidate: true, class: 'form' }, pw.wrap, submit);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!validate(st, [{ f: pw, ok: () => pw.input.value.length >= MIN_PASSWORD, text: `Use at least ${MIN_PASSWORD} characters.` }])) return;
    busy(form, submit, true);
    const { error } = await supabase.auth.updateUser({ password: pw.input.value });
    if (error) {
      busy(form, submit, false);
      // MFA users must be at aal2 to change the password: verify, then come back here (F5).
      if (error.code === 'insufficient_aal' || /aal2/i.test(error.message ?? '')) return go('/auth/?mode=mfa');
      say(st, 'error', flows.errorKind(error) === 'weak_password' ? 'Choose a stronger password.' : MSG.retry);
      return;
    }
    flows.setRecoveryPending(false);
    await signOutEverywhere(); // global, falls back to local (F6)
    go('/auth/?mode=signin&reset=1');
  });
  show(heading('Choose a new password'), form, st);
}

async function resetView() {
  const r = await flows.consumeLink();
  const session = await getSession();
  // The form needs a recovery link consumed on this load, or one pending (return from MFA). F7.
  if (r.recovery || (r.none && flows.recoveryPending() && session)) return resetForm();
  if (r.ok && session) return go(await flows.routeAfterSignIn(next ?? flows.recallNext())); // a non-recovery code
  return badLinkView();
}

async function callbackView() {
  show(heading('Signing you in'), h('p', { role: 'status' }, 'One moment...'));
  const r = await flows.consumeLink();
  const session = r.ok || r.none ? await getSession() : null;
  if (!session && r.verifierMissing) { // confirmation link opened on another device: the email is confirmed
    return show(heading('Email confirmed'), h('p', { class: 'msg msg--ok', role: 'status' }, h('span', { class: 'msg__icon', 'aria-hidden': 'true' }, '\u2713'), h('span', {}, 'Email confirmed. Sign in.')),
      h('p', {}, h('a', { class: 'btn', href: '/auth/?mode=signin' }, 'Sign in')));
  }
  if (!session) return badLinkView();
  // A recovery code can arrive here when Supabase falls back to the Site URL: it must lead to the
  // new-password form, never straight into a signed-in session (F1).
  if (r.recovery) return resetForm();
  go(await flows.routeAfterSignIn(next ?? flows.recallNext()));
}

async function mfaView() {
  const session = await getSession();
  if (!session) return go('/auth/?mode=signin' + qNext);
  const target = flows.recoveryPending() ? '/auth/?mode=reset' : (next ?? '/agents/');
  const t = await flows.listTotp();
  if (t.error) return show(heading('Two-step verification'), h('p', { class: 'msg msg--error', role: 'alert' }, h('span', {}, MSG.retry)));

  const st = status(); topStatus = st;
  const code = field({ id: 'code', label: '6-digit code', autocomplete: 'one-time-code', inputmode: 'numeric', pattern: '[0-9]*', maxlength: '8',
    hint: 'From your authenticator app.' });
  const submit = h('button', { type: 'submit', class: 'btn' }, 'Verify');
  const form = h('form', { novalidate: true, class: 'form' }, code.wrap, submit);
  const signOutBtn = h('p', { class: 'actions actions--after' }, h('button', { type: 'button', class: 'btn btn--text', onclick: () => signOutAndGoHome() }, 'Sign out'));
  const finish = (factorId) => form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = code.input.value.replace(/\s+/g, '');
    if (!validate(st, [{ f: code, ok: () => /^\d{6,8}$/.test(v), text: 'Enter the 6-digit code from your app.' }])) return;
    busy(form, submit, true);
    const { error } = await flows.verifyTotp(factorId, v);
    if (error) { busy(form, submit, false); say(st, 'error', flows.errorKind(error) === 'retry' ? MSG.retry : MSG.badCode); code.input.focus(); return; }
    go(target);
  });

  if (t.verified.length) {
    finish(t.verified[0].id);
    return show(heading('Two-step verification'), h('p', {}, 'Enter the code from your authenticator app to continue.'), form, st, signOutBtn);
  }
  const { data, error } = await flows.enrolTotp(t.unverified);
  if (error || !data?.totp) return show(heading('Set up two-step verification'), h('p', { class: 'msg msg--error', role: 'alert' }, h('span', {}, MSG.retry)), signOutBtn);
  finish(data.id);
  const qr = data.totp.qr_code;
  const secret = h('input', { id: 'secret', type: 'text', class: 'secret', readonly: true, value: data.totp.secret, 'aria-label': 'Setup key', autocomplete: 'off' });
  const copied = h('span', { role: 'status', 'aria-live': 'polite', class: 'copied' });
  show(heading('Set up two-step verification'),
    h('ol', { class: 'steps' },
      h('li', {}, 'Open an authenticator app (such as Google Authenticator, 1Password or Authy).'),
      h('li', {}, 'Scan this QR code, or type the setup key below.'),
      h('li', {}, 'Enter the 6-digit code it shows.')),
    typeof qr === 'string' && qr.startsWith('data:image/')
      ? h('img', { class: 'qr', src: qr, alt: 'QR code for your authenticator app. The setup key below is the same information as text.', width: '200', height: '200' }) : null,
    h('div', { class: 'field' }, h('label', { for: 'secret' }, 'Setup key (shown once)'), secret,
      h('button', { type: 'button', class: 'btn btn--small btn--secondary', onclick: async () => {
        try { await navigator.clipboard.writeText(secret.value); copied.textContent = 'Copied.'; } catch { secret.select(); copied.textContent = 'Select and copy the key.'; }
      } }, 'Copy key'), copied),
    form, st, signOutBtn);
}

// ---------- start ----------
async function start() {
  if (!supabase) return show(heading(TITLES[mode]), h('p', { class: 'msg msg--error', role: 'alert' }, h('span', {}, MSG.notConfigured)));
  const views = { signin: signinView, signup: signupView, forgot: forgotView, reset: resetView, callback: callbackView, mfa: mfaView };
  try { await views[mode](); } catch { show(heading(TITLES[mode]), h('p', { class: 'msg msg--error', role: 'alert' }, h('span', {}, MSG.retry))); }
}
start();
