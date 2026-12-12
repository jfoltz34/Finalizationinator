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
  redFlags: string[]; executable: boolean; contentHash: string;
  status: ProposalStatus; approvingUntil: string | null;
  createdAt: string; expiresAt: string;
  createdBy: Who;
  approvedBy: Stamp | null; rejectedBy: Stamp | null; rejectReason: string | null;
  commitSha: string | null; staleAt: string | null; failure: string | null;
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

// ---- lock:commit (SEC-APPR-08): one Approve talks to GitHub at a time per context ----
const LOCK_KEY = () => ctxKey("lock:commit");

/** Takes the commit lock; an expired lock (crashed Approve) is taken over with CAS. Returns a release token or null. */
export async function acquireCommitLock(now = Date.now()): Promise<string | null> {
  const store = stateStore("proposals");
  const owner = crypto.randomUUID();
  const value = { until: new Date(now + COMMIT_LOCK_MS).toISOString(), owner };
  const first = await store.setJSON(LOCK_KEY(), value, { onlyIfNew: true });
  if (first.modified) return owner;
  const cur = await store.getWithMetadata(LOCK_KEY(), { type: "json" });
  if (!cur || !cur.data) {
    const again = await store.setJSON(LOCK_KEY(), value, { onlyIfNew: true });
    return again.modified ? owner : null;
  }
  if (Date.parse((cur.data as { until?: string }).until ?? "") > now) return null;
  const take = await store.setJSON(LOCK_KEY(), value, { onlyIfMatch: cur.etag! });
  return take.modified ? owner : null;
}

/** Releases only our own lock (best effort: Blobs has no conditional delete, so we re-check the owner first). */
export async function releaseCommitLock(owner: string): Promise<void> {
  try {
    const store = stateStore("proposals");
    const cur = await store.get(LOCK_KEY(), { type: "json" }) as { owner?: string } | null;
    if (cur?.owner === owner) await store.delete(LOCK_KEY());
  } catch { /* the 60 s TTL frees it */ }
}

/** SEC-APPR-06: a proposal older than 24 h cannot be approved (410 expired). */
export function isExpired(p: Proposal, now = Date.now()): boolean {
  return now - Date.parse(p.createdAt) > PROPOSAL_TTL_MS;
}
