// CSRF / Origin gate for state-changing requests, and a fixed-window rate limiter.
// The store interface mirrors the parts of @netlify/blobs we rely on (v11 type defs):
//   getWithMetadata(key, {type:'json'}) -> {data, etag} | null
//   setJSON(key, value, {onlyIfNew:true} | {onlyIfMatch: etag}) -> {modified, etag?}
// Production: getStore({ name: 'ratelimit', consistency: 'strong' }).

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

// siteOrigin comes from server config (Netlify sets process.env.URL), never from Host/X-Forwarded-Host.
export function checkStateChanging(req, siteOrigin) {
  const expected = new URL(siteOrigin).origin; // normalizes, drops path/trailing slash
  if (req.method !== 'POST') return deny('method');
  const ct = (req.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (ct !== 'application/json') return deny('content-type'); // blocks form/text-plain "simple" requests
  const site = req.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin') return deny('sec-fetch-site'); // same-site siblings not trusted
  const origin = req.headers.get('origin');
  // Missing Origin or "null" is not evidence of same-origin: fail closed.
  if (!origin || origin === 'null') return deny('origin-missing');
  if (origin !== expected) return deny('origin-mismatch'); // exact match, no prefix/suffix tricks
  return { ok: true };
}

function deny(reason) {
  return {
    ok: false, reason,
    response: new Response(JSON.stringify({ error: 'forbidden' }), {
      status: 403, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
    }),
  };
}

// In-memory stand-in for a strong-consistency Blobs store with conditional writes.
export class MemoryStore {
  #m = new Map(); #n = 0;
  async getWithMetadata(key) {
    const e = this.#m.get(key);
    return e ? { data: structuredClone(e.data), etag: e.etag } : null;
  }
  async setJSON(key, value, opts = {}) {
    await new Promise((r) => setImmediate(r)); // yield, so concurrent callers interleave like real I/O
    const cur = this.#m.get(key);
    if (opts.onlyIfNew && cur) return { modified: false };
    if (opts.onlyIfMatch && (!cur || cur.etag !== opts.onlyIfMatch)) return { modified: false };
    const etag = `"${++this.#n}"`;
    this.#m.set(key, { data: structuredClone(value), etag });
    return { modified: true, etag };
  }
}

// Fixed window: key rl:<kind>:<subject>:<windowStart>. Compare-and-swap so concurrent
// requests cannot both read N and both write N+1 (a plain read-modify-write would let a flood through).
export async function hit(store, { kind, subject, limit, windowS, now = Date.now(), maxRetries = 8 }) {
  const windowMs = windowS * 1000;
  const start = Math.floor(now / windowMs) * windowMs;
  const key = `rl:${kind}:${subject}:${start}`;
  const retryAfter = Math.max(1, Math.ceil((start + windowMs - now) / 1000));
  for (let i = 0; i < maxRetries; i++) {
    const cur = await store.getWithMetadata(key, { type: 'json' });
    const count = cur?.data?.count ?? 0;
    if (count >= limit) return { allowed: false, count, retryAfter };
    const res = cur
      ? await store.setJSON(key, { count: count + 1 }, { onlyIfMatch: cur.etag })
      : await store.setJSON(key, { count: 1 }, { onlyIfNew: true });
    if (res.modified) return { allowed: true, count: count + 1, retryAfter };
  }
  // Store contention or failure: fail closed for security limits.
  return { allowed: false, count: NaN, retryAfter };
}

export function tooMany(retryAfter) {
  return new Response(JSON.stringify({ error: 'rate_limited' }), {
    status: 429, headers: { 'retry-after': String(retryAfter), 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
}

// Subject for per-IP limits. On Netlify, use the platform-provided client IP (context.ip) [verify];
// never the first value of a client-supplied X-Forwarded-For.
export const LIMITS = {
  login: { limit: 5, windowS: 15 * 60 },
  chat: { limit: 30, windowS: 3600 },
  jobs: { limit: 10, windowS: 3600 },
  approve: { limit: 10, windowS: 3600 },
};
