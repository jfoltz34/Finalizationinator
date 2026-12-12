// Shared helpers for the E2E specs (not a spec file). Mocks: Supabase 54321, Anthropic 54322, GitHub 54323.
import { expect } from "@playwright/test";
import { totp } from "../mocks/tokens.mjs";
import { mintToken, resetMocks } from "../setup/mint.mjs";

export { totp, mintToken, resetMocks };
import { TEST_ENV, PORTS, APP_URL } from "../setup/env.test.mjs";
export const SB = TEST_ENV.SUPABASE_URL;
export const ANTH = TEST_ENV.ANTHROPIC_BASE_URL;
export const GH = TEST_ENV.GITHUB_API_URL;
export const ORIGIN = APP_URL;
export { PORTS };
export const PASSWORD = "Test-Password-1!";
export const ADMIN_ID = "00000000-0000-4000-8000-0000000000b1";
export const USER_ID = "00000000-0000-4000-8000-0000000000a1";
export const PAGES = [["home", "/"], ["auth", "/auth/?mode=signin"], ["how-it-works", "/how-it-works/"], ["resources", "/resources/"]];
export const NAV_LINKS = [["Home", "/"], ["Agents", "/agents/"], ["How it works", "/how-it-works/"], ["Resources", "/resources/"], ["Guide", "/guide/"]];

/** Console specs are written to docs/13 but need the C1/C2 build. D1 enables them with E2E_CONSOLE=1. */
export const consoleTest = (base) => (process.env.E2E_CONSOLE ? base : base.fixme);

export const json = (r) => r.json();
export const getJson = async (url) => (await fetch(url)).json();
export const postJson = (url, body) => fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body ?? {}) });
export const uniqueEmail = (tag = "e2e") => `${tag}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}@test.local`;

/** goto + wait until the page's module has rendered (auth forms re-render after the first session read). */
export async function open(page, path) {
  await page.goto(path);
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}

/** Password sign-in through the real form. Leaves the page on whatever the app routes to. */
export async function signInUi(page, email, password = PASSWORD, next = "") {
  await open(page, `/auth/?mode=signin${next}`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

/** Complete the MFA verify form for the enrolled admin using the test-only secret. */
export async function verifyTotpUi(page, secret) {
  await page.getByLabel("6-digit code").fill(totp(secret));
  await page.getByRole("button", { name: "Verify" }).click();
}

/** The access token the browser holds (supabase-js default storage key `sb-<ref>-auth-token`). */
export async function browserToken(page) {
  return page.evaluate(() => {
    const k = Object.keys(localStorage).find((x) => x.startsWith("sb-") && x.endsWith("-auth-token"));
    return k ? JSON.parse(localStorage.getItem(k)).access_token : null;
  });
}

/** A fresh super_admin (TOTP enrolled, same test secret) with its own per-user rate-limit buckets. */
export async function createAdmin(extra = {}) {
  const r = await postJson(`${SB}/__test/create-user`, { role: "super_admin", totp: true, ...extra });
  return r.json();
}

export const authHeaders = (token, extra = {}) => ({ Authorization: `Bearer ${token}`, Accept: "application/json", ...extra });
export const postHeaders = (token, extra = {}) => ({ ...authHeaders(token), "Content-Type": "application/json", Origin: ORIGIN, "Sec-Fetch-Site": "same-origin", ...extra });

export async function noHorizontalScroll(page) {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(over, "horizontal overflow in px").toBeLessThanOrEqual(0);
}
