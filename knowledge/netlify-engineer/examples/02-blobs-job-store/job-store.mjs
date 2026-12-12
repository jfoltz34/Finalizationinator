// Job store + lock on Netlify Blobs. Pass in a Store so tests can use BlobsServer.
// In a function: const jobs = getStore({ name: "jobs", consistency: "strong" });

export async function createJob(jobs, id, state) {
  // onlyIfNew gives idempotent creation: a repeat of the same id does not overwrite.
  const r = await jobs.setJSON(`jobs/${id}`, { ...state, status: "queued", createdAt: Date.now() }, { onlyIfNew: true });
  return r.modified;
}

export const getJob = (jobs, id) => jobs.get(`jobs/${id}`, { type: "json" });

// Events are written as separate keys (no read-modify-write on one blob).
export async function appendEvent(jobs, id, seq, event) {
  const key = `jobs/${id}/events/${String(seq).padStart(6, "0")}`;
  await jobs.setJSON(key, event);
  return key;
}

export async function listEvents(jobs, id) {
  const { blobs } = await jobs.list({ prefix: `jobs/${id}/events/` });
  const keys = blobs.map((b) => b.key).sort();
  return Promise.all(keys.map((k) => jobs.get(k, { type: "json" })));
}

// Lock = one key holding an expiry timestamp.
// Acquire: create-if-absent; if present but expired, take over with onlyIfMatch(etag).
export async function acquireLock(jobs, name, owner, ttlMs, now = Date.now()) {
  const key = `lock/${name}`;
  const value = { owner, expiresAt: now + ttlMs };
  const created = await jobs.setJSON(key, value, { onlyIfNew: true });
  if (created.modified) return true;
  const cur = await jobs.getWithMetadata(key, { type: "json" });
  if (cur === null) return acquireLock(jobs, name, owner, ttlMs, now); // deleted in between
  if (cur.data.expiresAt > now) return false; // still held
  const taken = await jobs.setJSON(key, value, { onlyIfMatch: cur.etag });
  return taken.modified; // false if someone else took it first
}

export async function releaseLock(jobs, name, owner) {
  const key = `lock/${name}`;
  const cur = await jobs.get(key, { type: "json" });
  if (cur && cur.owner === owner) await jobs.delete(key);
}
