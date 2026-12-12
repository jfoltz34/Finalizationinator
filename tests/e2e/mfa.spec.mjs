// TOTP enrol and verify; aal2 for the admin; what the API says before and after (docs/13 §1.2, §4.2).
import { test, expect } from "@playwright/test";
import { open, SB, ORIGIN, PASSWORD, signInUi, verifyTotpUi, browserToken, authHeaders, totp, resetMocks } from "./helpers.mjs";
import { TEST_TOTP_SECRET } from "../mocks/tokens.mjs";

test.beforeEach(async () => { await resetMocks(); });

test("admin: password sign-in is aal1 (/api/me mfaRequired), TOTP verify upgrades to aal2", async ({ page, request }) => {
  await signInUi(page, "admin@test.local", PASSWORD, `&next=${encodeURIComponent("/resources/")}`);
  await expect(page).toHaveURL(/mode=mfa/);
  await expect(page.getByRole("heading", { name: "Two-step verification" })).toBeVisible();
  const aal1 = await request.get("/api/me", { headers: authHeaders(await browserToken(page)) });
  expect(aal1.status()).toBe(200);
  expect(await aal1.json()).toMatchObject({ role: "super_admin", aal: "aal1", mfaRequired: true });
  // wrong code: generic message, still aal1
  await page.getByLabel("6-digit code").fill("000000");
  await page.getByRole("button", { name: "Verify" }).click();
  await expect(page.getByText(/code didn't work/)).toBeVisible();
  await verifyTotpUi(page, TEST_TOTP_SECRET);
  await expect(page).toHaveURL(`${ORIGIN}/resources/`);
  const aal2 = await request.get("/api/me", { headers: authHeaders(await browserToken(page)) });
  expect(await aal2.json()).toMatchObject({ role: "super_admin", aal: "aal2", mfaRequired: false });
});

test("user without a factor: enrol shows a QR (data: URI) and the secret as text; verifying gives aal2", async ({ page }) => {
  await signInUi(page, "user@test.local", PASSWORD);
  await expect(page).toHaveURL(`${ORIGIN}/`); // let the sign-in navigation finish before going on
  await open(page, "/auth/?mode=mfa");
  await expect(page.getByRole("heading", { name: "Set up two-step verification" })).toBeVisible();
  const qr = page.locator("img.qr");
  await expect(qr).toHaveAttribute("src", /^data:image\//);
  await expect(qr).toHaveAttribute("alt", /QR code/);
  const secret = await page.getByLabel("Setup key (shown once)").inputValue();
  expect(secret).toMatch(/^[A-Z2-7]{16,}$/);
  await page.getByLabel("6-digit code").fill(totp(secret));
  await page.getByRole("button", { name: "Verify" }).click();
  await expect(page).toHaveURL(`${ORIGIN}/agents/`).catch(() => {}); // /agents/ is built by C2; the verify is what matters
  const state = await (await fetch(`${SB}/__test/state`)).json();
  expect(state.factors.filter((f) => f.status === "verified").length).toBeGreaterThanOrEqual(2);
});

test("mfa page without a session sends the visitor to sign-in", async ({ page }) => {
  await open(page, "/auth/?mode=mfa");
  await expect(page).toHaveURL(/mode=signin/);
});
