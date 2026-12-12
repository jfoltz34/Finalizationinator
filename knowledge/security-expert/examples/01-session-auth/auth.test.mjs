import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  hashPassword, verifyPassword, issueSession, verifySession, requireSession,
  readCookie, clearSessionCookie, COOKIE_NAME, MAX_AGE_S, SCRYPT,
} from './auth.mjs';

// Obvious dummy values. Real ones live only in Netlify env vars.
const SECRET = 'test-only-session-secret-0123456789abcdef';
const OTHER = 'test-only-other-secret-0123456789abcdefXX';
const FAST = { ...SCRYPT, N: 2 ** 14 }; // speed for most tests; one test uses the OWASP minimum

test('scrypt hash at OWASP minimum (N=2^17,r=8,p=1) verifies and rejects wrong password', async () => {
  const stored = await hashPassword('correct horse battery staple');
  assert.match(stored, /^scrypt\$131072\$8\$1\$[\w-]{22}\$[\w-]{43}$/);
  assert.equal(await verifyPassword('correct horse battery staple', stored), true);
  assert.equal(await verifyPassword('correct horse battery stapl3', stored), false);
});

test('same password hashes differently (random salt)', async () => {
  const a = await hashPassword('pw-dummy', FAST);
  const b = await hashPassword('pw-dummy', FAST);
  assert.notEqual(a, b);
});

test('malformed stored hash fails closed', async () => {
  for (const bad of ['', 'plaintext', 'scrypt$x$8$1$aa$bb', 'bcrypt$1$2$3$4$5', null]) {
    assert.equal(await verifyPassword('pw', bad), false);
  }
});

test('valid session cookie verifies and has the required flags', async () => {
  const { value, setCookie, sid } = issueSession(SECRET);
  assert.match(setCookie, new RegExp(`^${COOKIE_NAME}=`));
  for (const flag of ['HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/', `Max-Age=${MAX_AGE_S}`]) {
    assert.ok(setCookie.includes(flag), flag);
  }
  assert.ok(!/Domain=/i.test(setCookie), '__Host- cookies must not set Domain');
  const p = await verifySession(value, SECRET);
  assert.equal(p.sid, sid);
});

test('tampered payload is rejected', async () => {
  const { value } = issueSession(SECRET);
  const [body, mac] = value.split('.');
  const payload = JSON.parse(Buffer.from(body, 'base64url').toString());
  payload.exp += 100000; // try to extend the session
  const forged = Buffer.from(JSON.stringify(payload)).toString('base64url') + '.' + mac;
  assert.equal(await verifySession(forged, SECRET), null);
});

test('tampered signature, wrong secret, and junk are rejected', async () => {
  const { value } = issueSession(SECRET);
  // Flip one bit of the decoded MAC (editing base64 text can hit padding bits only).
  const [body, macB64] = value.split('.');
  const mac = Buffer.from(macB64, 'base64url');
  mac[0] ^= 0x01;
  const flipped = `${body}.${mac.toString('base64url')}`;
  assert.equal(await verifySession(flipped, SECRET), null);
  assert.equal(await verifySession(value, OTHER), null);          // SESSION_SECRET rotated
  for (const junk of ['', '.', 'a.b.c', 'abc', `${value}.x`, 'x'.repeat(600)]) {
    assert.equal(await verifySession(junk, SECRET), null, junk.slice(0, 20));
  }
});

test('expired session is rejected', async () => {
  const t0 = Date.UTC(2026, 0, 1);
  const { value } = issueSession(SECRET, t0);
  assert.ok(await verifySession(value, SECRET, { now: t0 + (MAX_AGE_S - 1) * 1000 }));
  assert.equal(await verifySession(value, SECRET, { now: t0 + MAX_AGE_S * 1000 }), null);
});

test('logout revocation invalidates a still-valid stateless cookie', async () => {
  const { value, sid } = issueSession(SECRET);
  const revoked = new Set([sid]);
  assert.equal(await verifySession(value, SECRET, { isRevoked: async (s) => revoked.has(s) }), null);
  assert.match(clearSessionCookie(), /Max-Age=0/);
});

test('missing or weak SESSION_SECRET fails closed', () => {
  assert.throws(() => issueSession(undefined));
  assert.throws(() => issueSession('short'));
});

test('requireSession returns 401 with no detail and no-store', async () => {
  const env = { SESSION_SECRET: SECRET };
  const none = await requireSession(new Request('https://x.test/api/jobs'), env);
  assert.equal(none.ok, false);
  assert.equal(none.response.status, 401);
  assert.equal(await none.response.text(), 'Unauthorized');
  assert.equal(none.response.headers.get('cache-control'), 'no-store');

  const { value } = issueSession(SECRET);
  const ok = await requireSession(new Request('https://x.test/api/jobs', { headers: { cookie: `a=1; ${COOKIE_NAME}=${value}` } }), env);
  assert.equal(ok.ok, true);
  assert.equal(readCookie(`a=1; ${COOKIE_NAME}=${value}`), value);
});
