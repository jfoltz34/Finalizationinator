// Sign-up, sign-in, sign-out, forgot/reset, Google PKCE, open redirects, enumeration (docs/13 §1.2; ABUSE-16..18).
import { test, expect } from "@playwright/test";
import { open, SB, PASSWORD, signInUi, uniqueEmail, getJson, postJson, ORIGIN } from "./helpers.mjs";

test("sign up -> neutral message -> confirm (mock) -> sign in -> account shows email -> sign out", async ({ page }) => {
  const email = uniqueEmail("signup");
  await open(page, "/auth/?mode=signup");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("Another-Pass-1!");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await expect(page.getByText("If that address can be used, we've sent an email.")).toBeVisible();
  // unconfirmed: generic sign-in failure
  await signInUi(page, email, "Another-Pass-1!");
  await expect(page.locator(".msg--error")).toBeVisible(); // generic: same text as a wrong password
  await postJson(`${SB}/__test/confirm`, { email });
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(`${ORIGIN}/`);
  const account = page.locator("[data-account]");
  await expect(account).toContainText(email);
  // role stays user whatever sign-up metadata says (profile row made by the trigger stand-in)
  const state = await getJson(`${SB}/__test/state`);
  expect(state.profiles.filter((p) => p.role === "super_admin").length).toBe(1); // only the seeded admin
  await account.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(`${ORIGIN}/`);
  await expect(account.getByRole("link", { name: "Sign in" })).toBeVisible();
  await expect.poll(() => page.evaluate(() => Object.keys(localStorage).filter((k) => k.includes("auth-token"))).catch(() => ["navigating"])).toEqual([]);
});

test("sign in: wrong password and unknown email give the same generic message (ABUSE-18)", async ({ page }) => {
  const messages = [];
  for (const [email, pw] of [["user@test.local", "wrong-wrong-1"], ["nobody@test.local", "wrong-wrong-1"]]) {
    await signInUi(page, email, pw);
    const msg = page.locator(".msg--error");
    await expect(msg).toBeVisible();
    messages.push((await msg.innerText()).trim());
  }
  expect(messages[0]).toBe(messages[1]);
  expect(messages[0]).not.toMatch(/not found|no account|unknown|exist/i);
});

test("sign up with an existing email shows the same neutral message as a new one (ABUSE-18)", async ({ page }) => {
  const texts = [];
  for (const email of ["user@test.local", uniqueEmail("enum")]) {
    await open(page, "/auth/?mode=signup");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill("Another-Pass-1!");
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
    texts.push((await page.locator("main").innerText()).trim());
  }
  expect(texts[0]).toBe(texts[1]);
});

test("forgot -> neutral message for known and unknown email -> reset link -> new password works", async ({ page }) => {
  const email = uniqueEmail("reset");
  const su = await fetch(`${SB}/auth/v1/signup`, { method: "POST", headers: { "content-type": "application/json", apikey: "sb_publishable_TEST_ONLY" }, body: JSON.stringify({ email, password: "Old-Password-1!" }) });
  expect(su.ok).toBe(true);
  await postJson(`${SB}/__test/confirm`, { email });
  const seen = [];
  for (const e of ["nobody-at-all@test.local", email]) {
    await open(page, "/auth/?mode=forgot");
    await page.getByLabel("Email").fill(e);
    await page.getByRole("button", { name: "Send reset link" }).click();
    await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
    seen.push((await page.locator("main").innerText()).trim());
  }
  expect(seen[0]).toBe(seen[1]);
  const rec = await getJson(`${SB}/__test/last-recover`);
  expect(rec.email).toBe(email);
  expect(rec.redirect_to).toBe(`${ORIGIN}/auth/?mode=reset`);
  expect(rec.code, "mock issued a one-time code for the PKCE challenge").toBeTruthy();
  await open(page, `/auth/?mode=reset&code=${rec.code}`);
  await expect(page.getByRole("heading", { name: "Choose a new password" })).toBeVisible();
  await page.getByLabel("New password").fill("Brand-New-Pass-1!");
  await page.getByRole("button", { name: "Update password" }).click();
  await expect(page).toHaveURL(/mode=signin&reset=1/);
  await expect(page.getByText("Password updated.")).toBeVisible();
  await signInUi(page, email, "Old-Password-1!");
  await expect(page.locator(".msg--error")).toBeVisible();
  await signInUi(page, email, "Brand-New-Pass-1!");
  await expect(page).toHaveURL(`${ORIGIN}/`);
  // a used or garbage link is a generic failure
  await open(page, `/auth/?mode=reset&code=${rec.code}`);
  await expect(page.getByRole("heading", { name: /didn't work/ })).toBeVisible();
});

test("Continue with Google: PKCE round trip through the mock, code removed from the URL", async ({ page }) => {
  await open(page, "/auth/?mode=signin");
  const authorize = page.waitForRequest((r) => r.url().startsWith(`${SB}/auth/v1/authorize`));
  await page.getByRole("button", { name: "Continue with Google" }).click();
  const url = new URL((await authorize).url());
  expect(url.searchParams.get("provider")).toBe("google");
  expect(url.searchParams.get("code_challenge_method")).toBe("s256");
  expect(url.searchParams.get("redirect_to")).toBe(`${ORIGIN}/auth/?mode=callback`);
  await expect(page).toHaveURL(`${ORIGIN}/`);
  await expect(page.locator("[data-account]")).toContainText("user@test.local");
  expect(page.url()).not.toContain("code=");
});

for (const bad of ["https://evil.example", "//evil.example", "/\\evil.example", "javascript:alert(1)"]) {
  test(`open redirect: next=${bad} stays on the site and lands on / (ABUSE-16)`, async ({ page }) => {
    await open(page, `/auth/?mode=signin&next=${encodeURIComponent(bad)}`);
    await page.getByLabel("Email").fill("user@test.local");
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(`${ORIGIN}/`);
  });
}

test("safe next is honoured after sign-in", async ({ page }) => {
  await signInUi(page, "user@test.local", PASSWORD, `&next=${encodeURIComponent("/resources/")}`);
  await expect(page).toHaveURL(`${ORIGIN}/resources/`);
});

test("error_description from a redirect is shown as text, never as HTML (ABUSE-21)", async ({ page }) => {
  const dialogs = [];
  page.on("dialog", (d) => { dialogs.push(d.message()); d.dismiss(); });
  await open(page, `/auth/?mode=callback&error=access_denied&error_description=${encodeURIComponent("<img src=x onerror=alert(1)>")}`);
  await expect(page.getByRole("heading", { name: /didn't work/ })).toBeVisible();
  expect(await page.locator("main img[src='x']").count()).toBe(0);
  expect(dialogs).toEqual([]);
});

test("sign-in failure text is exactly the documented wording", async ({ page }) => {
  await signInUi(page, "user@test.local", "wrong-wrong-1");
  await expect(page.locator(".msg--error")).toHaveText(/^\W*Email or password is incorrect\.$/); // docs/13 §1.2 (the form may add an icon glyph)
});

// docs/13 §1.2: next must equal one of the five page paths, or /agents/?agent=<slug> with nothing else (Arden's amendment).
const NEXT_OK = ["/agents/?agent=a-b", "/resources/", "/guide/"];
const NEXT_BAD = ["/agents/?agent=A", "/agents/?agent=a&x=1", "/agents/#x", "/resources/#x", "/resources/?x=1", "https://evil.example/agents/", "/agents/?agent=a%0d%0ab", "/agents/?agent=" + "a".repeat(80)];
for (const n of NEXT_OK) {
  test(`next ${n} is honoured`, async ({ page }) => {
    await signInUi(page, "user@test.local", PASSWORD, `&next=${encodeURIComponent(n)}`);
    await expect(page).toHaveURL(`${ORIGIN}${n}`);
  });
}
for (const n of NEXT_BAD) {
  test(`next ${n.slice(0, 40)} is dropped: lands on /`, async ({ page }) => {
    await signInUi(page, "user@test.local", PASSWORD, `&next=${encodeURIComponent(n)}`);
    await expect(page).toHaveURL(`${ORIGIN}/`);
  });
}
