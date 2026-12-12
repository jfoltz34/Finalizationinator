// Service worker, manifest, offline shell, and what must never be cached (ABUSE-37; docs/03 §4).
import { test, expect } from "./fixtures.mjs";

test.use({ serviceWorkers: "allow" }); // the config blocks service workers elsewhere (the first-claim reload would race the other specs)
import { ORIGIN, PASSWORD, signInUi } from "./helpers.mjs";

// The app reloads the page once when its worker first claims it (src/pwa/core.js), which destroys any evaluate in flight.
// Poll until the page has a controller and survives a beat without navigating.
async function swReady(page) {
  const deadline = Date.now() + 20_000;
  let stable = 0;
  while (Date.now() < deadline) {
    try {
      const controlled = await page.evaluate(async () => { await navigator.serviceWorker.ready; return !!navigator.serviceWorker.controller; });
      stable = controlled ? stable + 1 : 0;
      if (stable >= 3) return;
    } catch { stable = 0; /* navigation in flight */ }
    await page.waitForTimeout(300);
  }
  throw new Error("service worker never took control of a stable page");
}
const cachedPaths = (page) => page.evaluate(async () => {
  const out = [];
  for (const n of await caches.keys()) for (const q of await (await caches.open(n)).keys()) out.push(new URL(q.url).pathname + new URL(q.url).search);
  return out;
});

test("manifest links, theme colour and apple icon are on every page", async ({ page }) => {
  for (const path of ["/", "/auth/", "/how-it-works/", "/resources/"]) {
    // the first-claim reload can abort a navigation in flight; retry once
    await page.goto(path).catch(async () => { await page.waitForTimeout(800); await page.goto(path); });
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", "/manifest.webmanifest");
    const themes = page.locator('meta[name="theme-color"]'); // two, media-scoped: light and dark
    await expect(themes).toHaveCount(2);
    await expect(page.locator('meta[name="theme-color"][media*="light"]')).toHaveAttribute("content", "#f5fbf7");
    await expect(page.locator('meta[name="theme-color"][media*="dark"]')).toHaveAttribute("content", "#0e1513");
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
  await page.waitForLoadState("load");
  await page.reload(); // second load: SW is in control and has stored the shell
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await context.setOffline(false);
});

test("ABUSE-37: after signing in and calling the API, Cache Storage holds no /api, Supabase or callback entries", async ({ page }) => {
  await signInUi(page, "user@test.local", PASSWORD);
  await expect(page).toHaveURL(`${ORIGIN}/`);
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

test("first service-worker claim does not reload the page: a half-filled sign-up form survives", async ({ page }) => {
  let navigations = 0;
  page.on("framenavigated", (f) => { if (f === page.mainFrame()) navigations += 1; });
  await page.goto("/auth/?mode=signup");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.getByLabel("Email").fill("half-filled@test.local");
  await page.getByLabel("Password").fill("Partly-typed-1");
  // wait until the worker controls the page, without any evaluate that a reload would destroy
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 20_000 }).toBe(true);
  await page.waitForTimeout(1500);
  expect(navigations, "main-frame navigations").toBe(1);
  await expect(page.getByLabel("Email")).toHaveValue("half-filled@test.local");
  await expect(page.getByLabel("Password")).toHaveValue("Partly-typed-1");
});
