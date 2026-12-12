// Proposal store (docs/13 §6.2, docs/07 SEC-APPR-06/-08). Owner: C1.
// Store "proposals" (strong consistency): ${ctx}:prp/<prpId> = record, ${ctx}:lock:commit = { until } (60 s TTL).
// Status changes are compare-and-swap writes (onlyIfMatch with the etag read just before), so two Approves can
// never both move a proposal out of `pending`; the `approving` lease (approvingUntil) lets a crashed Approve be retried.
import { ctxKey, stateStore } from "./blobs.mts";

export const PRP_ID_RE = /^prp_[0-9A-HJKMNP-TV-Z]{26}$/;
export const JOB_ID_RE = /^job_[0-9A-HJKMNP-TV-Z]{26}$/;
export const HASH_RE = /^sha256:[0-9a-f]{64}$/;
export const PROPOSAL_TTL_MS = 24 * 3600 * 1000;
export const LEASE_MS = 120_000;
export const COMMIT_LOCK_MS = 60_000;

export type ProposalStatus = "pending" | "approving" | "committed" | "rejected" | "stale" | "failed";
export interface Who { userId: string; role: string }
export interface Stamp extends Who { aal: string; at: string }

export interface Change { path: string; action: "create" | "update"; mode: "100644"; content: string; beforeSha: string | null; bytes: number }
export interface DiffEntry { path: string; unified: string; added: number; removed: number; truncated: boolean }

export interface Proposal {
  id: string; agent: string; source: "chat" | "job"; jobId: string | null;
  repo: string; branch: "main"; baseCommit: string;
  message: string; rationale: string;
  changes: Change[]; diff: DiffEntry[];
  /** D27: some file's diff was cut at 200 KB, so the human cannot see all of it; Approve refuses (422 diff_truncated). */
  truncated?: boolean;
  redFlags: string[]; executable: boolean; contentHash: string;
  status: ProposalStatus; approvingUntil: string | null;
  createdAt: string; expiresAt: string;
  createdBy: Who;
  approvedBy: Stamp | null; rejectedBy: Stamp | null; rejectReason: string | null;
  commitSha: string | null; staleAt: string | null; failure: string | null;
}

/** D27 (fail closed): true if any diff entry is truncated, the stored flag is set, or a change has no diff entry. */
export function isDiffTruncated(p: Pick<Proposal, "changes" | "diff" | "truncated">): boolean {
  if (p.truncated === true) return true;
  const byPath = new Map((p.diff ?? []).map((d) => [d.path, d]));
  return p.changes.some((c) => { const d = byPath.get(c.path); return !d || d.truncated === true; });
}

// ULID (https://github.com/ulid/spec): 48-bit ms time + 80 random bits, Crockford base32.
const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
export function ulid(now = Date.now()): string {
  let t = now, time = "";
  for (let i = 0; i < 10; i++) { time = CROCKFORD[t % 32] + time; t = Math.floor(t / 32); }
  const rnd = crypto.getRandomValues(new Uint8Array(16));
  let r = "";
  for (let i = 0; i < 16; i++) r += CROCKFORD[rnd[i] % 32];
  return time + r;
}
export const newProposalId = () => `prp_${ulid()}`;
export const newJobId = () => `job_${ulid()}`;

const key = (id: string) => {
  if (!PRP_ID_RE.test(id)) throw new Error("invalid proposal id");
  return ctxKey(`prp/${id}`);
};

export async function saveNewProposal(p: Proposal): Promise<void> {
  const res = await stateStore("proposals").setJSON(key(p.id), p, { onlyIfNew: true });
  if (!res.modified) throw new Error("proposal id collision");
}

/** Strong read with the etag (null when the id has no record). */
export async function loadProposal(id: string): Promise<{ p: Proposal; etag: string } | null> {
  if (!PRP_ID_RE.test(id)) return null;
  const r = await stateStore("proposals").getWithMetadata(key(id), { type: "json" });
  if (!r || !r.data || !r.etag) return null;
  return { p: r.data as Proposal, etag: r.etag };
}

/** CAS write: true if our etag still matched. */
export async function casProposal(p: Proposal, etag: string): Promise<{ ok: boolean; etag?: string }> {
  const res = await stateStore("proposals").setJSON(key(p.id), p, { onlyIfMatch: etag });
  return { ok: !!res.modified, etag: res.etag };
}

/**
 * Applies `mutate` to the current record with CAS, retrying a few times on races, only while `guard` holds.
 * Used for transitions after the lease is ours (approving → committed/pending/stale/failed): the guard checks
 * that the record still carries OUR lease, so a late write can never undo someone else's work.
 */
export async function updateProposal(id: string, guard: (p: Proposal) => boolean, mutate: (p: Proposal) => Proposal): Promise<Proposal | null> {
  for (let i = 0; i < 5; i++) {
    const cur = await loadProposal(id);
    if (!cur || !guard(cur.p)) return null;
    const next = mutate(structuredClone(cur.p));
    const w = await casProposal(next, cur.etag);
    if (w.ok) return next;
  }
  return null;
}

// ---- locks: lock:commit (SEC-APPR-08) and the per-job step lock (docs/13 §4.6) ----
// Value { until, owner }. Taken with onlyIfNew; an expired lock (a crashed holder) is taken over with onlyIfMatch.

async function acquireLock(store: ReturnType<typeof stateStore>, k: string, ttlMs: number, now: number): Promise<string | null> {
  const owner = crypto.randomUUID();
  const value = { until: new Date(now + ttlMs).toISOString(), owner };
  // Read-your-write (W7): a conditional write that reports success is not proof on a store whose conditional writes
  // may not be atomic, so read the key back (strong) and own the lock only if it holds OUR owner id.
  const confirm = async () => {
    const back = await store.get(k, { type: "json" }) as { owner?: string } | null;
    return back?.owner === owner ? owner : null;
  };
  const first = await store.setJSON(k, value, { onlyIfNew: true });
  if (first.modified) return confirm();
  const cur = await store.getWithMetadata(k, { type: "json" });
  if (!cur || !cur.data) {
    const again = await store.setJSON(k, value, { onlyIfNew: true });
    return again.modified ? confirm() : null;
  }
  if (Date.parse((cur.data as { until?: string }).until ?? "") > now) return null;
  const take = await store.setJSON(k, value, { onlyIfMatch: cur.etag! });
  return take.modified ? confirm() : null;
}

// ---- in-process try-lock (W7) ----
// Concurrent requests served by the SAME function instance are refused here before they touch the store, whatever
// the store's atomicity. Cross-instance races are left to the Blobs lock plus its read-your-write check.
const localHeld = new Set<string>();
/** Tests only: simulate a request served by ANOTHER instance (which would not see this instance's set). */
export function __dropLocalLockForTests(key: string): void { localHeld.delete(key); }

/** Returns a release function, or null if another request in this instance holds `key`. Never waits. */
export function tryLocalLock(key: string): (() => void) | null {
  if (localHeld.has(key)) return null;
  localHeld.add(key);
  let done = false;
  return () => { if (!done) { done = true; localHeld.delete(key); } };
}

/**
 * Releases only our own lock (Q-5). @netlify/blobs 11.1.13 has no conditional delete (`delete(key)` takes no
 * options), so instead of deleting we overwrite our own value, conditionally on the etag we just read, with an
 * already-expired one. If another holder took the lock over between our read and write, the etag differs and our
 * write is refused, so we can never free someone else's lock. acquireLock treats the expired value as free.
 * Accepted: the lease guard (approvingUntil + the strong re-read under the lock) and the stale rule prevent a double
 * commit even if a lock is lost; the TTL frees a lock whose release failed.
 */
async function releaseLock(store: ReturnType<typeof stateStore>, k: string, owner: string): Promise<void> {
  try {
    const cur = await store.getWithMetadata(k, { type: "json" });
    const data = cur?.data as { owner?: string } | null | undefined;
    if (!cur || data?.owner !== owner || !cur.etag) return;
    await store.setJSON(k, { until: new Date(0).toISOString(), owner: null }, { onlyIfMatch: cur.etag });
  } catch { /* the TTL frees it */ }
}

const COMMIT_LOCK_KEY = () => ctxKey("lock:commit");
export const acquireCommitLock = (now = Date.now()) => acquireLock(stateStore("proposals"), COMMIT_LOCK_KEY(), COMMIT_LOCK_MS, now);
export const releaseCommitLock = (owner: string) => releaseLock(stateStore("proposals"), COMMIT_LOCK_KEY(), owner);

// ---- jobs (docs/13 §6.1). Kept here with the proposal store so both state records share one module. ----
export const JOB_LOCK_MS = 60_000;
export const MAX_STEPS = 20;
export const TOKEN_BUDGET = 160_000;
export const MAX_EVENTS = 200;

export type JobStatus = "queued" | "running" | "waiting_approval" | "done" | "failed" | "cancelled";
export interface JobEvent { seq: number; type: "text" | "tool_use" | "proposal" | "error" | "budget"; at: string; text?: string; tool?: string; ok?: boolean; error?: string; proposalId?: string }
export interface Job {
  id: string; agent: string; model: string; task: string; status: JobStatus;
  step: number; maxSteps: number; tokenBudget: number; tokensUsed: number;
  createdAt: string; updatedAt: string; createdBy: Who;
  messages: unknown[]; events: JobEvent[]; nextSeq: number;
  proposalId: string | null; error: string | null;
}
export const TERMINAL: ReadonlySet<JobStatus> = new Set(["waiting_approval", "done", "failed", "cancelled"]);

const jobKey = (id: string) => { if (!JOB_ID_RE.test(id)) throw new Error("invalid job id"); return ctxKey(`job/${id}`); };

export async function saveNewJob(j: Job): Promise<void> {
  const res = await stateStore("jobs").setJSON(jobKey(j.id), j, { onlyIfNew: true });
  if (!res.modified) throw new Error("job id collision");
}
export async function loadJob(id: string): Promise<{ j: Job; etag: string } | null> {
  if (!JOB_ID_RE.test(id)) return null;
  const r = await stateStore("jobs").getWithMetadata(jobKey(id), { type: "json" });
  if (!r || !r.data || !r.etag) return null;
  return { j: r.data as Job, etag: r.etag };
}
export async function casJob(j: Job, etag: string): Promise<boolean> {
  const res = await stateStore("jobs").setJSON(jobKey(j.id), j, { onlyIfMatch: etag });
  return !!res.modified;
}
export const acquireJobLock = (id: string, now = Date.now()) => acquireLock(stateStore("jobs"), ctxKey(`lock/${id}`), JOB_LOCK_MS, now);
export const releaseJobLock = (id: string, owner: string) => releaseLock(stateStore("jobs"), ctxKey(`lock/${id}`), owner);

/** Epoch ms encoded in a job_/prp_ ULID (first 10 Crockford chars). */
export function ulidTime(id: string): number {
  const t = id.slice(4, 14);
  let n = 0;
  for (const ch of t) { const v = CROCKFORD.indexOf(ch); if (v < 0) return NaN; n = n * 32 + v; }
  return n;
}

/** Jobs that are queued or running and were touched in the last `windowMs` (abandoned jobs stop counting). */
export async function countActiveJobs(now = Date.now(), windowMs = 3_600_000): Promise<number> {
  const store = stateStore("jobs");
  const prefix = ctxKey("job/");
  const { blobs } = await store.list({ prefix });
  let n = 0;
  for (const b of blobs) {
    const id = b.key.slice(prefix.length);
    if (!JOB_ID_RE.test(id) || now - ulidTime(id) > 24 * 3_600_000) continue; // only jobs created in the last day
    const j = await store.get(b.key, { type: "json" }) as Job | null;
    if (j && (j.status === "queued" || j.status === "running") && now - Date.parse(j.updatedAt) < windowMs) n++;
  }
  return n;
}

export const IDEM_KEY_RE = /^[A-Za-z0-9_-]{1,64}$/;
export const IDEM_TTL_MS = 24 * 3_600_000;
const idemKey = (userId: string, k: string) => ctxKey(`idem/${userId}/${k}`);

/** Claims an Idempotency-Key for a new job; returns the existing jobId when this user already used it in the last 24 h. */
/** Read-only look at an Idempotency-Key (no claim): the job id it points to while younger than 24 h, else null. */
export async function peekIdempotency(userId: string, k: string, now = Date.now()): Promise<string | null> {
  const cur = await stateStore("jobs").get(idemKey(userId, k), { type: "json" }) as { jobId?: string; at?: string } | null;
  return cur && typeof cur.jobId === "string" && now - Date.parse(cur.at ?? "") < IDEM_TTL_MS ? cur.jobId : null;
}

/** D5-2: point a claimed key whose job was never stored at OUR job, only if it still holds `etag` (CAS). */
export async function repointIdempotency(userId: string, k: string, jobId: string, etag: string, now = Date.now()): Promise<boolean> {
  const r = await stateStore("jobs").setJSON(idemKey(userId, k), { jobId, at: new Date(now).toISOString() }, { onlyIfMatch: etag });
  return r.modified;
}

export async function claimIdempotency(userId: string, k: string, jobId: string, now = Date.now()): Promise<{ claimed: true } | { claimed: false; jobId: string; etag: string }> {
  const store = stateStore("jobs");
  const key = idemKey(userId, k);
  const value = { jobId, at: new Date(now).toISOString() };
  for (let i = 0; i < 3; i++) {
    const first = await store.setJSON(key, value, { onlyIfNew: true });
    if (first.modified) return { claimed: true };
    const cur = await store.getWithMetadata(key, { type: "json" });
    if (!cur?.data) continue;
    const prev = cur.data as { jobId?: string; at?: string };
    if (typeof prev.jobId === "string" && now - Date.parse(prev.at ?? "") < IDEM_TTL_MS) return { claimed: false, jobId: prev.jobId, etag: cur.etag! };
    const take = await store.setJSON(key, value, { onlyIfMatch: cur.etag! }); // older than 24 h: reuse the key
    if (take.modified) return { claimed: true };
  }
  throw new Error("idempotency race");
}

/** SEC-APPR-06: a proposal older than 24 h cannot be approved (410 expired). */
export function isExpired(p: Proposal, now = Date.now()): boolean {
  return now - Date.parse(p.createdAt) > PROPOSAL_TTL_MS;
}
