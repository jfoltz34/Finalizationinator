// Smoke: runner + build + headers + service worker + one page in each project. Mocks run on 54321-54323.
import { test, expect } from "@playwright/test";
import { SB } from "./helpers.mjs";

test.use({ serviceWorkers: "allow" }); // the config blocks service workers elsewhere (the first-claim reload would race the other specs)

test("GET /api/health is public and ok", async ({ request }) => {
  const r = await request.get("/api/health");
  expect(r.status()).toBe(200);
  expect(await r.json()).toMatchObject({ ok: true });
});

test("home loads with CSP, nosniff and a test-build connect-src for the Supabase mock", async ({ page }) => {
  const res = await page.goto("/");
  expect(res.status()).toBe(200);
  const csp = res.headers()["content-security-policy"];
  expect(csp).toBeTruthy();
  expect(csp).toContain("script-src 'self'");
  expect(csp).toContain(`connect-src 'self' ${SB}`);
  expect(res.headers()["x-content-type-options"]).toBe("nosniff");
  await expect(page).toHaveTitle(/.+/);
  await expect(page.locator("html")).toHaveAttribute("lang", /.+/);
});

test("service worker registers and takes control", async ({ page }) => {
  await page.goto("/");
  const state = await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    await new Promise((r) => (navigator.serviceWorker.controller ? r() : navigator.serviceWorker.addEventListener("controllerchange", r, { once: true })));
    return { scope: reg.scope, controlled: !!navigator.serviceWorker.controller };
  });
  expect(state.controlled).toBe(true);
  expect(state.scope).toMatch(/\/$/);
});

test("manifest has required fields and /api is never served by the SW cache", async ({ page, request }) => {
  const m = await (await request.get("/manifest.webmanifest")).json();
  expect(m).toMatchObject({ display: "standalone", start_url: "/", scope: "/" });
  expect(m.icons.some((i) => i.sizes === "512x512")).toBe(true);
  await page.goto("/");
  for (let i = 0; i < 30; i++) { // survive the one-time reload when the worker first claims the page
    try { if (await page.evaluate(async () => { await navigator.serviceWorker.ready; return !!navigator.serviceWorker.controller; })) break; } catch { /* navigating */ }
    await page.waitForTimeout(300);
  }
  await page.waitForLoadState("load");
  const keys = await page.evaluate(async () => { const out = []; for (const n of await caches.keys()) for (const r of await (await caches.open(n)).keys()) out.push(new URL(r.url).pathname + new URL(r.url).search); return out; });
  expect(keys.filter((k) => k.startsWith("/api/"))).toEqual([]);
});
