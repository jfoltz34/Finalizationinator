import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createHmac, randomUUID } from 'node:crypto';
import { generateKeyPair, exportJWK, SignJWT } from 'jose';
import {
  preflight,
  makeJwks,
  verifyWithJwks,
  verifyWithGetUser,
  verifyAuto,
  hasRecentTotp,
  AuthError,
} from './verify.mjs';

const PUBLISHABLE = 'sb_publishable_TEST_ONLY'; // dummy test value (L-7)
const USER = '5b0c3f0e-1d2a-4c3b-9e4f-0a1b2c3d4e5f';
const NOW = Math.floor(Date.now() / 1000);

let server, url, jwks;
let es, rs, attacker, rotated;
const served = { keys: [] };
const liveSessions = new Set(); // what the Auth server still has in auth.sessions
let jwksHits = 0;

async function keyFor(alg, kid) {
  const kp = await generateKeyPair(alg, { extractable: true });
  const pub = { ...(await exportJWK(kp.publicKey)), kid, alg, use: 'sig' };
  return { ...kp, pub, kid, alg };
}

function sign(key, claims = {}, header = {}) {
  const sessionId = claims.session_id ?? randomUUID();
  return new SignJWT({ role: 'authenticated', aal: 'aal1', session_id: sessionId, ...claims })
    .setProtectedHeader({ alg: key.alg, kid: key.kid, typ: 'JWT', ...header })
    .setIssuer(claims.iss ?? `${url}/auth/v1`)
    .setAudience(claims.aud ?? 'authenticated')
    .setSubject(claims.sub ?? USER)
    .setIssuedAt(NOW - 60)
    .setExpirationTime(claims.exp ?? NOW + 3600)
    .sign(key.privateKey);
}

const bearer = (t) => `Bearer ${t}`;
const rejects = (p, reason) =>
  assert.rejects(p, (e) => e instanceof AuthError && (reason ? e.reason === reason : true));

before(async () => {
  es = await keyFor('ES256', 'es-1');
  rs = await keyFor('RS256', 'rs-1');
  attacker = await keyFor('ES256', 'es-1'); // same kid, different key
  rotated = await keyFor('ES256', 'es-2');
  // A symmetric key in the set must never be used for ES/RS tokens.
  served.keys = [es.pub, rs.pub, { kty: 'oct', kid: 'legacy', k: 'c2VjcmV0', alg: 'HS256' }];

  server = createServer((req, res) => {
    if (req.url === '/auth/v1/.well-known/jwks.json') {
      jwksHits++;
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify(served));
    }
    if (req.url === '/auth/v1/user') {
      // Models the Auth server: user must exist and session_id must still be in auth.sessions.
      const tok = (req.headers.authorization ?? '').replace(/^Bearer /, '');
      const payload = JSON.parse(Buffer.from(tok.split('.')[1] ?? '', 'base64url').toString() || '{}');
      if (req.headers.apikey !== PUBLISHABLE) return res.writeHead(401).end('{}');
      if (!liveSessions.has(payload.session_id)) {
        res.writeHead(403, { 'content-type': 'application/json' });
        return res.end(JSON.stringify({ code: 403, error_code: 'session_not_found' }));
      }
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ id: payload.sub }));
    }
    res.writeHead(404).end();
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  url = `http://127.0.0.1:${server.address().port}`;
  jwks = makeJwks(url);
});
after(() => server.close());

const opts = () => ({ supabaseUrl: url, jwks });

test('valid ES256 token → userId and aal1', async () => {
  const user = await verifyWithJwks(bearer(await sign(es)), opts());
  assert.equal(user.userId, USER);
  assert.equal(user.aal, 'aal1');
});

test('valid RS256 token with aal2 → aal2', async () => {
  const user = await verifyWithJwks(bearer(await sign(rs, { aal: 'aal2' })), opts());
  assert.equal(user.aal, 'aal2');
});

test('missing aal claim is treated as aal1', async () => {
  const t = await new SignJWT({ role: 'authenticated' })
    .setProtectedHeader({ alg: 'ES256', kid: 'es-1' })
    .setIssuer(`${url}/auth/v1`).setAudience('authenticated').setSubject(USER)
    .setExpirationTime(NOW + 600).sign(es.privateKey);
  assert.equal((await verifyWithJwks(bearer(t), opts())).aal, 'aal1');
});

test('expired token → 401', async () => {
  await rejects(verifyWithJwks(bearer(await sign(es, { exp: NOW - 60 })), opts()), 'ERR_JWT_EXPIRED');
});

test('wrong iss → 401', async () => {
  await rejects(verifyWithJwks(bearer(await sign(es, { iss: 'https://evil.example/auth/v1' })), opts()), 'ERR_JWT_CLAIM_VALIDATION_FAILED');
});

test('wrong aud (anon) → 401', async () => {
  await rejects(verifyWithJwks(bearer(await sign(es, { aud: 'anon' })), opts()), 'ERR_JWT_CLAIM_VALIDATION_FAILED');
});

test('role claim service_role or anon → 401 even with a good signature', async () => {
  await rejects(verifyWithJwks(bearer(await sign(es, { role: 'service_role' })), opts()), 'bad_role_claim');
  await rejects(verifyWithJwks(bearer(await sign(es, { role: 'anon' })), opts()), 'bad_role_claim');
});

test('sub that is not a UUID → 401', async () => {
  await rejects(verifyWithJwks(bearer(await sign(es, { sub: 'admin' })), opts()), 'bad_sub');
});

function hs256(claims) {
  const h = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const p = Buffer.from(JSON.stringify({ sub: USER, role: 'authenticated', aud: 'authenticated', iss: `${url}/auth/v1`, exp: NOW + 600, ...claims })).toString('base64url');
  const s = createHmac('sha256', 'not-the-real-secret').update(`${h}.${p}`).digest('base64url');
  return `${h}.${p}.${s}`;
}

test('jwks mode: HS256 token is refused before any network call', async () => {
  const hits = jwksHits;
  await rejects(verifyWithJwks(bearer(hs256()), opts()), 'alg_not_allowed');
  assert.equal(jwksHits, hits);
});

test('auto mode: HS256 token goes to getUser (legacy-secret project), never verified locally', async () => {
  const sid = randomUUID();
  liveSessions.add(sid);
  const u = await verifyAuto(bearer(hs256({ session_id: sid })), { supabaseUrl: url, jwks, publishableKey: PUBLISHABLE });
  assert.equal(u.userId, USER);
  liveSessions.delete(sid);
  await rejects(verifyAuto(bearer(hs256({ session_id: sid })), { supabaseUrl: url, jwks, publishableKey: PUBLISHABLE }), 'getuser_403');
});

test('auto mode: ES256 token is verified locally without calling getUser', async () => {
  const u = await verifyAuto(bearer(await sign(es)), {
    supabaseUrl: url, jwks, publishableKey: PUBLISHABLE,
    fetchImpl: () => { throw new Error('getUser must not be called'); },
  });
  assert.equal(u.userId, USER);
});

test('expiry within the 30 s skew is accepted, beyond it refused', async () => {
  assert.equal((await verifyWithJwks(bearer(await sign(es, { exp: NOW - 20 })), opts())).userId, USER);
  await rejects(verifyWithJwks(bearer(await sign(es, { exp: NOW - 40 })), opts()), 'ERR_JWT_EXPIRED');
});

test('alg none → 401', async () => {
  const h = Buffer.from(JSON.stringify({ alg: 'none' })).toString('base64url');
  const p = Buffer.from(JSON.stringify({ sub: USER })).toString('base64url');
  await rejects(verifyWithJwks(bearer(`${h}.${p}.x`), opts()), 'alg_not_allowed');
});

test('token signed by an attacker key with a known kid → 401', async () => {
  await rejects(verifyWithJwks(bearer(await sign(attacker)), opts()), 'ERR_JWS_SIGNATURE_VERIFICATION_FAILED');
});

test('jku / jwk headers pointing at attacker keys are ignored', async () => {
  const t = await sign(attacker, {}, { jwk: attacker.pub, jku: 'https://evil.example/jwks.json' });
  await rejects(verifyWithJwks(bearer(t), opts()));
});

test('unknown kid → 401 (one refetch, then cooldown)', async () => {
  await rejects(verifyWithJwks(bearer(await sign(rotated)), opts()), 'ERR_JWKS_NO_MATCHING_KEY');
});

test('rotated key appears in JWKS → a fresh instance accepts it', async () => {
  served.keys = [...served.keys, rotated.pub];
  const user = await verifyWithJwks(bearer(await sign(rotated)), { supabaseUrl: url, jwks: makeJwks(url) });
  assert.equal(user.userId, USER);
});

test('missing or malformed Authorization header → 401 with no network', async () => {
  assert.throws(() => preflight(undefined), AuthError);
  assert.throws(() => preflight('Basic abc'), AuthError);
  assert.throws(() => preflight('Bearer a.b'), AuthError);
  assert.throws(() => preflight(`Bearer ${PUBLISHABLE}`), AuthError); // publishable key as bearer
  assert.throws(() => preflight(`Bearer ${'a'.repeat(9000)}.b.c`), AuthError); // > 8 KB
});

test('getUser mode: live session → ok; signed-out session → 403 session_not_found → 401', async () => {
  const sid = randomUUID();
  liveSessions.add(sid);
  const t = await sign(es, { session_id: sid });
  const u = await verifyWithGetUser(bearer(t), { supabaseUrl: url, publishableKey: PUBLISHABLE });
  assert.equal(u.userId, USER);
  liveSessions.delete(sid); // signOut() deletes the session row
  // JWKS still accepts it (signature and exp are fine) ...
  assert.equal((await verifyWithJwks(bearer(t), opts())).userId, USER);
  // ... getUser does not.
  await rejects(verifyWithGetUser(bearer(t), { supabaseUrl: url, publishableKey: PUBLISHABLE }), 'getuser_403');
});

test('getUser mode: Supabase unreachable → 503, not 401', async () => {
  const t = await sign(es);
  await assert.rejects(
    verifyWithGetUser(bearer(t), { supabaseUrl: 'http://127.0.0.1:1', publishableKey: PUBLISHABLE }),
    (e) => e.status === 503,
  );
});

test('step-up: latest amr entry totp within 10 min passes', () => {
  const amr = [
    { method: 'totp', timestamp: NOW - 120 },
    { method: 'password', timestamp: NOW - 3000 },
  ];
  assert.equal(hasRecentTotp(amr, { nowSec: NOW }), true);
});

test('step-up: totp older than 10 min fails', () => {
  assert.equal(hasRecentTotp([{ method: 'totp', timestamp: NOW - 601 }], { nowSec: NOW }), false);
});

test('step-up: a newer non-totp entry does not hide a fresh totp (docs/13 rule: newest totp entry)', () => {
  const amr = [
    { method: 'password', timestamp: NOW - 10 },
    { method: 'totp', timestamp: NOW - 60 },
  ];
  assert.equal(hasRecentTotp(amr, { nowSec: NOW }), true);
});

test('step-up: password-only session (aal1 shape) fails', () => {
  assert.equal(hasRecentTotp([{ method: 'password', timestamp: NOW - 5 }], { nowSec: NOW }), false);
});

test('step-up: order in the array does not matter', () => {
  const amr = [
    { method: 'password', timestamp: NOW - 3000 },
    { method: 'totp', timestamp: NOW - 30 },
  ];
  assert.equal(hasRecentTotp(amr, { nowSec: NOW }), true);
});

test('step-up: missing amr, empty amr or string-format amr fails closed', () => {
  assert.equal(hasRecentTotp(undefined, { nowSec: NOW }), false);
  assert.equal(hasRecentTotp([], { nowSec: NOW }), false);
  assert.equal(hasRecentTotp(['totp', 'password'], { nowSec: NOW }), false);
});

test('step-up: a timestamp in the future beyond skew fails', () => {
  assert.equal(hasRecentTotp([{ method: 'totp', timestamp: NOW + 120 }], { nowSec: NOW }), false);
});
