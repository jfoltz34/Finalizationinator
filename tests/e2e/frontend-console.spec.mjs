// C2 / R5 front-end checks: next allow-list, recovery code handling, the Agents page, chat rendering,
// stream cut-off, and the step-up Approve dialog. Prefixed frontend-* to stay clear of the other specs.
import { test, expect } from "@playwright/test";
import { SB, ANTH, PASSWORD, signInUi, verifyTotpUi, totp, resetMocks, getJson, postJson } from "./helpers.mjs";
import { TEST_TOTP_SECRET } from "../mocks/tokens.mjs";

test.describe.configure({ mode: "serial" });
test.beforeEach(async () => { await resetMocks(); });

const PRP = "prp_01JF0000000000000000000000";
const AGENT = "regulatory-affairs-specialist";

async function adminAal2(page) {
  await signInUi(page, "admin@test.local", PASSWORD, `&next=${encodeURIComponent("/guide/")}`);
  await expect(page).toHaveURL(/mode=mfa/);
  await verifyTotpUi(page, TEST_TOTP_SECRET);
  await expect(page).toHaveURL(/\/guide\/$/);
}

test("F3: an unsafe next is ignored, an agent deep link is honoured", async ({ page }) => {
  for (const bad of ["//evil.example", "/\\evil.example", "/%2F%2Fevil.example", "javascript:alert(1)", "/auth/?mode=x"]) {
    await signInUi(page, "user@test.local", PASSWORD, `&next=${encodeURIComponent(bad)}`);
    await expect(page).toHaveURL(/\/$/);
    await page.evaluate(() => localStorage.clear());
  }
  await signInUi(page, "user@test.local", PASSWORD, `&next=${encodeURIComponent(`/agents/?agent=${AGENT}`)}`);
  await expect(page).toHaveURL(new RegExp(`/agents/\\?agent=${AGENT}$`));
  await expect(page.getByText("This page is for super_admin")).toBeVisible();
});

test("F1: a recovery code that lands on the callback or on / shows the new-password form, not a session", async ({ page }) => {
  await page.goto("/auth/?mode=forgot");
  await page.getByLabel("Email").fill("user@test.local");
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByText(/If that address has an account/)).toBeVisible();
  const { code } = await getJson(`${SB}/__test/last-recover`);
  expect(code).toBeTruthy();
  await page.goto(`/?code=${code}`); // Supabase fell back to the Site URL
  await expect(page).toHaveURL(/\/auth\/\?mode=callback/);
  await expect(page.getByRole("heading", { name: "Choose a new password" })).toBeVisible();
  await expect(page.getByLabel("New password")).toHaveAttribute("minlength", "12");
  expect(await page.evaluate(() => location.search)).not.toContain("code=");
});

test("F7: the reset form never shows without a recovery link", async ({ page }) => {
  await page.goto("/auth/?mode=reset");
  await expect(page.getByRole("heading", { name: "That link didn't work" })).toBeVisible();
  await expect(page.getByLabel("New password")).toHaveCount(0);
});

test("sign-in failure text is the contract text", async ({ page }) => {
  await signInUi(page, "user@test.local", "wrong-password");
  await expect(page.getByText("Email or password is incorrect.", { exact: true })).toBeVisible();
});

test("a user-role account sees the guard text and /api/agents is never requested", async ({ page }) => {
  const seen = [];
  page.on("request", (r) => { if (r.url().includes("/api/agents")) seen.push(r.url()); });
  await signInUi(page, "user@test.local", PASSWORD);
  await expect(page).toHaveURL(/\/$/); // signed in before moving on
  await page.goto("/agents/");
  await expect(page.getByText("This page is for super_admin")).toBeVisible();
  expect(seen).toEqual([]);
});

test("admin at aal1 is sent to MFA", async ({ page }) => {
  await signInUi(page, "admin@test.local", PASSWORD);
  await expect(page).toHaveURL(/mode=mfa/);
  await page.goto("/agents/");
  await expect(page).toHaveURL(/mode=mfa/);
  await expect(page.getByRole("heading", { name: "Two-step verification" })).toBeVisible();
});

test("agents list, deep link, and model text is shown as literal text (XSS)", async ({ page }) => {
  await adminAal2(page);
  const evil = "<img src=x onerror=alert(1)> **bold**";
  await postJson(`${ANTH}/__test/script`, { steps: [{ text: evil }] });
  let dialogs = 0;
  page.on("dialog", async (d) => { dialogs += 1; await d.dismiss(); });
  await page.goto("/agents/");
  await expect(page.getByRole("heading", { name: AGENT })).toBeVisible();
  await expect(page.getByText(/Knowledge files/).first()).toBeVisible();
  await page.goto(`/agents/?agent=${AGENT}`);
  await expect(page.getByRole("log")).toBeVisible();
  await page.getByLabel(`Message to ${AGENT}`).fill("Hello");
  await page.getByRole("button", { name: "Send" }).click();
  const reply = page.locator(".bubble--assistant .bubble__text");
  await expect(reply).toContainText("<img src=x onerror=alert(1)>");
  await expect(page.locator('main img[src="x"]')).toHaveCount(0);
  expect(dialogs).toBe(0);
  // the conversation is in sessionStorage only
  expect(await page.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith("chat.")))).toBe(false);
  expect(await page.evaluate(() => Object.keys(sessionStorage).some((k) => k.startsWith("chat.")))).toBe(true);
});

test("a chat stream with no done or error event shows upstream_timeout text and re-enables the input", async ({ page }) => {
  await adminAal2(page);
  await page.route("**/api/agents/*/chat", (r) => r.fulfill({ status: 200, headers: { "content-type": "text/event-stream" }, body: 'event: text\ndata: {"delta":"Partial "}\n\n' }));
  await page.goto(`/agents/?agent=${AGENT}`);
  await page.getByLabel(`Message to ${AGENT}`).fill("A long question");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText("The agent took too long. Try a shorter question or use Run as task.").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Send" })).toBeEnabled();
  await expect(page.getByLabel(`Message to ${AGENT}`)).toBeEditable();
  await expect(page.getByLabel(`Message to ${AGENT}`)).toHaveValue("A long question"); // kept for retry
});

function proposal(over = {}) {
  return {
    id: PRP, agent: AGENT, source: "chat", jobId: null, repo: "test-owner/test-repo", branch: "main",
    baseCommit: "e119e57c0d4b6e3e6f7b2c1a9d8e7f6a5b4c3d2e", message: "docs: mock change", rationale: "Scripted <b>not bold</b>",
    status: "pending", contentHash: `sha256:${"a".repeat(64)}`, createdAt: "2026-12-12T15:04:30.000Z", expiresAt: "2026-12-13T15:04:30.000Z",
    createdBy: { userId: "x", role: "super_admin" }, executable: false, stepUpRequired: true, redFlags: [],
    files: [{ path: "docs/mock-proposal.md", action: "create", bytes: 40, allowed: true, executable: false,
      diff: { unified: "--- /dev/null\n+++ b/docs/mock-proposal.md\n@@ -0,0 +1,2 @@\n+# Mock <img src=x onerror=alert(1)>\n+line\n-gone\n", added: 2, removed: 1, truncated: false } }],
    approvedBy: null, commitSha: null, commitUrl: null, rejectedBy: null, rejectReason: null, ...over,
  };
}

test("F4: Approve asks a fresh TOTP code first, then sends Approve; 403 step_up_required keeps the dialog", async ({ page }) => {
  await adminAal2(page);
  const order = [];
  let approveCalls = 0;
  let committed = false;
  page.on("request", (r) => { if (/\/factors\/[^/]+\/verify/.test(r.url())) order.push("verify"); });
  await page.route(`**/api/proposals/${PRP}`, (r) => r.fulfill({ json: { proposal: proposal(committed ? { status: "committed", commitSha: "0123456789abcdef0123456789abcdef01234567", commitUrl: "https://github.com/test-owner/test-repo/commit/0123456789abcdef0123456789abcdef01234567" } : {}) } }));
  await page.route(`**/api/proposals/${PRP}/approve`, async (r) => {
    order.push("approve"); approveCalls += 1;
    expect(r.request().headers().authorization).toMatch(/^Bearer /);
    expect(r.request().postDataJSON()).toEqual({ contentHash: `sha256:${"a".repeat(64)}` });
    if (approveCalls === 1) return r.fulfill({ status: 403, json: { error: "step_up_required", requestId: "r1" } });
    committed = true;
    return r.fulfill({ json: { proposalId: PRP, status: "committed", commitSha: "0123456789abcdef0123456789abcdef01234567", commitUrl: "x", files: 1 } });
  });
  await page.goto(`/agents/?proposal=${PRP}&agent=${AGENT}`);
  await expect(page.getByRole("heading", { name: "docs: mock change" })).toBeVisible();
  // untrusted text stays text
  await expect(page.getByText("Scripted <b>not bold</b>")).toBeVisible();
  await expect(page.locator('main img[src="x"]')).toHaveCount(0);
  await expect(page.getByText("+", { exact: true }).first()).toBeVisible(); // real + marker
  await expect(page.getByText("Allowed path")).toBeVisible();
  await expect(page.getByText("Content", { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "Approve", exact: true }).click();
  const dlg = page.getByRole("dialog");
  await expect(dlg).toContainText("Commit 1 file to main in test-owner/test-repo and redeploy the live site.");
  // a wrong code: no Approve request
  await dlg.getByLabel("Authenticator code").fill("000000");
  await dlg.getByRole("button", { name: "Approve and deploy" }).click();
  await expect(dlg.getByText(/code didn't work/)).toBeVisible();
  expect(approveCalls).toBe(0);
  // right code: verify first, then approve; server says step-up needed: dialog stays and re-asks
  await dlg.getByLabel("Authenticator code").fill(totp(TEST_TOTP_SECRET));
  await dlg.getByRole("button", { name: "Approve and deploy" }).click();
  await expect(dlg.getByText("Enter a fresh code from your authenticator app to approve.")).toBeVisible();
  await expect(dlg.getByLabel("Authenticator code")).toHaveValue("");
  expect(order.slice(-2)).toEqual(["verify", "approve"]);
  await dlg.getByLabel("Authenticator code").fill(totp(TEST_TOTP_SECRET, Date.now(), 1));
  await dlg.getByRole("button", { name: "Approve and deploy" }).click();
  await expect(dlg).toHaveCount(0);
  await expect(page.getByRole("link", { name: "View the commit on GitHub" })).toHaveAttribute("href", /^https:\/\/github\.com\//);
  expect(order.filter((x) => x === "verify").length).toBe(3); // one TOTP verify per Approve attempt that reached the server step
});

test("red flags need a second confirmation before the code is even checked", async ({ page }) => {
  await adminAal2(page);
  await page.route(`**/api/proposals/${PRP}`, (r) => r.fulfill({ json: { proposal: proposal({ redFlags: ["eval"], executable: true }) } }));
  await page.goto(`/agents/?proposal=${PRP}`);
  await expect(page.getByText("Executable change: runs in every visitor's browser").first()).toBeVisible();
  await page.getByRole("button", { name: "Approve", exact: true }).click();
  const dlg = page.getByRole("dialog");
  await dlg.getByLabel("Authenticator code").fill("123456");
  await dlg.getByRole("button", { name: "Approve and deploy" }).click();
  await expect(dlg.getByText("Tick the box to confirm you reviewed the flags.")).toBeVisible();
});

test("K03: a code or tokens on any page are removed from the address bar and never sent anywhere", async ({ page }) => {
  const sb = [];
  page.on("request", (r) => { if (r.url().startsWith(SB)) sb.push(r.url()); });
  await page.goto("/how-it-works/?code=abc123&x=1#access_token=tok&refresh_token=ref");
  await expect(page.getByRole("heading", { name: "How it works" })).toBeVisible();
  await expect.poll(() => page.evaluate(() => location.search + location.hash)).toBe("?x=1");
  expect(sb.filter((u) => u.includes("pkce") || u.includes("token"))).toEqual([]);
  // home still forwards a stray code to /auth/ and the callback consumes it exactly once
  await page.goto("/resources/#access_token=tok");
  await expect.poll(() => page.evaluate(() => location.hash)).toBe("");
});

test("screenshots and axe (serious/critical) for the console and guide pages", async ({ page }, testInfo) => {
  const { default: AxeBuilder } = await import("@axe-core/playwright");
  const shot = (n) => page.screenshot({ path: `tests/artifacts/frontend-${testInfo.project.name}-${n}.png`, fullPage: true });
  const axe = async (n) => {
    const r = await new AxeBuilder({ page }).analyze();
    expect(r.violations.filter((v) => ["serious", "critical"].includes(v.impact)).map((v) => `${n}: ${v.id} ${v.nodes.map((x) => x.target).join("|")}`)).toEqual([]);
  };
  await adminAal2(page);
  await page.route(`**/api/proposals/${PRP}`, (r) => r.fulfill({ json: { proposal: proposal({ redFlags: ["eval"], executable: true }) } }));
  await page.goto("/agents/"); await expect(page.getByRole("heading", { name: AGENT })).toBeVisible(); await shot("agents"); await axe("agents");
  await page.goto(`/agents/?agent=${AGENT}`); await expect(page.getByRole("log")).toBeVisible(); await shot("chat"); await axe("chat");
  await page.goto(`/agents/?proposal=${PRP}`); await expect(page.getByRole("heading", { name: "docs: mock change" })).toBeVisible(); await shot("proposal"); await axe("proposal");
  await page.getByRole("button", { name: "Approve", exact: true }).click(); await expect(page.getByRole("dialog")).toBeVisible(); await shot("approve-dialog"); await axe("approve-dialog");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Approve", exact: true })).toBeFocused(); // focus returns to the trigger
  await page.goto("/guide/"); await expect(page.getByRole("heading", { name: "Step-by-step guide" })).toBeVisible(); await shot("guide"); await axe("guide");
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(over).toBeLessThanOrEqual(0);
});

test("D4: Back closes the Approve dialog (not the page) and Cancel does not leave a history trap", async ({ page }) => {
  await adminAal2(page);
  await page.route(`**/api/proposals/${PRP}`, (r) => r.fulfill({ json: { proposal: proposal() } }));
  await page.goto("/guide/");
  await page.goto(`/agents/?proposal=${PRP}`);
  await page.getByRole("button", { name: "Approve", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByRole("dialog")).toContainText("The live site will update in a few minutes.");
  await page.goBack(); // Android back / browser back
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`proposal=${PRP}`));
  await expect(page.getByRole("heading", { name: "docs: mock change" })).toBeVisible();
  // Cancel pops its own entry: one Back then leaves the page
  await page.getByRole("button", { name: "Approve", exact: true }).click();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => history.state?.dialog ?? false)).toBe(false); // the dialog's entry is popped
  await page.goBack();
  await expect(page).toHaveURL(/\/guide\/$/);
});

test("D2-2: a truncated proposal cannot be approved here", async ({ page }) => {
  await adminAal2(page);
  const p = proposal();
  p.files[0].diff.truncated = true;
  await page.route(`**/api/proposals/${PRP}`, (r) => r.fulfill({ json: { proposal: p } }));
  await page.goto(`/agents/?proposal=${PRP}`);
  await expect(page.getByRole("button", { name: "Approve", exact: true })).toBeDisabled();
  await expect(page.getByText("This change is too large to show in full, so it can't be approved here. Ask the agent to split it.").first()).toBeVisible();
  await expect(page.getByText(/review the rest in GitHub/)).toHaveCount(0);
});

test("W1/W2/Indigo: wording and theme-color on the static pages", async ({ page }) => {
  await page.goto("/how-it-works/");
  await expect(page.getByRole("heading", { name: "Regulatory content: research, not legal advice" })).toBeVisible();
  await expect(page.locator('meta[name="theme-color"]')).toHaveCount(2);
  await page.goto("/resources/");
  await expect(page.getByText("None of these links has been checked live yet. Official means published by the authority itself; third-party sources are marked.")).toBeVisible();
  await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", "Official and third-party sources and tools used by this project.");
});

test("D3: separate text blocks keep a break, tool failures read as plain sentences", async ({ page }) => {
  await adminAal2(page);
  const sse = (e, d) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`;
  await page.route("**/api/agents/*/chat", (r) => r.fulfill({ status: 200, headers: { "content-type": "text/event-stream" },
    body: sse("text", { delta: "I will propose a change." }) + sse("tool_use", { name: "propose_changes", summary: "invalid_message", ok: false })
      + sse("tool_use", { name: "propose_changes", summary: "1 file", ok: false }) + sse("text", { delta: "Done." }) + sse("done", { stopReason: "end_turn" }) }));
  await page.goto(`/agents/?agent=${AGENT}`);
  await page.getByLabel(`Message to ${AGENT}`).fill("Go");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText("The proposal was rejected: the commit message isn't allowed. Ask the agent to rephrase it.")).toBeVisible();
  await expect(page.getByText("The agent's change couldn't be prepared. Try again or ask it to change less.")).toBeVisible();
  const stored = await page.evaluate(() => JSON.parse(sessionStorage.getItem(Object.keys(sessionStorage).find((k) => k.startsWith("chat.")))));
  expect(stored.at(-1).content).toBe("I will propose a change.\n\nDone.");
  await expect(page.locator(".bubble--assistant")).toHaveCount(2); // text, tool notes, text keep their order
});

test("D3: sticky bar shows a summary; the committed line is punctuated", async ({ page }) => {
  await adminAal2(page);
  await page.route(`**/api/proposals/${PRP}`, (r) => r.fulfill({ json: { proposal: proposal() } }));
  await page.goto(`/agents/?proposal=${PRP}`);
  await expect(page.locator(".actions--sticky .summary")).toHaveText("1 file, +2 \u22121");
  await page.route(`**/api/proposals/${PRP}`, (r) => r.fulfill({ json: { proposal: proposal({ status: "committed", commitSha: "0123456789abcdef0123456789abcdef01234567", commitUrl: "https://github.com/test-owner/test-repo/commit/0123456789abcdef0123456789abcdef01234567" }) } }));
  await page.reload();
  await expect(page.locator("main")).toContainText("View the commit on GitHub. Netlify is redeploying the site.");
});

test("D3: header never breaks words at 200% text, and links keep 44 px targets", async ({ page }) => {
  await adminAal2(page);
  await page.goto("/resources/");
  await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; }); // CSSOM is allowed by the CSP; a <style> tag is not
  const brand = await page.locator(".brand").boundingBox();
  const out = await page.getByRole("button", { name: "Sign out" }).boundingBox();
  expect(brand.height).toBeLessThan(200);
  expect(out.height).toBeLessThan(140); // "Sign out" on one line
  const small = await page.locator(".res > a").evaluateAll((els) => els.filter((e) => e.getBoundingClientRect().height < 44).length);
  expect(small).toBe(0);
  const wide = await page.evaluate(() => { const w = document.documentElement.clientWidth; return [...document.querySelectorAll("body *")].filter((e) => e.getBoundingClientRect().right > w + 0.5).slice(0, 6).map((e) => `${e.tagName}.${e.className}:${Math.round(e.getBoundingClientRect().right)}/${w}`); });
  expect(wide, "elements past the right edge").toEqual([]);
});
