// Shared helpers for tests/chat (B3). Uses the A6 mocks (Supabase 54321, Anthropic 54322) started by
// tests/setup/global-mocks.mjs, B2's real _lib/auth.mts, and an official local Blobs server.
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { BlobsServer } from "@netlify/blobs/server";
import { mintToken } from "../setup/mint.mjs";

// W5 item 12: never let a real key from the shell reach a test, even a loopback mock. Set at import time, so these
// dummies are also what vi.unstubAllEnvs() restores to.
process.env.GITHUB_TOKEN = "test-github-token";
process.env.ANTHROPIC_API_KEY = "test-anthropic-key";

export const ROOT = resolve(import.meta.dirname, "..", "..");
export const ANTHROPIC = () => process.env.MOCK_ANTHROPIC_URL || "http://127.0.0.1:54322"; // the A6 mock (random port set by tests/setup/global-mocks.mjs), never ANTHROPIC_BASE_URL (tests stub it)
export const ORIGIN = "http://localhost:8888";

export function buildAgents() {
  return execFileSync(process.execPath, [join(ROOT, "scripts", "build-agents.mjs")], { cwd: ROOT, encoding: "utf8" });
}

let blobs;
export async function startBlobs() {
  const token = "blobs-test-token";
  blobs = new BlobsServer({ directory: mkdtempSync(join(tmpdir(), "b3-blobs-")), token });
  const { port } = await blobs.start();
  process.env.NETLIFY_BLOBS_CONTEXT = Buffer.from(JSON.stringify({
    edgeURL: `http://127.0.0.1:${port}`, uncachedEdgeURL: `http://127.0.0.1:${port}`, token, siteID: "b3-test-site",
  })).toString("base64");
}
export const stopBlobs = () => blobs?.stop();

export const tokens = {
  admin2: () => mintToken({ user: "admin", aal: "aal2" }),
  admin1: () => mintToken({ user: "admin", aal: "aal1" }),
  user: () => mintToken({ user: "user", aal: "aal1" }),
  expired: () => mintToken({ kind: "expired", user: "admin", aal: "aal2" }),
};

export const subOf = (jwt) => JSON.parse(Buffer.from(jwt.split(".")[1], "base64url").toString()).sub;

let n = 0;
export const ctx = (params = {}, ip = "127.0.0.9") => ({ requestId: `req-b3-${Date.now()}-${++n}`, ip, params });

export function chatRequest(name, body, { token, origin = ORIGIN, contentType = "application/json", raw } = {}) {
  const headers = { "content-type": contentType };
  if (origin) headers.origin = origin;
  if (token) headers.authorization = `Bearer ${token}`;
  return new Request(`${ORIGIN}/api/agents/${name}/chat`, { method: "POST", headers, body: raw ?? JSON.stringify(body) });
}

export function getRequest(path, token) {
  return new Request(`${ORIGIN}${path}`, { headers: token ? { authorization: `Bearer ${token}` } : {} });
}

/** Reads a whole SSE response into [{event, data}] (data parsed as JSON); comments are counted separately. */
export async function readSse(res) {
  const text = await res.text();
  const events = [];
  for (const block of text.split("\n\n")) {
    if (!block.trim() || block.startsWith(":")) continue;
    const ev = /^event: (.+)$/m.exec(block)?.[1];
    const data = /^data: (.+)$/m.exec(block)?.[1];
    events.push({ event: ev, data: data ? JSON.parse(data) : null });
  }
  return events;
}

export const mock = {
  reset: () => fetch(`${ANTHROPIC()}/__test/reset`, { method: "POST" }),
  script: (...steps) => fetch(`${ANTHROPIC()}/__test/script`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ steps }) }),
  requests: async () => (await fetch(`${ANTHROPIC()}/__test/requests`)).json(),
};
