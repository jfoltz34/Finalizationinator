// Writes dist/_headers with the Content-Security-Policy (L-8).
// The Supabase origin comes from VITE_SUPABASE_URL (process env first, then Vite's .env files),
// so local mocks (http://localhost:54321) and production (the project URL) each get the right policy.
// Also writes the other security headers (docs/07 SEC-HDR-02) and fails the build if a forbidden env name is set.
// Run after `vite build`. /sw.js and the manifest MIME type live in netlify.toml (no duplicate headers there).
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadEnv } from 'vite';

const root = resolve(import.meta.dirname, '..');
const dist = resolve(root, 'dist');

export const PINNED_SUPABASE_ORIGIN = 'https://hifazyjrnbhkchlrzyqq.supabase.co'; // project URL, not secret (B-3)

// docs/07 SEC-ENV-04: in production the origin must be exactly the pinned https project origin.
// Elsewhere https, or http only for loopback mocks.
export function supabaseOrigin(value, context = process.env.CONTEXT) {
  if (!value) throw new Error('VITE_SUPABASE_URL is not set (set it in the Netlify env vars or .env.local)');
  let u;
  try { u = new URL(value); } catch { throw new Error('VITE_SUPABASE_URL is not a valid URL'); }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('VITE_SUPABASE_URL must be http(s)');
  if (u.username || u.password || (u.pathname && u.pathname !== '/') || u.search || u.hash) {
    throw new Error('VITE_SUPABASE_URL must be an origin only (no credentials, path, query or fragment)');
  }
  if (context === 'production') {
    if (u.origin !== PINNED_SUPABASE_ORIGIN) throw new Error('in production VITE_SUPABASE_URL must be the pinned Supabase project origin');
    return u.origin;
  }
  if (u.protocol === 'http:' && !['localhost', '127.0.0.1'].includes(u.hostname)) {
    throw new Error('VITE_SUPABASE_URL may use http only for localhost mocks');
  }
  return u.origin; // scheme + host + port, no path
}

export function buildCsp(origin) {
  // Exact value of docs/07 SEC-HDR-01.
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self' data:",
    "font-src 'self'",
    `connect-src 'self' ${origin}`,
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    "require-trusted-types-for 'script'",
  ].join('; ');
}

// docs/07 SEC-HDR-02. HSTS without `preload`. /sw.js and the manifest MIME type stay in netlify.toml.
export const OTHER_HEADERS = [
  ['X-Content-Type-Options', 'nosniff'],
  ['Referrer-Policy', 'same-origin'],
  ['Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()'],
  ['Cross-Origin-Opener-Policy', 'same-origin'],
  ['Strict-Transport-Security', 'max-age=63072000; includeSubDomains'],
];

// docs/07 SEC-ENV-05: these names must never be set, in the environment or in any .env file.
export const FORBIDDEN_ENV = [
  'SUPABASE_SECRET_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_JWT_SECRET', 'APP_PASSWORD_HASH', 'SESSION_SECRET',
];

export function forbiddenEnvNames(...envs) {
  const found = new Set();
  for (const env of envs) for (const n of FORBIDDEN_ENV) if (env && n in env) found.add(n);
  return [...found];
}

export function buildHeadersFile(csp) {
  const lines = OTHER_HEADERS.map(([k, v]) => `  ${k}: ${v}`).join('\n');
  return `/*
  Content-Security-Policy: ${csp}
${lines}

/assets/*
  Cache-Control: public, max-age=31536000, immutable
`;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const mode = process.env.VITE_MODE || 'production';
    const bad = forbiddenEnvNames(process.env, loadEnv(mode, root, ''));
    if (bad.length) throw new Error(`forbidden env name(s) set: ${bad.join(', ')} (docs/07 SEC-ENV-05). Remove them; names only are shown.`);
    const fileEnv = loadEnv(mode, root, 'VITE_');
    const url = process.env.VITE_SUPABASE_URL || fileEnv.VITE_SUPABASE_URL;
    const origin = supabaseOrigin(url);
    if (!existsSync(dist)) mkdirSync(dist, { recursive: true });
    writeFileSync(resolve(dist, '_headers'), buildHeadersFile(buildCsp(origin)));
    console.log(`[write-headers] dist/_headers written (connect-src allows ${origin})`);
  } catch (err) {
    console.error(`[write-headers] ${err.message}`);
    process.exit(1);
  }
}
