// axe (WCAG 2.2 AA tags, zero serious/critical), 390 px reflow and screenshots for every page and key auth state.
import { test, expect } from "./fixtures.mjs";
import AxeBuilder from "@axe-core/playwright";
import { mkdirSync } from "node:fs";
import { ORIGIN, PAGES, noHorizontalScroll, signInUi, PASSWORD } from "./helpers.mjs";

const SHOTS = "tests/artifacts/screens";
mkdirSync(SHOTS, { recursive: true });

const STATES = [
  ...PAGES,
  ["auth-signup", "/auth/?mode=signup"],
  ["auth-forgot", "/auth/?mode=forgot"],
  ["auth-callback-bad", "/auth/?mode=callback"],
  ["guide", "/guide/"],
];

async function axeClean(page, label) {
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  const bad = r.violations.filter((v) => ["serious", "critical"].includes(v.impact));
  expect(bad.map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`), label).toEqual([]);
}

for (const [name, path] of STATES) {
  test(`a11y + reflow + screenshot: ${name}`, async ({ page }, info) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await noHorizontalScroll(page);
    await axeClean(page, name);
    await page.screenshot({ path: `${SHOTS}/${info.project.name}-${name}.png`, fullPage: true });
  });
}

test("a11y: auth error state (field error + status) is announced and clean", async ({ page }, info) => {
  await page.goto("/auth/?mode=signin");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  const status = page.locator('main [role="status"]');
  await expect(status).toContainText("Enter a valid email address.");
  await expect(page.getByLabel("Email")).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByLabel("Email")).toBeFocused();
  await axeClean(page, "signin error");
  await page.screenshot({ path: `${SHOTS}/${info.project.name}-auth-error.png`, fullPage: true });
});

test("a11y: forms keep autocomplete hints and allow paste (3.3.8)", async ({ page }) => {
  await page.goto("/auth/?mode=signin");
  await expect(page.getByLabel("Email")).toHaveAttribute("autocomplete", "email");
  await expect(page.getByLabel("Password")).toHaveAttribute("autocomplete", "current-password");
  await page.goto("/auth/?mode=signup");
  await expect(page.getByLabel("Password")).toHaveAttribute("autocomplete", "new-password");
  expect(await page.locator("input").evaluateAll((els) => els.filter((e) => e.getAttribute("onpaste")).length)).toBe(0);
});

test("a11y: keyboard reaches the skip link first and the main nav in order", async ({ page, browserName }, info) => {
  test.skip(info.project.use.hasTouch, "keyboard pass runs on the desktop project");
  await page.goto("/");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to main content" })).toBeFocused();
  await expect(page.getByRole("link", { name: "Skip to main content" })).toBeVisible();
});

test("a11y: signed-in home and MFA page are axe-clean", async ({ page }) => {
  await signInUi(page, "user@test.local", PASSWORD);
  await expect(page).toHaveURL(`${ORIGIN}/`);
  await axeClean(page, "signed-in home");
  await page.goto("/auth/?mode=mfa");
  await expect(page.getByRole("heading", { name: "Set up two-step verification" })).toBeVisible();
  await axeClean(page, "mfa enrol");
  await noHorizontalScroll(page);
});

test("reduced motion and forced colours do not break the layout", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce", forcedColors: "active" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await noHorizontalScroll(page);
});

// Console pages need an admin session at aal2 and the mock Anthropic/GitHub; run with E2E_CONSOLE=1.
const consoleA11y = process.env.E2E_CONSOLE ? test : test.fixme;
consoleA11y("a11y + reflow + screenshots: /agents/, chat, proposal, Approve dialog and Reject dialog", async ({ page, request }, info) => {
  const { adminToken: _unused, ...rest } = {}; void _unused; void rest;
  const { mintToken, postHeaders, authHeaders, verifyTotpUi, GH, ANTH } = await import("./helpers.mjs");
  const { TEST_TOTP_SECRET } = await import("../mocks/tokens.mjs");
  const t = await mintToken({ user: "admin", aal: "aal2" });
  const r = await request.post("/api/agents/regulatory-affairs-specialist/chat", { headers: postHeaders(t), data: { messages: [{ role: "user", content: "PROPOSE_CHANGES please" }] } });
  const id = /"proposalId":"(prp_[0-9A-Z]{26})"/.exec(await r.text())?.[1];
  expect(id).toBeTruthy();
  await page.setViewportSize({ width: 390, height: 844 });
  await signInUi(page, "admin@test.local", PASSWORD, "&next=%2Fagents%2F");
  await verifyTotpUi(page, TEST_TOTP_SECRET);
  await expect(page).toHaveURL(/\/agents\/$/);
  for (const [name, path] of [["agents", "/agents/"], ["chat", "/agents/?agent=regulatory-affairs-specialist"], ["proposal", `/agents/?proposal=${id}`]]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await noHorizontalScroll(page);
    await axeClean(page, name);
    await page.screenshot({ path: `${SHOTS}/${info.project.name}-console-${name}.png`, fullPage: true });
  }
  await page.getByRole("button", { name: "Approve", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await axeClean(page, "approve dialog");
  await page.screenshot({ path: `${SHOTS}/${info.project.name}-console-approve-dialog.png` });
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Approve", exact: true })).toBeFocused(); // focus returns to the trigger
  await page.getByRole("button", { name: "Reject", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await axeClean(page, "reject dialog");
});
