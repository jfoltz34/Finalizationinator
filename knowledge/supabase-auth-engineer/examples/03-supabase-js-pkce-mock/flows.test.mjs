// supabase-js 2.120.0 (the app's pinned version) driven against mock-auth.mjs.
// Shows the exact requests our /auth/ page makes and the PKCE properties docs/11 relies on.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { decodeJwt } from 'jose';
import { startMockAuth, TOTP_OK } from './mock-auth.mjs';

const PUBLISHABLE = 'sb_publishable_TEST_ONLY'; // dummy (L-7); never a real key
const SITE = 'https://app.example.test'; // stands in for the production site URL
const CALLBACK = `${SITE}/auth/?mode=callback`;
const RESET = `${SITE}/auth/?mode=reset`;
let mock;

// One "browser": its own storage, PKCE, no auto-detection (the page exchanges the code itself).
function browser() {
  const store = new Map();
  const storage = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => void store.set(k, v),
    removeItem: (k) => void store.delete(k),
  };
  const client = createClient(mock.url, PUBLISHABLE, {
    auth: { flowType: 'pkce', storage, autoRefreshToken: false, persistSession: true, detectSessionInUrl: false },
  });
  return { client, store };
}
const last = (path) => [...mock.requests].reverse().find((r) => r.path === `/auth/v1${path}`);
const codeOf = (u) => new URL(u).searchParams.get('code');

before(async () => {
  mock = await startMockAuth({
    siteUrl: SITE,
    redirectAllowList: [CALLBACK, RESET, 'http://localhost:8888/auth/?mode=callback', 'http://localhost:8888/auth/?mode=reset'],
    publishableKey: PUBLISHABLE,
  });
});
after(() => mock.close());

test('Google: signInWithOAuth builds an authorize URL on the Supabase origin with PKCE S256', async () => {
  const { client, store } = browser();
  const { data, error } = await client.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: CALLBACK, skipBrowserRedirect: true }, // the page does location.assign(data.url)
  });
  assert.equal(error, null);
  const u = new URL(data.url);
  assert.equal(u.origin + u.pathname, `${mock.url}/auth/v1/authorize`);
  assert.equal(u.searchParams.get('provider'), 'google');
  assert.equal(u.searchParams.get('redirect_to'), CALLBACK);
  assert.equal(u.searchParams.get('code_challenge_method'), 's256');
  assert.match(u.searchParams.get('code_challenge'), /^[A-Za-z0-9_-]{43}$/);
  assert.ok([...store.keys()].some((k) => k.startsWith('sb-127-auth-token') && k.includes('code-verifier')));
});

test('Google: callback ?code= is exchanged once, in the same browser, for a session', async () => {
  const { client, store } = browser();
  const { data } = await client.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: CALLBACK, skipBrowserRedirect: true } });
  const back = mock.completeOAuth(data.url, 'g.user@example.test');
  assert.ok(back.startsWith(`${CALLBACK}&code=`), back); // our query string is kept, code appended
  const ex = await client.auth.exchangeCodeForSession(codeOf(back));
  assert.equal(ex.error, null);
  assert.equal(decodeJwt(ex.data.session.access_token).aal, 'aal1');
  assert.equal(last('/token').query.grant_type, 'pkce');
  // Session persisted under sb-<first label of the Supabase host>-auth-token.
  assert.ok(store.has('sb-127-auth-token'));
  // Second exchange of the same code fails (single use).
  const again = await client.auth.exchangeCodeForSession(codeOf(back));
  assert.ok(again.error);
});

test('PKCE: the same code opened in a different browser cannot be exchanged', async () => {
  const a = browser();
  const { data } = await a.client.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: CALLBACK, skipBrowserRedirect: true } });
  const back = mock.completeOAuth(data.url, 'other.device@example.test');
  const b = browser(); // phone opened the link; no verifier here
  const ex = await b.client.auth.exchangeCodeForSession(codeOf(back));
  assert.ok(ex.error);
  assert.equal(ex.error.name, 'AuthPKCECodeVerifierMissingError');
});

test('PKCE: a code older than 5 minutes is refused', async () => {
  const { client } = browser();
  const { data } = await client.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: CALLBACK, skipBrowserRedirect: true } });
  const back = mock.completeOAuth(data.url, 'slow@example.test');
  const t0 = Math.floor(Date.now() / 1000);
  mock.setClock(() => t0 + 301);
  try {
    const ex = await client.auth.exchangeCodeForSession(codeOf(back));
    assert.ok(ex.error);
  } finally {
    mock.setClock(() => Math.floor(Date.now() / 1000));
  }
});

test('redirectTo outside the allow-list falls back to the Site URL (never to the attacker)', async () => {
  const { client } = browser();
  const { data } = await client.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: 'https://evil.example/steal', skipBrowserRedirect: true } });
  const back = mock.completeOAuth(data.url, 'victim@example.test');
  assert.ok(back.startsWith(`${SITE}/?code=`), back);
});

test('sign up: emailRedirectTo goes as redirect_to with a code challenge; no session until confirmed', async () => {
  const { client } = browser();
  const r = await client.auth.signUp({ email: 'new@example.test', password: 'correct horse battery', options: { emailRedirectTo: CALLBACK } });
  assert.equal(r.error, null);
  assert.equal(r.data.session, null);
  const req = last('/signup');
  assert.equal(req.query.redirect_to, CALLBACK);
  assert.equal(req.body.code_challenge_method, 's256');
  assert.deepEqual(req.body.data, {}); // we never send metadata
  // Signing in before confirming fails with the same error as a wrong password.
  const early = await client.auth.signInWithPassword({ email: 'new@example.test', password: 'correct horse battery' });
  const wrong = await client.auth.signInWithPassword({ email: 'nobody@example.test', password: 'x' });
  assert.equal(early.error.code, wrong.error.code);
});

test('sign up twice with the same email: response shape is identical (no enumeration)', async () => {
  const { client } = browser();
  const a = await client.auth.signUp({ email: 'dupe@example.test', password: 'pw-one-long-enough' });
  const b = await client.auth.signUp({ email: 'dupe@example.test', password: 'pw-two-long-enough' });
  assert.equal(a.error, null);
  assert.equal(b.error, null);
  assert.deepEqual(Object.keys(a.data.user).sort(), Object.keys(b.data.user).sort());
  assert.equal(b.data.session, null);
});

test('confirmation link opened in the same browser: callback code exchanges to a session', async () => {
  const { client } = browser();
  await client.auth.signUp({ email: 'confirm@example.test', password: 'a-long-password-1', options: { emailRedirectTo: CALLBACK } });
  const back = mock.clickEmailLink('confirm@example.test');
  const ex = await client.auth.exchangeCodeForSession(codeOf(back));
  assert.equal(ex.error, null);
  assert.equal(ex.data.user.email, 'confirm@example.test');
});

test('confirmation link opened on another device: email is confirmed, exchange fails, password sign-in works', async () => {
  const a = browser();
  await a.client.auth.signUp({ email: 'twodevices@example.test', password: 'a-long-password-2', options: { emailRedirectTo: CALLBACK } });
  const back = mock.clickEmailLink('twodevices@example.test');
  const b = browser();
  assert.ok((await b.client.auth.exchangeCodeForSession(codeOf(back))).error);
  const s = await b.client.auth.signInWithPassword({ email: 'twodevices@example.test', password: 'a-long-password-2' });
  assert.equal(s.error, null);
});

test('reset: resetPasswordForEmail answers the same for unknown emails; code exchange reports recovery', async () => {
  const { client } = browser();
  const unknown = await client.auth.resetPasswordForEmail('ghost@example.test', { redirectTo: RESET });
  assert.equal(unknown.error, null);
  const known = await client.auth.resetPasswordForEmail('confirm@example.test', { redirectTo: RESET });
  assert.equal(known.error, null);
  assert.equal(last('/recover').query.redirect_to, RESET);
  const back = mock.clickEmailLink('confirm@example.test');
  assert.ok(back.startsWith(`${RESET}&code=`));
  const ex = await client.auth.exchangeCodeForSession(codeOf(back));
  assert.equal(ex.error, null);
  assert.equal(ex.data.redirectType, 'recovery'); // the page shows "Set a new password" → updateUser({ password })
});

test('every request carries apikey = publishable key; nothing else is used', async () => {
  assert.ok(mock.requests.length > 10);
  for (const r of mock.requests) assert.equal(r.headers.apikey, PUBLISHABLE);
});

test('MFA: enrol returns a data: URL SVG QR (prefixed by supabase-js) plus the secret; verify gives aal2', async () => {
  const { client } = browser();
  await client.auth.signUp({ email: 'admin@example.test', password: 'admin-password-long' });
  mock.clickEmailLink('admin@example.test');
  await client.auth.signInWithPassword({ email: 'admin@example.test', password: 'admin-password-long' });
  const other = browser(); // a second aal1 session elsewhere
  await other.client.auth.signInWithPassword({ email: 'admin@example.test', password: 'admin-password-long' });
  const otherToken = (await other.client.auth.getSession()).data.session.access_token;

  const en = await client.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Authenticator' });
  assert.equal(en.error, null);
  assert.ok(en.data.totp.qr_code.startsWith('data:image/svg+xml;utf-8,<svg'));
  assert.match(en.data.totp.secret, /^[A-Z0-9]+$/);
  assert.ok(en.data.totp.uri.startsWith('otpauth://totp/'));

  const ch = await client.auth.mfa.challenge({ factorId: en.data.id });
  const bad = await client.auth.mfa.verify({ factorId: en.data.id, challengeId: ch.data.id, code: '000000' });
  assert.equal(bad.error.code, 'mfa_verification_failed');

  // amr timestamps are whole seconds: a TOTP entered in the same second as the password would tie.
  const t0 = Math.floor(Date.now() / 1000);
  mock.setClock(() => t0 + 30);
  const ch2 = await client.auth.mfa.challenge({ factorId: en.data.id });
  const ok = await client.auth.mfa.verify({ factorId: en.data.id, challengeId: ch2.data.id, code: TOTP_OK });
  mock.setClock(() => Math.floor(Date.now() / 1000));
  assert.equal(ok.error, null);
  const aal = await client.auth.mfa.getAuthenticatorAssuranceLevel();
  assert.equal(aal.data.currentLevel, 'aal2');
  assert.equal(aal.data.currentAuthenticationMethods[0].method, 'totp');

  // The other, aal1 session was removed by the verify; its token now fails getUser.
  const res = await fetch(`${mock.url}/auth/v1/user`, { headers: { apikey: PUBLISHABLE, Authorization: `Bearer ${otherToken}` } });
  assert.equal(res.status, 403);
});

test('step-up: re-verifying TOTP in an aal2 session refreshes the totp amr timestamp', async () => {
  const { client } = browser();
  await client.auth.signInWithPassword({ email: 'admin@example.test', password: 'admin-password-long' });
  const factorId = (await client.auth.mfa.listFactors()).data.totp[0].id;
  const t0 = Math.floor(Date.now() / 1000) + 60;
  mock.setClock(() => t0);
  let ch = await client.auth.mfa.challenge({ factorId });
  await client.auth.mfa.verify({ factorId, challengeId: ch.data.id, code: TOTP_OK });
  const first = decodeJwt((await client.auth.getSession()).data.session.access_token);
  mock.setClock(() => t0 + 900); // 15 minutes later, at Approve
  ch = await client.auth.mfa.challenge({ factorId });
  await client.auth.mfa.verify({ factorId, challengeId: ch.data.id, code: TOTP_OK });
  const second = decodeJwt((await client.auth.getSession()).data.session.access_token);
  mock.setClock(() => Math.floor(Date.now() / 1000));
  assert.equal(second.session_id, first.session_id); // same session, new token
  assert.equal(second.amr[0].method, 'totp');
  assert.equal(second.amr[0].timestamp, t0 + 900);
  assert.equal(second.amr.filter((e) => e.method === 'totp').length, 1); // updated, not appended
});

test('sign out: default scope is global; the old access token then fails GET /auth/v1/user', async () => {
  const { client, store } = browser();
  await client.auth.signInWithPassword({ email: 'twodevices@example.test', password: 'a-long-password-2' });
  const token = (await client.auth.getSession()).data.session.access_token;
  const { error } = await client.auth.signOut();
  assert.equal(error, null);
  assert.equal(last('/logout').query.scope, 'global');
  assert.equal(store.has('sb-127-auth-token'), false);
  const res = await fetch(`${mock.url}/auth/v1/user`, { headers: { apikey: PUBLISHABLE, Authorization: `Bearer ${token}` } });
  assert.equal(res.status, 403);
  assert.equal((await res.json()).error_code, 'session_not_found');
});
