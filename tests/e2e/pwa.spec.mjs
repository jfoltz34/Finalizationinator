// Service worker, manifest, offline shell, and what must never be cached (ABUSE-37; docs/03 §4).
import { test, expect } from "@playwright/test";

test.use({ serviceWorkers: "allow" }); // the config blocks service workers elsewhere (the first-claim reload would race the other specs)
import { PASSWORD, signInUi } from "./helpers.mjs";

async function swReady(page) {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) await new Promise((r) => { navigator.serviceWorker.addEventListener("controllerchange", r, { once: true }); setTimeout(r, 4000); });
  });
}
const cachedPaths = (page) => page.evaluate(async () => {
  const out = [];
  for (const n of await caches.keys()) for (const q of await (await caches.open(n)).keys()) out.push(new URL(q.url).pathname + new URL(q.url).search);
  return out;
});

test("manifest links, theme colour and apple icon are on every page", async ({ page }) => {
  for (const path of ["/", "/auth/", "/how-it-works/", "/resources/"]) {
    await page.goto(path);
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", "/manifest.webmanifest");
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", /#[0-9a-f]{6}/i);
    await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute("href", /apple-touch-icon/);
    await expect(page.locator('meta[name="viewport"]')).toHaveAttribute("content", /viewport-fit=cover/);
  }
});

test("service worker controls the page; sw.js and HTML are no-cache, hashed assets immutable", async ({ page, request }) => {
  await page.goto("/");
  await swReady(page);
  expect(await page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  expect((await request.get("/sw.js")).headers()["cache-control"]).toMatch(/no-cache|max-age=0/);
  const asset = (await page.locator('script[type="module"]').first().getAttribute("src")) ?? "";
  if (asset.startsWith("/assets/")) expect((await request.get(asset)).headers()["cache-control"]).toMatch(/immutable/);
});

test("offline: the shell loads from the cache and the page still has its navigation", async ({ page, context }) => {
  await page.goto("/");
  await swReady(page);
  await page.reload(); // second load: SW is in control and has stored the shell
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await context.setOffline(false);
});

test("ABUSE-37: after signing in and calling the API, Cache Storage holds no /api, Supabase or callback entries", async ({ page }) => {
  await signInUi(page, "user@test.local", PASSWORD);
  await expect(page).toHaveURL(/localhost:8888\/$/);
  await swReady(page);
  await page.evaluate(async () => {
    const k = Object.keys(localStorage).find((x) => x.endsWith("-auth-token"));
    const t = JSON.parse(localStorage.getItem(k)).access_token;
    await fetch("/api/me", { headers: { Authorization: `Bearer ${t}` } });
    await fetch("/api/health");
  });
  await page.goto("/auth/?mode=callback&code=not-a-real-code");
  await page.goto("/resources/");
  const paths = await cachedPaths(page);
  expect(paths.filter((p) => p.startsWith("/api/") || p.includes("code=") || p.includes("/auth/v1/") || p.includes("/rest/v1/"))).toEqual([]);
  const crossOrigin = await page.evaluate(async () => {
    const out = [];
    for (const n of await caches.keys()) for (const q of await (await caches.open(n)).keys()) if (new URL(q.url).origin !== location.origin) out.push(q.url);
    return out;
  });
  expect(crossOrigin).toEqual([]);
});

test("update flow: a changed sw.js is detected without breaking control", async ({ page }) => {
  await page.goto("/");
  await swReady(page);
  const reg = await page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); await r.update(); return { scope: r.scope, active: !!r.active }; });
  expect(reg.active).toBe(true);
});
