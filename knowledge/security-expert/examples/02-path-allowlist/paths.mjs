// Path allow-list / deny-list validator for Console proposals.
// Run at proposal time AND again at approve time, server-side. Never trust the model or client.
// Policy source: docs/07-agent-console-security.md section 4 (+ additions marked NEW).
import { createHash } from 'node:crypto';

export const ALLOW = ['data/rules/**', 'src/**', 'public/**', 'docs/**', 'tests/**'];
export const DENY = [
  '.github/**', '.claude/**', 'netlify.toml', 'netlify/**', 'scripts/**',
  'package.json', 'package-lock.json', '**/.env*', '**/*.pem', '**/*.key', 'public/sw.js',
  // NEW (proposed, see docs/05): Netlify reads _headers/_redirects from the publish dir [verify],
  // which could weaken CSP or add proxy rewrites; any .git segment; nested package manifests.
  'public/_headers', 'public/_redirects', '**/.git/**', '**/.git', '**/package.json',
];

export const LIMITS = { maxFiles: 10, maxFileBytes: 200 * 1024, maxTotalBytes: 500 * 1024, maxPathLen: 200 };
const SAFE_CHARS = /^[A-Za-z0-9._/-]+$/;   // ASCII only: no %, \, :, space, NUL, Unicode look-alikes
const ALLOWED_MODE = '100644';             // regular non-executable file; no 120000 symlink, 160000 submodule, 100755

// Minimal glob: "**" = any number of segments (incl. zero), "*" = within one segment.
function globToRegExp(glob) {
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*' && glob[i + 1] === '*') {
      // "**/" -> zero or more whole segments; trailing "/**" -> one or more segments
      if (glob[i + 2] === '/') { re += '(?:[^/]+/)*'; i += 2; } else { re += '.+'; i += 1; }
    } else if (c === '*') re += '[^/]*';
    else re += c.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${re}$`, 'i'); // case-insensitive: conservative on macOS/Windows checkouts
}
const ALLOW_RE = ALLOW.map(globToRegExp);
const DENY_RE = DENY.map(globToRegExp);

// Returns { ok: true, path } or { ok: false, reason }. Reason is for the audit log, not the model.
export function checkPath(input) {
  if (typeof input !== 'string') return { ok: false, reason: 'not-a-string' };
  if (input.length === 0 || input.length > LIMITS.maxPathLen) return { ok: false, reason: 'length' };
  // Reject, never "clean": no decoding, no stripping. Anything outside the charset fails here,
  // which covers %2e%2e, %2f, backslashes, NUL, CR/LF, ':' (NTFS streams), spaces, Unicode.
  if (!SAFE_CHARS.test(input)) return { ok: false, reason: 'charset' };
  if (input.startsWith('/')) return { ok: false, reason: 'absolute' };
  if (input.startsWith('-')) return { ok: false, reason: 'leading-dash' };
  const segs = input.split('/');
  for (const s of segs) {
    if (s === '') return { ok: false, reason: 'empty-segment' };          // '//' or trailing '/'
    if (s === '.' || s === '..') return { ok: false, reason: 'dot-segment' };
    if (s.endsWith('.')) return { ok: false, reason: 'trailing-dot' };    // Windows strips it
    if (s.startsWith('-')) return { ok: false, reason: 'leading-dash' };
  }
  // Path is already canonical: no '.', '..', or '//' remain, so string match == path match.
  if (DENY_RE.some((r) => r.test(input))) return { ok: false, reason: 'denied' }; // deny wins
  if (!ALLOW_RE.some((r) => r.test(input))) return { ok: false, reason: 'not-allowed' };
  return { ok: true, path: input };
}

const isUtf8Text = (buf) => {
  try { new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return false; }
  return !buf.includes(0); // NUL byte => treat as binary
};

// files: [{ path, mode?, content: string|null }]  (content null = delete)
export function checkProposal(files) {
  const errors = [];
  if (!Array.isArray(files) || files.length === 0) return { ok: false, errors: ['no-files'] };
  if (files.length > LIMITS.maxFiles) return { ok: false, errors: ['too-many-files'] };
  const seen = new Set();
  let total = 0;
  for (const f of files) {
    const r = checkPath(f?.path);
    if (!r.ok) { errors.push(`${String(f?.path).slice(0, 80)}: ${r.reason}`); continue; }
    const key = f.path.toLowerCase();
    if (seen.has(key)) { errors.push(`${f.path}: duplicate`); continue; }  // incl. case-only twins
    seen.add(key);
    if ((f.mode ?? ALLOWED_MODE) !== ALLOWED_MODE) { errors.push(`${f.path}: mode`); continue; }
    if (f.content === null) continue; // deletion: path rules above still apply
    if (typeof f.content !== 'string') { errors.push(`${f.path}: content-type`); continue; }
    const buf = Buffer.from(f.content, 'utf8');
    if (!isUtf8Text(buf)) { errors.push(`${f.path}: binary`); continue; }
    if (buf.length > LIMITS.maxFileBytes) { errors.push(`${f.path}: file-too-large`); continue; }
    total += buf.length;
    if (f.path.toLowerCase().endsWith('.json')) {
      try { JSON.parse(f.content); } catch { errors.push(`${f.path}: invalid-json`); }
    }
  }
  if (total > LIMITS.maxTotalBytes) errors.push('total-too-large');
  return errors.length ? { ok: false, errors } : { ok: true };
}

// Canonical hash of what the human saw. Approve must send it back; server recomputes from storage.
export function contentHash(files) {
  const canon = [...files]
    .map((f) => ({ path: f.path, mode: f.mode ?? ALLOWED_MODE, content: f.content }))
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return 'sha256:' + createHash('sha256').update(JSON.stringify(canon)).digest('hex');
}

// Red flags that force security review / second confirmation (docs/07 section 7). Not a control alone.
const RED_FLAGS = [
  [/<script[^>]+src\s*=\s*["']?(?:https?:)?\/\//i, 'external-script'],
  [/\beval\s*\(|new\s+Function\s*\(/, 'eval'],
  [/fetch\s*\(\s*["'`]https?:\/\//i, 'foreign-fetch'],
  [/serviceWorker\s*\.\s*register|importScripts\s*\(/, 'service-worker'],
  [/sk-ant-[A-Za-z0-9_-]{10,}|github_pat_[A-Za-z0-9_]{20,}|ghp_[A-Za-z0-9]{20,}/, 'secret-pattern'],
  [/[A-Za-z0-9+/]{400,}={0,2}/, 'base64-blob'],
  [/<meta[^>]+http-equiv\s*=\s*["']?content-security-policy/i, 'csp-meta'],
];
export function redFlags(files) {
  const out = [];
  for (const f of files) {
    if (typeof f.content !== 'string') continue;
    for (const [re, name] of RED_FLAGS) if (re.test(f.content)) out.push(`${f.path}: ${name}`);
  }
  return out;
}
