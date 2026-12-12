// Reference implementation of the token checks in docs/13 §5 and docs/07 SEC-AUTH-01..05,
// small enough to read in one go. The real code is netlify/functions/_lib/auth.mts (B2).
import { createRemoteJWKSet, jwtVerify, decodeProtectedHeader, decodeJwt, errors } from 'jose';

export const ALLOWED_ALGS = ['ES256', 'RS256']; // verified locally against the JWKS
// HS256 passes the shape check only so that `auto` can send it to getUser (docs/07 SEC-AUTH-01).
// We never verify HS256 ourselves: we never hold the JWT secret (ADR-006).
const PREFLIGHT_ALGS = [...ALLOWED_ALGS, 'HS256'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const B64URL = /^[A-Za-z0-9_-]+$/;

export class AuthError extends Error {
  constructor(reason) {
    super('unauthenticated'); // the client only ever sees this
    this.reason = reason; // for server logs; never the token
  }
}

/** Shape checks that need no network: 3 base64url parts, ≤ 8 KB, alg ES256/RS256/HS256, typ JWT or absent. */
export function preflight(authorization) {
  const m = /^Bearer ([^\s]+)$/.exec(authorization ?? '');
  if (!m) throw new AuthError('missing_bearer');
  const token = m[1];
  if (token.length > 8192) throw new AuthError('too_long');
  const parts = token.split('.');
  if (parts.length !== 3 || !parts.every((p) => B64URL.test(p))) throw new AuthError('malformed');
  let header;
  try {
    header = decodeProtectedHeader(token);
  } catch {
    throw new AuthError('bad_header');
  }
  if (!PREFLIGHT_ALGS.includes(header.alg)) throw new AuthError('alg_not_allowed');
  if (header.typ !== undefined && header.typ !== 'JWT') throw new AuthError('bad_typ');
  return { token, header };
}

/** One JWKS per Supabase URL per instance; jose caches keys and refetches on an unknown kid. */
export function makeJwks(supabaseUrl) {
  return createRemoteJWKSet(new URL(`${supabaseUrl}/auth/v1/.well-known/jwks.json`), {
    timeoutDuration: 3000,
    cooldownDuration: 60_000, // at most one refetch per minute on an unknown kid (SEC-AUTH-04)
    cacheMaxAge: 600_000, // ≤ 10 min, Supabase's edge cache time
  });
}

function claimsToUser(payload) {
  if (typeof payload.sub !== 'string' || !UUID.test(payload.sub)) throw new AuthError('bad_sub');
  if (payload.role !== 'authenticated') throw new AuthError('bad_role_claim');
  const aal = payload.aal === 'aal2' ? 'aal2' : 'aal1'; // absent or anything else → aal1
  return { userId: payload.sub, aal, amr: payload.amr, sessionId: payload.session_id };
}

/** JWKS mode. jose ignores jku/jwk/x5u/x5c headers when given a key set, and skips oct keys for ES/RS algs. */
export async function verifyWithJwks(authorization, { supabaseUrl, jwks, now }) {
  const { token, header } = preflight(authorization);
  if (!ALLOWED_ALGS.includes(header.alg)) throw new AuthError('alg_not_allowed'); // HS256 in jwks mode
  try {
    const { payload } = await jwtVerify(token, jwks, {
      algorithms: ALLOWED_ALGS,
      issuer: `${supabaseUrl}/auth/v1`,
      audience: 'authenticated',
      clockTolerance: 30, // docs/13 §5, docs/07 SEC-AUTH-02
      currentDate: now,
    });
    return claimsToUser(payload);
  } catch (e) {
    if (e instanceof AuthError) throw e;
    if (e instanceof errors.JOSEError) throw new AuthError(e.code);
    throw new AuthError('verify_failed');
  }
}

/** getUser mode: ask the Auth server. 200 + matching id is the only success. */
export async function verifyWithGetUser(authorization, { supabaseUrl, publishableKey, fetchImpl = fetch }) {
  const { token } = preflight(authorization);
  let res;
  try {
    res = await fetchImpl(`${supabaseUrl}/auth/v1/user`, {
      headers: { apikey: publishableKey, Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    const err = new Error('auth_unavailable');
    err.status = 503;
    throw err;
  }
  if (res.status !== 200) throw new AuthError(`getuser_${res.status}`);
  const body = await res.json();
  const payload = decodeJwt(token); // the server has just vouched for this token
  if (body.id !== payload.sub) throw new AuthError('sub_mismatch');
  return claimsToUser(payload);
}

/**
 * auto mode (D1): ES256/RS256 tokens are checked locally; anything else that passed the shape
 * check (HS256 from a project still on the legacy secret) is checked by the Auth server.
 * The real helper also falls back to getUser when the JWKS holds no ES256/RS256 key.
 */
export async function verifyAuto(authorization, { supabaseUrl, jwks, publishableKey, fetchImpl }) {
  const { header } = preflight(authorization);
  if (ALLOWED_ALGS.includes(header.alg)) return verifyWithJwks(authorization, { supabaseUrl, jwks });
  return verifyWithGetUser(authorization, { supabaseUrl, publishableKey, fetchImpl });
}

/**
 * Step-up check for Approve (docs/13 §4.9 step 4, docs/07 SEC-APPR-04): the newest amr entry with
 * method "totp" has a timestamp no older than maxAgeSec. The Auth server keeps one amr row per method
 * per session and refreshes the totp row's timestamp on every successful mfa.verify, so re-entering
 * a code in the Approve dialog passes. String-format amr (RFC 8176, only via a custom access token
 * hook) has no timestamps, so it fails closed.
 */
export function hasRecentTotp(amr, { nowSec, maxAgeSec = 600 }) {
  if (!Array.isArray(amr)) return false;
  const totp = amr
    .filter((e) => e && typeof e === 'object' && e.method === 'totp' && Number.isFinite(e.timestamp))
    .sort((a, b) => b.timestamp - a.timestamp)[0];
  if (!totp) return false;
  const age = nowSec - totp.timestamp;
  return age >= -5 && age <= maxAgeSec;
}
