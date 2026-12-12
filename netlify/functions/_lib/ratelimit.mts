// Fixed-window rate limits in Blobs (docs/13 §2.6, docs/07 §6). Key: ratelimit store, <ctx>/<bucket>/<subject>/<window start s>.
// Counters use conditional writes (onlyIfNew / onlyIfMatch) as compare-and-swap; on the local Blobs server
// these were not proven atomic under concurrency, so treat counts as best effort [verify on the live service].
// Fail mode: CLOSED. If the counter can't be read or written, the request is refused (500 internal).
import { HttpError } from "./auth.mts";
import { ctxKey, stateStore } from "./blobs.mts";
import { tryAudit } from "./audit.mts";

export const BUCKETS = Object.freeze({
  read: { limit: 600, windowS: 3600 },
  chat: { limit: 30, windowS: 3600 },
  job_create: { limit: 10, windowS: 3600 },
  job_step: { limit: 240, windowS: 3600 },
  approve: { limit: 10, windowS: 3600 },
  reject: { limit: 30, windowS: 3600 },
  auth_fail: { limit: 60, windowS: 600 }, // per IP
});
export type Bucket = keyof typeof BUCKETS;

const SUBJECT_RE = /^[A-Za-z0-9:._-]{1,64}$/;

function subjectPart(subject: string): string {
  // user ids are UUIDs; IPs may contain ":" (IPv6). Anything else is hashed into a safe token.
  return SUBJECT_RE.test(subject) ? subject : "h-" + Buffer.from(subject).toString("base64url").slice(0, 48);
}

function windowOf(bucket: Bucket, now: number) {
  const { windowS } = BUCKETS[bucket];
  const start = Math.floor(now / 1000 / windowS) * windowS;
  return { start, retryAfter: Math.max(1, start + windowS - Math.floor(now / 1000)) };
}

/** Reads the count without changing it. */
export async function peek(bucket: Bucket, subject: string, now = Date.now()): Promise<{ count: number; retryAfter: number }> {
  const { start, retryAfter } = windowOf(bucket, now);
  try {
    const v = await stateStore("ratelimit").get(ctxKey(bucket, subjectPart(subject), String(start)), { type: "json" });
    return { count: typeof v?.count === "number" ? v.count : 0, retryAfter };
  } catch { throw new HttpError(500, "internal"); }
}

/** Increments the counter; returns the new count. Up to 5 CAS attempts. */
export async function increment(bucket: Bucket, subject: string, now = Date.now()): Promise<{ count: number; retryAfter: number }> {
  const { start, retryAfter } = windowOf(bucket, now);
  const store = stateStore("ratelimit");
  const key = ctxKey(bucket, subjectPart(subject), String(start));
  try {
    for (let i = 0; i < 5; i++) {
      const cur = await store.getWithMetadata(key, { type: "json" });
      const count = (typeof cur?.data?.count === "number" ? cur.data.count : 0) + 1;
      const res = cur?.etag
        ? await store.setJSON(key, { count }, { onlyIfMatch: cur.etag })
        : await store.setJSON(key, { count }, { onlyIfNew: true });
      if (res.modified) return { count, retryAfter };
    }
  } catch { throw new HttpError(500, "internal"); }
  throw new HttpError(500, "internal");
}

/**
 * Counts one request and throws 429 rate_limited (Retry-After) once the bucket is over its limit.
 * The request that would exceed the limit is refused and the window's remaining seconds are returned.
 */
export async function enforce(bucket: Bucket, subject: string, requestId: string, actor: { userId: string; role: string | null; aal: string | null } | null = null): Promise<void> {
  const { count, retryAfter } = await increment(bucket, subject);
  if (count > BUCKETS[bucket].limit) {
    await tryAudit({ type: "ratelimit.hit", outcome: "denied", code: "rate_limited", requestId, actor });
    throw new HttpError(429, "rate_limited", { "Retry-After": String(retryAfter) });
  }
}

/** auth_fail (per IP): call BEFORE any token work. 429 if this IP already ended in 401 too often. */
export async function checkAuthFailIp(ip: string | undefined, requestId: string): Promise<void> {
  if (!ip) return;
  const { count, retryAfter } = await peek("auth_fail", ip);
  if (count >= BUCKETS.auth_fail.limit) {
    await tryAudit({ type: "ratelimit.hit", outcome: "denied", code: "rate_limited", requestId });
    throw new HttpError(429, "rate_limited", { "Retry-After": String(retryAfter) });
  }
}

/** auth_fail: call when a request ends in 401. Best effort (never masks the 401). */
export async function noteAuthFail(ip: string | undefined): Promise<void> {
  if (!ip) return;
  try { await increment("auth_fail", ip); } catch { /* best effort */ }
}
