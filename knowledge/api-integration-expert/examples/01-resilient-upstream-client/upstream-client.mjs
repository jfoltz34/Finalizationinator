// Resilient upstream GET client: timeout, one retry (429/5xx/network) honouring Retry-After, cache with fetchedAt/source.
// Node 22, no dependencies. Mirrors skill http-integration-patterns.

export class UpstreamError extends Error {
  constructor(kind, message, { status, requestId } = {}) {
    super(message);
    this.name = 'UpstreamError';
    this.kind = kind; // 'timeout' | 'unavailable' | 'rejected' | 'format'
    this.status = status;
    this.requestId = requestId;
  }
}

/** Cache key: normalized URL with secrets removed and params sorted. */
export function cacheKey(url) {
  const u = new URL(url);
  u.searchParams.delete('api_key');
  u.searchParams.sort();
  u.hash = '';
  return u.toString();
}

/** Retry-After is delay-seconds or an HTTP-date (MDN). Returns ms or null. */
export function parseRetryAfter(value, now = Date.now()) {
  if (value == null) return null;
  if (/^\d+$/.test(value.trim())) return Number(value) * 1000;
  const t = Date.parse(value);
  return Number.isNaN(t) ? null : Math.max(0, t - now);
}

export function createClient({
  fetchImpl = fetch,
  timeoutMs = 8000,
  retries = 1, // one retry by default
  baseDelayMs = 300,
  maxDelayMs = 5000, // never sleep past the function's time budget
  cache = new Map(),
  ttlMs = 24 * 3600 * 1000,
  now = () => Date.now(),
  sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
  random = Math.random,
} = {}) {
  async function getJson(url, { headers = {}, source = new URL(url).origin, acceptStatuses = [] } = {}) {
    const key = cacheKey(url);
    const hit = cache.get(key);
    if (hit && now() - Date.parse(hit.fetchedAt) < ttlMs) return { ...hit, fromCache: true };

    const requestId = Math.random().toString(36).slice(2, 10);
    let lastErr;
    for (let attempt = 0; attempt <= retries; attempt++) {
      let waitMs = null;
      try {
        const res = await fetchImpl(url, { headers, signal: AbortSignal.timeout(timeoutMs) });
        if (res.ok || acceptStatuses.includes(res.status)) {
          let data = null;
          if (res.ok) {
            try { data = await res.json(); }
            catch { throw new UpstreamError('format', 'source format changed', { status: 502, requestId }); }
          }
          const entry = { data, status: res.status, fetchedAt: new Date(now()).toISOString(), source };
          cache.set(key, entry);
          return { ...entry, fromCache: false };
        }
        await res.body?.cancel(); // never forward upstream bodies
        if (res.status === 429 || res.status >= 500) {
          lastErr = new UpstreamError('unavailable', 'source unavailable', { status: 502, requestId });
          waitMs = parseRetryAfter(res.headers.get('retry-after'), now());
        } else {
          // other 4xx: our request is wrong; retrying cannot help
          throw new UpstreamError('rejected', 'source rejected the request', { status: 502, requestId });
        }
      } catch (err) {
        if (err instanceof UpstreamError) {
          if (err.kind !== 'unavailable') throw err;
        } else if (err?.name === 'TimeoutError') {
          lastErr = new UpstreamError('timeout', 'source timed out', { status: 502, requestId });
        } else {
          lastErr = new UpstreamError('unavailable', 'source unavailable', { status: 502, requestId });
        }
      }
      if (attempt < retries) {
        const backoff = baseDelayMs * 2 ** attempt * (0.5 + random() * 0.5); // jitter
        await sleep(Math.min(waitMs ?? backoff, maxDelayMs));
      }
    }
    throw lastErr;
  }
  return { getJson, cache };
}
