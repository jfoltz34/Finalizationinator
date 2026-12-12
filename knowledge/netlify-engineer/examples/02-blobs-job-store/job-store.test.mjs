import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getStore } from "@netlify/blobs";
import { BlobsServer } from "@netlify/blobs/server";
import { createJob, getJob, appendEvent, listEvents, acquireLock, releaseLock } from "./job-store.mjs";

const token = "dummy-local-token";
let server, dir, jobs, port;

before(async () => {
  dir = await mkdtemp(join(tmpdir(), "blobs-"));
  server = new BlobsServer({ directory: dir, token });
  ({ port } = await server.start());
  jobs = getStore({ name: "jobs", consistency: "strong", edgeURL: `http://localhost:${port}`, uncachedEdgeURL: `http://localhost:${port}`, token, siteID: "site-test" });
});
after(async () => { await server.stop(); await rm(dir, { recursive: true, force: true }); });

test("create is idempotent (onlyIfNew)", async () => {
  assert.equal(await createJob(jobs, "j1", { agent: "netlify-engineer" }), true);
  assert.equal(await createJob(jobs, "j1", { agent: "someone-else" }), false);
  const j = await getJob(jobs, "j1");
  assert.equal(j.agent, "netlify-engineer");
  assert.equal(j.status, "queued");
});

test("missing key returns null", async () => {
  assert.equal(await getJob(jobs, "nope"), null);
});

test("events list by prefix, in order, scoped to the job", async () => {
  await appendEvent(jobs, "j2", 2, { t: "tool_result" });
  await appendEvent(jobs, "j2", 1, { t: "assistant" });
  await appendEvent(jobs, "j3", 1, { t: "other-job" });
  const ev = await listEvents(jobs, "j2");
  assert.deepEqual(ev.map((e) => e.t), ["assistant", "tool_result"]);
});

test("list with directories groups by '/'", async () => {
  const { directories } = await jobs.list({ directories: true, prefix: "jobs/" });
  assert.ok(directories.includes("jobs/j2/"));
});

test("lock: second owner is refused while held", async () => {
  assert.equal(await acquireLock(jobs, "step:j1", "A", 30_000), true);
  assert.equal(await acquireLock(jobs, "step:j1", "B", 30_000), false);
  await releaseLock(jobs, "step:j1", "B"); // not the owner: no effect
  assert.equal(await acquireLock(jobs, "step:j1", "B", 30_000), false);
  await releaseLock(jobs, "step:j1", "A");
  assert.equal(await acquireLock(jobs, "step:j1", "B", 30_000), true);
});

test("lock: expired lock can be taken over; the next caller is refused", async () => {
  const t0 = 1_000_000;
  assert.equal(await acquireLock(jobs, "commit", "A", 1000, t0), true);
  assert.equal(await acquireLock(jobs, "commit", "B", 1000, t0 + 500), false);   // not expired yet
  assert.equal(await acquireLock(jobs, "commit", "B", 1000, t0 + 5000), true);   // expired: B takes over
  assert.equal(await acquireLock(jobs, "commit", "C", 1000, t0 + 5500), false);  // B holds it now
});

test("conditional write with a stale ETag does not modify (onlyIfMatch)", async () => {
  await jobs.setJSON("k", { v: 1 });
  const { etag } = await jobs.getWithMetadata("k", { type: "json" });
  await jobs.setJSON("k", { v: 2 });                                    // etag changes
  const r = await jobs.setJSON("k", { v: 3 }, { onlyIfMatch: etag });   // stale etag
  assert.equal(r.modified, false);
  assert.deepEqual(await jobs.get("k", { type: "json" }), { v: 2 });
});
