// Bundle and secret scan (docs/10 section 5, docs/07 SEC-ENV-05). Run after `vite build` + write-headers.
// Fails (exit 1) when dist/ contains a secret-looking string, a forbidden name, a JWT-shaped string,
// or the value of any secret-named env var. Only the VITE_ Supabase URL and publishable key are allowed.
// Prints file names and rule names only, never matched values.
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { loadEnv } from 'vite';
import { supabaseOrigin } from './write-headers.mjs';

const root = resolve(import.meta.dirname, '..');
const dist = join(root, 'dist');

export const FORBIDDEN_STRINGS = [
  'sb_secret_', 'service_role', 'SERVICE_ROLE', 'SUPABASE_SECRET', 'SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_JWT_SECRET',
  'JWT_SECRET', 'APP_PASSWORD_HASH', 'SESSION_SECRET', 'ANTHROPIC_API_KEY', 'GITHUB_TOKEN',
  'sk-ant-', 'github_pat_', 'ghp_',
];
const JWT_SHAPE = /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\./;
// Env names whose VALUES must never appear in dist/ (the two public Supabase values are exempt).
const SECRET_NAME = /(SECRET|TOKEN|PASSWORD|PASSWD|API_KEY|PRIVATE_KEY|HASH|_KEY)$/i;
const PUBLIC_NAMES = new Set(['VITE_SUPABASE_URL', 'VITE_SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_URL', 'SUPABASE_PUBLISHABLE_KEY']);
const MIN_VALUE_LEN = 12;
// Only an actual import of the mocks is a problem; a path string (e.g. an allow-list entry) is not.
export const MOCK_IMPORT = /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)["'`][^"'`\n]*tests\/mocks/;
// Guard code that *rejects* secret keys is legitimate: supabase-js classifies keys with
// startsWith("sb_secret_"), and our client refuses a key matching /^sb_secret_/ or /service_role/.
// Only these exact guard shapes are removed before scanning; a key literal (sb_secret_<chars>) still fails.
const BENIGN_GUARDS = [
  /startsWith\(\s*[`'"]sb_secret_[`'"]\s*\)/g,
  /\/\^?sb_secret_\//g,
  /\/service_role\//g,
];

function* walk(dir) {
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) yield* walk(p);
    else yield p;
  }
}

// The two public values are exempt from the scan, so they are validated BEFORE they are trusted:
// a secret put in the wrong variable must not be whitelisted.
export function validatePublicValues(env, context = env.CONTEXT) {
  const problems = [];
  for (const name of ['VITE_SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_PUBLISHABLE_KEY']) {
    const v = env[name];
    if (v === undefined || v === '') continue;
    if (!/^sb_publishable_[A-Za-z0-9_-]{4,}$/.test(v)) problems.push(`${name} is not a publishable key (must start with sb_publishable_; no secret keys or legacy JWT keys)`);
  }
  for (const name of ['VITE_SUPABASE_URL', 'SUPABASE_URL']) {
    const v = env[name];
    if (v === undefined || v === '') continue;
    try { supabaseOrigin(v, context); } catch (e) { problems.push(`${name} invalid: ${e.message.replace(/^VITE_SUPABASE_URL/, name)}`); }
  }
  return problems;
}

export function scan(files, env, allowed = []) {
  const problems = [];
  const secretValues = Object.entries(env)
    .filter(([k, v]) => SECRET_NAME.test(k) && !PUBLIC_NAMES.has(k) && typeof v === 'string' && v.length >= MIN_VALUE_LEN)
    .map(([k, v]) => [k, v]);
  for (const [file, raw] of files) {
    let text = raw;
    for (const a of allowed) if (a) text = text.split(a).join(''); // drop the allowed public values first
    for (const g of BENIGN_GUARDS) text = text.replace(g, '');
    for (const s of FORBIDDEN_STRINGS) if (text.includes(s)) problems.push(`${file}: forbidden string "${s}"`);
    if (JWT_SHAPE.test(text)) problems.push(`${file}: JWT-shaped string`);
    for (const [k, v] of secretValues) if (text.includes(v)) problems.push(`${file}: value of env var ${k}`);
    if (file.endsWith('_headers') || file === '_headers') {
      const n = (raw.match(/^\s*Content-Security-Policy:/gim) || []).length;
      if (n !== 1) problems.push(`${file}: expected exactly one Content-Security-Policy, found ${n}`);
    }
  }
  return problems;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  if (!existsSync(dist)) { console.error('[scan-dist] dist/ not found. Run `npm run build` first.'); process.exit(1); }
  const mode = process.env.VITE_MODE || 'production';
  const env = { ...loadEnv(mode, root, ''), ...process.env };
  const bad = validatePublicValues(env);
  if (bad.length) { console.error(`[scan-dist] FAILED:\n  ${bad.join('\n  ')}`); process.exit(1); }
  const allowed = [env.VITE_SUPABASE_PUBLISHABLE_KEY, env.VITE_SUPABASE_URL].filter((v) => v && v.length >= 8);
  const files = [];
  for (const p of walk(dist)) files.push([relative(dist, p), readFileSync(p, 'latin1')]);
  const problems = scan(files, env, allowed);
  // Source-side rule: nothing shipped may import the test mocks.
  for (const dir of ['src', 'netlify']) {
    const d = join(root, dir);
    if (!existsSync(d)) continue;
    for (const p of walk(d)) {
      if (/node_modules|_generated/.test(p) || !/\.(m?[jt]s|mts)$/.test(p)) continue;
      if (MOCK_IMPORT.test(readFileSync(p, 'utf8'))) problems.push(`${relative(root, p)}: imports tests/mocks`);
    }
  }
  if (problems.length) {
    console.error(`[scan-dist] FAILED (${problems.length}):\n  ${problems.join('\n  ')}`);
    process.exit(1);
  }
  console.log(`[scan-dist] ok: ${files.length} files in dist/ scanned, no secrets found`);
}
