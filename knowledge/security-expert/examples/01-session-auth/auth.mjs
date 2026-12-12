// Password hashing (scrypt) and HMAC-signed session cookies, Node 22 built-ins only.
// Mirrors docs/07-agent-console-security.md section 1. No secrets in this file:
// SESSION_SECRET and APP_PASSWORD_HASH come from Netlify env vars (Functions scope).
import { scrypt as scryptCb, randomBytes, createHmac, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCb);

// OWASP Password Storage CS minimum for scrypt: N=2^17, r=8, p=1 (128 MiB).
// Node's default maxmem is 32 MiB, so it must be raised or scrypt throws.
export const SCRYPT = { N: 2 ** 17, r: 8, p: 1, keylen: 32, saltlen: 16 };
const maxmemFor = (N, r) => 128 * N * r + 1024 * 1024;

// Stored format (one env var string): scrypt$N$r$p$<salt b64url>$<hash b64url>
export async function hashPassword(password, params = SCRYPT) {
  const salt = randomBytes(params.saltlen);
  const dk = await scrypt(password.normalize('NFC'), salt, params.keylen, {
    N: params.N, r: params.r, p: params.p, maxmem: maxmemFor(params.N, params.r),
  });
  return ['scrypt', params.N, params.r, params.p, salt.toString('base64url'), dk.toString('base64url')].join('$');
}

export async function verifyPassword(password, stored) {
  if (typeof password !== 'string' || typeof stored !== 'string') return false;
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [, N, r, p] = parts.slice(0, 4).map(Number);
  if (![N, r, p].every(Number.isSafeInteger)) return false;
  const salt = Buffer.from(parts[4], 'base64url');
  const expected = Buffer.from(parts[5], 'base64url');
  const dk = await scrypt(password.normalize('NFC'), salt, expected.length, {
    N, r, p, maxmem: maxmemFor(N, r),
  });
  // Same length by construction; timingSafeEqual throws on length mismatch.
  return dk.length === expected.length && timingSafeEqual(dk, expected);
}

// ---- Session cookie: base64url(JSON{sid,iat,exp}) "." base64url(HMAC-SHA256) ----
export const COOKIE_NAME = '__Host-qa_session'; // __Host-: Secure, Path=/, no Domain
export const MAX_AGE_S = 8 * 60 * 60;            // 8 h absolute timeout

function sign(data, secret) {
  return createHmac('sha256', secret).update(data).digest();
}

function assertSecret(secret) {
  // 32 random bytes encoded = 43+ chars. Refuse weak or missing secrets (fail closed).
  if (typeof secret !== 'string' || secret.length < 32) throw new Error('SESSION_SECRET missing or too short');
}

export function issueSession(secret, now = Date.now()) {
  assertSecret(secret);
  const sid = randomBytes(16).toString('base64url'); // 128-bit CSPRNG id
  const payload = { sid, iat: Math.floor(now / 1000), exp: Math.floor(now / 1000) + MAX_AGE_S };
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const value = `${body}.${sign(body, secret).toString('base64url')}`;
  const setCookie = `${COOKIE_NAME}=${value}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${MAX_AGE_S}`;
  return { sid, value, setCookie, payload };
}

export function clearSessionCookie() {
  return `${COOKIE_NAME}=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0`;
}

export function readCookie(header, name = COOKIE_NAME) {
  if (!header) return null;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}

// Returns the payload or null. Never says why (401 with no detail).
// isRevoked(sid) lets logout invalidate a stateless cookie server-side (Blobs key revoked:<sid>).
export async function verifySession(value, secret, { now = Date.now(), isRevoked = async () => false } = {}) {
  assertSecret(secret);
  if (typeof value !== 'string' || value.length > 512) return null;
  const dot = value.indexOf('.');
  if (dot <= 0 || dot !== value.lastIndexOf('.')) return null;
  const body = value.slice(0, dot);
  const mac = Buffer.from(value.slice(dot + 1), 'base64url');
  const expected = sign(body, secret);
  if (mac.length !== expected.length || !timingSafeEqual(mac, expected)) return null;
  let payload;
  try { payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')); } catch { return null; }
  if (!payload || typeof payload.sid !== 'string' || !Number.isSafeInteger(payload.exp)) return null;
  const nowS = Math.floor(now / 1000);
  if (payload.exp <= nowS) return null;                    // expired
  if (payload.exp - payload.iat > MAX_AGE_S) return null;  // no over-long tokens
  if (await isRevoked(payload.sid)) return null;           // logged out
  return payload;
}

// Gate used first in every /api/agents|jobs|proposals|audit function.
export async function requireSession(req, env, opts = {}) {
  const payload = await verifySession(readCookie(req.headers.get('cookie')), env.SESSION_SECRET, opts);
  if (!payload) {
    return { ok: false, response: new Response('Unauthorized', { status: 401, headers: { 'Cache-Control': 'no-store' } }) };
  }
  return { ok: true, session: payload };
}
