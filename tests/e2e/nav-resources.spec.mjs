// Header and footer nav on every page; Resources content (docs/13 §1.1, §7).
import { test, expect } from "@playwright/test";
import { PAGES, NAV_LINKS } from "./helpers.mjs";

for (const [name, path] of PAGES) {
  test(`nav: ${name} has the five links in order, current page marked, footer repeats them`, async ({ page }) => {
    await page.goto(path);
    const header = page.getByRole("navigation", { name: "Main" });
    const links = header.getByRole("link");
    await expect(links).toHaveText(NAV_LINKS.map(([label]) => label));
    for (const [i, [, href]] of NAV_LINKS.entries()) await expect(links.nth(i)).toHaveAttribute("href", href);
    const footer = page.getByRole("navigation", { name: "Footer" });
    await expect(footer.getByRole("link")).toHaveText(NAV_LINKS.map(([label]) => label));
    await expect(page.locator("footer, #site-footer").getByText("Regulatory content is research, not legal advice.", { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Project on GitHub" })).toHaveAttribute("href", /github\.com\/.+\/Finalizationinator/);
    if (name !== "auth") await expect(header.locator('[aria-current="page"]')).toHaveCount(1);
    await expect(page.getByRole("link", { name: "Skip to main content" })).toBeAttached();
  });
}

test("nav: signed-out account area offers Sign in with a safe next", async ({ page }) => {
  await page.goto("/resources/");
  const a = page.locator("[data-account]").getByRole("link", { name: "Sign in" });
  await expect(a).toHaveAttribute("href", /^\/auth\/\?mode=signin&next=%2Fresources%2F/);
});

test("nav: Home, How it works and Resources are reachable by clicking", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "How it works" }).click();
  await expect(page).toHaveURL(/\/how-it-works\/$/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Resources" }).click();
  await expect(page).toHaveURL(/\/resources\/$/);
});

test("resources: repo, mcp-api.netlify.app and the in-app /guide/ link, external links are safe", async ({ page }) => {
  await page.goto("/resources/");
  await page.waitForLoadState("networkidle");
  await expect(page.locator('main a[href="/guide/"]')).toBeVisible();
  const ext = page.locator('main a[href^="https://mcp-api.netlify.app"]');
  await expect(ext.first()).toBeVisible();
  await expect(ext.first()).toHaveAttribute("rel", /noopener/);
  await expect(page.locator('a[href*="github.com/"][href$="Finalizationinator"]').first()).toBeVisible();
  // every external link is https and opens safely
  const bad = await page.$$eval('main a[target="_blank"]', (as) => as.filter((a) => !/^https:\/\//.test(a.href) || !/noopener/.test(a.rel)).map((a) => a.href));
  expect(bad).toEqual([]);
});

test("pages that C2 builds: /agents/ and /guide/ load and link back to the nav", async ({ page }) => {
  test.fixme(!process.env.E2E_CONSOLE, "agents/ and guide/ pages are built by C2");
  for (const path of ["/agents/", "/guide/"]) {
    const res = await page.goto(path);
    expect(res.status()).toBe(200);
    await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link")).toHaveCount(5);
  }
});
