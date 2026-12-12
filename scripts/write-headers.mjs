// Writes dist/_headers with the Content-Security-Policy (L-8).
// The Supabase origin comes from VITE_SUPABASE_URL (process env first, then Vite's .env files),
// so local mocks (http://localhost:54321) and production (the project URL) each get the right policy.
// Run after `vite build`. Other security headers live in netlify.toml (no duplicate CSP there).
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadEnv } from 'vite';

const root = resolve(import.meta.dirname, '..');
const dist = resolve(root, 'dist');

export function supabaseOrigin(value) {
  if (!value) throw new Error('VITE_SUPABASE_URL is not set (set it in the Netlify env vars or .env.local)');
  let u;
  try { u = new URL(value); } catch { throw new Error('VITE_SUPABASE_URL is not a valid URL'); }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('VITE_SUPABASE_URL must be http(s)');
  if (u.protocol === 'http:' && !['localhost', '127.0.0.1'].includes(u.hostname)) {
    throw new Error('VITE_SUPABASE_URL may use http only for localhost mocks');
  }
  return u.origin; // scheme + host + port, no path
}

export function buildCsp(origin) {
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self' data:",
    "font-src 'self'",
    `connect-src 'self' ${origin}`,
    "manifest-src 'self'",
    "worker-src 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "base-uri 'none'",
    "form-action 'self'",
  ].join('; ');
}

export function buildHeadersFile(csp) {
  return `/*
  Content-Security-Policy: ${csp}

/assets/*
  Cache-Control: public, max-age=31536000, immutable
`;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const fileEnv = loadEnv(process.env.VITE_MODE || 'production', root, 'VITE_');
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
