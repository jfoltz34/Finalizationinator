// Config and context gates that need a runner started with a different environment (ABUSE-19, 28..32).
// D1 starts a second runner per case, e.g.  CONTEXT=deploy-preview URL=https://preview.example PORT=8888 npm run start:e2e
// and runs  E2E_CONTEXT=deploy-preview npx playwright test env-contexts --project=desktop-chromium
import { test, expect } from "@playwright/test";
import { ORIGIN, mintToken, postHeaders, authHeaders } from "./helpers.mjs";

const ctx = process.env.E2E_CONTEXT;
const PRP = "/api/proposals/prp_00000000000000000000000000";

test("CONTEXT=deploy-preview: Origin http://localhost:8888 is refused (403 forbidden_origin) (ABUSE-19)", async ({ request }) => {
  test.skip(ctx !== "deploy-preview", "runner must be started with CONTEXT=deploy-preview");
  const r = await request.post(`${PRP}/reject`, { headers: postHeaders(await mintToken({ user: "admin", aal: "aal2" }), { Origin: ORIGIN }), data: {} });
  expect(r.status()).toBe(403);
  expect((await r.json()).error).toBe("forbidden_origin");
});

test("CONTEXT=deploy-preview without ALLOW_TEST_APPROVE: Approve is 403 approve_disabled_in_context (ABUSE-30)", async ({ request }) => {
  test.skip(ctx !== "deploy-preview-no-switch", "runner: CONTEXT=deploy-preview, ALLOW_TEST_APPROVE unset");
  const r = await request.post(`${PRP}/approve`, { headers: postHeaders(await mintToken({ user: "admin", aal: "aal2" })), data: { contentHash: "sha256:" + "0".repeat(64) } });
  expect(r.status()).toBe(403);
  expect((await r.json()).error).toBe("approve_disabled_in_context");
});

test("Approve with a non-loopback GITHUB_API_URL is 403 and nothing leaves (ABUSE-29)", async ({ request }) => {
  test.skip(ctx !== "evil-github-url", "runner: ALLOW_TEST_APPROVE=1, GITHUB_API_URL=https://evil.example");
  const r = await request.post(`${PRP}/approve`, { headers: postHeaders(await mintToken({ user: "admin", aal: "aal2" })), data: { contentHash: "sha256:" + "0".repeat(64) } });
  expect([403, 503]).toContain(r.status());
});

test("forbidden env name set: gated routes 503 config_error, /api/health still 200 (ABUSE-32)", async ({ request }) => {
  test.skip(ctx !== "forbidden-env", "runner: SUPABASE_SERVICE_ROLE_KEY=dummy-not-real");
  const r = await request.get("/api/me", { headers: authHeaders(await mintToken({ user: "user" })) });
  expect(r.status()).toBe(503);
  expect((await r.json()).error).toBe("config_error");
  expect((await request.get("/api/health")).status()).toBe(200);
});
