// Fixed-window rate limits in Blobs (docs/13 v2 §2.6, docs/07 §6 SEC-RL-01/-02).
// Store "ratelimit", key ${ctx}:rl:<kind>:<subject>:<windowStart epoch s>, value { count }.
// Counters use conditional writes (onlyIfNew / onlyIfMatch) as compare-and-swap. The local Blobs server did not
// prove these atomic under concurrency, so treat counts as best effort [verify on the live service].
// Fail mode: CLOSED. If a counter can't be read or written, the request is refused (500 internal).
import { HttpError } from "./auth.mts";
import { ctxKey, stateStore } from "./blobs.mts";
import { tryAudit } from "./audit.mts";

export const LIMITS = Object.freeze({
  authfail: { limit: 30, windowS: 600 },   // per IP, any gated route ending in 401 (SEC-RL-01)
  read: { limit: 300, windowS: 3600 },
  chat: { limit: 30, windowS: 3600 },      // SEC-RL-02
  jobs: { limit: 10, windowS: 3600 },
  step: { limit: 240, windowS: 3600 },
  approve: { limit: 10, windowS: 3600 },
  reject: { limit: 30, windowS: 3600 },
});
export type Kind = keyof typeof LIMITS;

/** User ids (UUID) pass as-is; anything else (an IP, IPv6 with ":") is base64url-encoded so it can't split the key. */
export function subjectPart(subject: string): string {
  return /^[A-Za-z0-9._-]{1,64}$/.test(subject) ? subject : "b64-" + Buffer.from(subject).toString("base64url").slice(0, 64);
}

export function windowOf(kind: Kind, now = Date.now()) {
  const { windowS } = LIMITS[kind];
  const nowS = Math.floor(now / 1000);
  const start = Math.floor(nowS / windowS) * windowS;
  return { start, retryAfter: Math.max(1, start + windowS - nowS) };
}

const keyOf = (kind: Kind, subject: string, start: number) => ctxKey(`rl:${kind}:${subjectPart(subject)}:${start}`);

/** Reads the count without changing it. */
export async function peek(kind: Kind, subject: string, now = Date.now()): Promise<{ count: number; retryAfter: number }> {
  const { start, retryAfter } = windowOf(kind, now);
  let v: { count?: unknown } | null;
  try { v = await stateStore("ratelimit").get(keyOf(kind, subject, start), { type: "json" }); }
  catch { throw new HttpError(500, "internal"); }
  return { count: typeof v?.count === "number" ? v.count : 0, retryAfter };
}

/** Adds one; returns the new count. Up to 5 compare-and-swap attempts, then fails closed. */
export async function increment(kind: Kind, subject: string, now = Date.now()): Promise<{ count: number; retryAfter: number }> {
  const { start, retryAfter } = windowOf(kind, now);
  const store = stateStore("ratelimit");
  const key = keyOf(kind, subject, start);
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

export interface LimitActor { userId: string; role?: string | null; aal?: string | null }

/** Counts one request for a user; past the limit → 429 rate_limited with Retry-After, audited. */
export async function enforce(kind: Kind, actor: LimitActor, requestId: string, route: string): Promise<void> {
  const { count, retryAfter } = await increment(kind, actor.userId);
  if (count > LIMITS[kind].limit) {
    await tryAudit({ type: "rate_limited", requestId, route, actor, outcome: "denied", code: "rate_limited", data: { kind } });
    throw new HttpError(429, "rate_limited", { "Retry-After": String(retryAfter) });
  }
}

// R3 finding 3: a request without context.ip shares the subject "noip" (never fails open); noted once per instance.
export const NO_IP = "noip";
let noIpAudited = false;
async function ipSubject(ip: string | undefined, requestId: string, route: string): Promise<string> {
  if (typeof ip === "string" && ip.length > 0) return ip;
  if (!noIpAudited) {
    noIpAudited = true;
    await tryAudit({ type: "config_error", requestId, route, outcome: "error", code: "config_error", data: { problem: "no_client_ip" } });
  }
  return NO_IP;
}

/** §2.3 step 4: before any token work, refuse an IP that already ended in 401 too often (SEC-RL-01). */
export async function checkAuthFail(ip: string | undefined, requestId: string, route: string): Promise<void> {
  const subject = await ipSubject(ip, requestId, route);
  const { count, retryAfter } = await peek("authfail", subject);
  if (count >= LIMITS.authfail.limit) {
    await tryAudit({ type: "rate_limited", requestId, route, outcome: "denied", code: "rate_limited", ip, data: { kind: "authfail" } });
    throw new HttpError(429, "rate_limited", { "Retry-After": String(retryAfter) });
  }
}

/** D25: which 401s count toward `authfail`. Everything except a genuine, merely expired token (auth.mts sets
 *  `reason: "expired"` only after the signature checked out, or from the payload exp check). "missing" counts. */
export function countsAsAuthFail(err: unknown): boolean {
  if (!(err instanceof HttpError) || err.status !== 401) return false;
  return (err as HttpError & { reason?: string }).reason !== "expired";
}

/** Call when a gated request ends in an error; counts it only if countsAsAuthFail. Best effort: never masks the 401. */
export async function noteAuthFail(ip: string | undefined, err: unknown): Promise<void> {
  if (!countsAsAuthFail(err)) return;
  try { await increment("authfail", typeof ip === "string" && ip.length > 0 ? ip : NO_IP); } catch { /* best effort */ }
}
