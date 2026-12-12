// Install bars (src/pwa): iOS "Add to Home Screen" card and the Chromium Install bar with "Not now" (7-day dismissal).
// Checks: the bar never covers page content (bottom padding), and dismissals survive a reload.
import { test, expect } from "./fixtures.mjs";
import { open } from "./helpers.mjs";

const fakeInstallPrompt = (page) => page.evaluate(() => {
  const e = new Event("beforeinstallprompt", { cancelable: true });
  e.prompt = async () => {}; e.userChoice = Promise.resolve({ outcome: "dismissed" });
  window.dispatchEvent(e);
});

async function contentNotCovered(page, barSel) {
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const bar = await page.locator(barSel).boundingBox();
  const last = await page.locator('#site-footer a[href*="github.com"]').boundingBox();
  expect(bar, "bar is on screen").toBeTruthy();
  expect(last.y + last.height, "last footer link ends above the bar").toBeLessThanOrEqual(bar.y + 1);
}

test("iOS help card: shown on iPhone, does not cover the footer, 'Got it' stays dismissed after reload", async ({ page }, info) => {
  test.skip(info.project.name !== "iphone-13", "iOS card is for the iPhone project");
  await open(page, "/");
  const card = page.locator("#pwa-ios-help");
  await expect(card).toBeVisible();
  await expect(card).toHaveAttribute("role", "status");
  await contentNotCovered(page, "#pwa-ios-help");
  const btn = card.getByRole("button", { name: "Got it" });
  const box = await btn.boundingBox();
  expect(box.height).toBeGreaterThanOrEqual(24); // WCAG 2.5.8
  await btn.click();
  await expect(card).toHaveCount(0);
  await page.reload();
  await page.waitForLoadState("networkidle");
  await expect(page.locator("#pwa-ios-help")).toHaveCount(0);
});

test("Install bar: 'Not now' hides it, stores the dismissal, and it stays hidden after reload", async ({ page }, info) => {
  test.skip(info.project.name === "iphone-13", "beforeinstallprompt is Chromium/Android");
  await open(page, "/resources/");
  await fakeInstallPrompt(page);
  const bar = page.locator("#pwa-install");
  await expect(bar).toBeVisible();
  await contentNotCovered(page, "#pwa-install");
  await bar.getByRole("button", { name: "Not now" }).click();
  await expect(bar).toHaveCount(0);
  expect(await page.evaluate(() => Number(localStorage.getItem("pwa:installDismissedAt")))).toBeGreaterThan(Date.now() - 60_000);
  await page.reload();
  await page.waitForLoadState("networkidle");
  await fakeInstallPrompt(page);
  await page.waitForTimeout(500);
  await expect(page.locator("#pwa-install")).toHaveCount(0);
});

test("Install bar: dismissal older than 7 days lets it show again", async ({ page }, info) => {
  test.skip(info.project.name === "iphone-13", "beforeinstallprompt is Chromium/Android");
  await open(page, "/");
  await page.evaluate(() => localStorage.setItem("pwa:installDismissedAt", String(Date.now() - 8 * 24 * 3600 * 1000)));
  await page.reload();
  await page.waitForLoadState("networkidle");
  await fakeInstallPrompt(page);
  await expect(page.locator("#pwa-install")).toBeVisible();
});

test("iOS help card shows only on / and /auth/: never on /resources/, /how-it-works/ or /agents/", async ({ page }, info) => {
  test.skip(info.project.name !== "iphone-13", "iOS card is for the iPhone project");
  for (const path of ["/resources/", "/how-it-works/", "/agents/"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(600); // /agents/ sends a signed-out visitor to /auth/, where the card is allowed
    const landed = new URL(page.url()).pathname;
    if (/^\/(auth\/)?$/.test(landed)) continue;
    await expect(page.locator("#pwa-ios-help"), `${path} -> ${landed}`).toHaveCount(0);
  }
  await open(page, "/auth/?mode=signin");
  await expect(page.locator("#pwa-ios-help")).toBeVisible();
});

test("the bar re-measures on rotation: footer stays clear in landscape too", async ({ page }, info) => {
  test.skip(info.project.name !== "iphone-13", "iOS card is for the iPhone project");
  await open(page, "/");
  await expect(page.locator("#pwa-ios-help")).toBeVisible();
  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForTimeout(400);
  await contentNotCovered(page, "#pwa-ios-help");
});

test("the iOS card never covers the chat Send button on /agents/ (C2 page; console specs)", async ({ page }, info) => {
  test.skip(info.project.name !== "iphone-13" || !process.env.E2E_CONSOLE, "needs the agents page and a console sign-in (E2E_CONSOLE=1)");
  // the card is not shown on /agents/ at all; assert that, and that Send is reachable
  const { signInUi, verifyTotpUi, PASSWORD } = await import("./helpers.mjs");
  const { TEST_TOTP_SECRET } = await import("../mocks/tokens.mjs");
  await signInUi(page, "admin@test.local", PASSWORD, "&next=%2Fagents%2F%3Fagent%3Dregulatory-affairs-specialist");
  await verifyTotpUi(page, TEST_TOTP_SECRET);
  await expect(page.locator("#pwa-ios-help")).toHaveCount(0);
  const send = page.getByRole("button", { name: /send/i });
  await send.scrollIntoViewIfNeeded();
  await expect(send).toBeVisible();
});
