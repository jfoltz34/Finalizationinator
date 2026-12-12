// Auth flows: the only place (with auth.js) that starts or ends a session. Supabase calls follow the
// supabase-auth-flows skill. Errors are generic: no account enumeration, never Supabase's raw text.
import { supabase } from '../../app/supabase.js';
import { api, mfaUrl } from '../../app/api.js';
import { safeNext } from './next.js';

export const MSG = {
  signin: "Email or password is incorrect.",
  retry: 'Something went wrong. Try again in a minute.',
  neutral: "If that address can be used, we've sent an email. Open the link, then return to the app and sign in.",
  forgot: "If that address has an account, we've sent an email with a link to reset the password.",
  badLink: "That link didn't work or has expired. Request a new one or sign in again.",
  badCode: "That code didn't work. Check the code in your authenticator app and try again.",
  notConfigured: "Sign-in isn't set up for this build.",
};
export const MIN_PASSWORD = 12; // docs/13 §1.2: Supabase enforces it, the form only hints

export { safeNext };

const NEXT_KEY = 'auth.next';
export function rememberNext(next) {
  try { if (next) sessionStorage.setItem(NEXT_KEY, next); else sessionStorage.removeItem(NEXT_KEY); } catch { /* ignore */ }
}
export function recallNext() {
  try {
    const v = safeNext(sessionStorage.getItem(NEXT_KEY));
    sessionStorage.removeItem(NEXT_KEY); // one use
    return v;
  } catch { return null; }
}

// A recovery (password reset) session is pending until the new password is saved.
const RECOVERY_KEY = 'auth.recovery';
export function setRecoveryPending(on) {
  try { if (on) sessionStorage.setItem(RECOVERY_KEY, '1'); else sessionStorage.removeItem(RECOVERY_KEY); } catch { /* ignore */ }
}
export function recoveryPending() {
  try { return sessionStorage.getItem(RECOVERY_KEY) === '1'; } catch { return false; }
}

/** 'weak_password' | 'neutral' | 'retry' | 'generic' */
export function errorKind(error) {
  if (!error) return null;
  if (error.code === 'weak_password') return 'weak_password';
  // Email send limit: say nothing different from success (no account enumeration, F8).
  if (error.code === 'over_email_send_rate_limit') return 'neutral';
  const s = error.status;
  if (!s || s === 429 || s >= 500) return 'retry';
  return 'generic';
}

function redirectTo(mode) {
  return `${location.origin}/auth/?mode=${mode}`;
}

/** Google sign-in is a top-level navigation (never a popup or iframe). */
export async function startGoogle(next = null) {
  if (!supabase) return { error: { status: 0 } };
  rememberNext(next);
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: redirectTo('callback') },
  });
  return { error };
}

export const signInPassword = (email, password) => supabase.auth.signInWithPassword({ email, password });
export const signUp = (email, password) =>
  supabase.auth.signUp({ email, password, options: { emailRedirectTo: redirectTo('callback') } });
export const forgot = (email) => supabase.auth.resetPasswordForEmail(email, { redirectTo: redirectTo('reset') });

const OTP_TYPES = new Set(['signup', 'email', 'recovery', 'magiclink', 'invite', 'email_change']);
let consumed = false; // a code is single-use: never exchange twice

/**
 * Finish a link that arrived on /auth/: ?code= (PKCE) or ?token_hash&type (email opened elsewhere).
 * `recovery` is true only when THIS call consumed a recovery link (exchange redirectType or verifyOtp type).
 * @returns {Promise<{ok: boolean, none?: boolean, recovery?: boolean, verifierMissing?: boolean}>}
 */
export async function consumeLink() {
  const q = new URLSearchParams(location.search);
  const hash = new URLSearchParams(location.hash.replace(/^#/, ''));
  if (q.get('error') || q.get('error_description') || hash.get('error') || hash.get('error_description')) return { ok: false };
  const code = q.get('code');
  const tokenHash = q.get('token_hash');
  const type = q.get('type');
  if (!code && !tokenHash) return { ok: false, none: true };
  if (consumed) return { ok: true };
  consumed = true;
  let error;
  let recovery = false;
  try {
    if (code) {
      const res = await supabase.auth.exchangeCodeForSession(code);
      error = res.error;
      recovery = res.data?.redirectType === 'recovery';
    } else if (OTP_TYPES.has(type)) {
      ({ error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type }));
      recovery = type === 'recovery';
    } else error = { status: 400 };
  } catch (err) {
    error = err ?? { status: 0 }; // a throw is a failed exchange, never a reason to leave the code in the bar
    recovery = false;
  } finally {
    // Drop ?code= (and token_hash) after ANY outcome, keeping the mode: a spent code must never stay in the bar.
    history.replaceState(null, '', `/auth/?mode=${encodeURIComponent(q.get('mode') || 'callback')}`);
  }
  if (!error && recovery) setRecoveryPending(true);
  // No PKCE verifier here means the link was opened in another browser or device. For a signup
  // confirmation the email is already confirmed by then, so the page can say so.
  const verifierMissing = Boolean(error) && (error.name === 'AuthPKCECodeVerifierMissingError' || /code verifier/i.test(error.message ?? ''));
  return { ok: !error, recovery: !error && recovery, verifierMissing };
}

/** Where to go after a successful password or Google sign-in. */
export async function routeAfterSignIn(next) {
  try {
    const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (data?.nextLevel === 'aal2' && data.currentLevel !== 'aal2') return mfaUrl(next ?? '/agents/');
  } catch { /* ignore */ }
  try {
    const me = await api('/api/me', { redirect: false });
    if (me?.mfaRequired) return mfaUrl(next ?? '/agents/'); // super_admin without aal2: enrol or verify
  } catch { /* /api/me unavailable: carry on, the API is the real gate */ }
  return next ?? '/';
}

export async function listTotp() {
  const { data, error } = await supabase.auth.mfa.listFactors();
  if (error) return { error };
  const all = data?.all ?? [];
  return {
    verified: (data?.totp ?? []).filter((f) => f.status === 'verified'),
    unverified: all.filter((f) => f.factor_type === 'totp' && f.status === 'unverified'),
  };
}

export async function enrolTotp(unverified = []) {
  for (const f of unverified) { // abandoned attempts
    const { error } = await supabase.auth.mfa.unenroll({ factorId: f.id });
    if (error) return { data: null, error };
  }
  return supabase.auth.mfa.enroll({ factorType: 'totp' });
}

export async function verifyTotp(factorId, code) {
  const ch = await supabase.auth.mfa.challenge({ factorId });
  if (ch.error) return { error: ch.error };
  return supabase.auth.mfa.verify({ factorId, challengeId: ch.data.id, code });
}
