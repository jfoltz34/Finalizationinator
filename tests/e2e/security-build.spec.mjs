// Headers on every page and static route, and the scan-dist misconfiguration test (ABUSE-38/39; docs/10 §5).
import { test, expect } from "./fixtures.mjs";

test.use({ serviceWorkers: "allow" }); // page errors from the PWA layer count too
import { SB } from "./helpers.mjs";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, symlinkSync, cpSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const ROUTES = ["/", "/auth/", "/how-it-works/", "/resources/"];

for (const path of ROUTES) {
  test(`ABUSE-39: ${path} has a CSP with Trusted Types, nosniff, referrer policy and no inline script`, async ({ page }) => {
    const res = await page.goto(path);
    const h = res.headers();
    const csp = h["content-security-policy"];
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("script-src 'self'");
    expect(csp).not.toMatch(/unsafe-(inline|eval)/);
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("require-trusted-types-for 'script'");
    expect(csp).toContain(`connect-src 'self' ${SB}`);
    expect(h["x-content-type-options"]).toBe("nosniff");
    expect(h["referrer-policy"]).toBe("same-origin");
    expect(await page.locator("script:not([src])").count()).toBe(0);
    expect(await page.locator("[style]:not(body)").count()).toBe(0); // body gets a CSSOM custom property from the install bar, which CSP allows
  });
}

test("no CSP violations or console errors while browsing the public pages", async ({ page }) => {
  const problems = [];
  page.on("console", (m) => { if (m.type() === "error" && !/favicon|404/.test(m.text())) problems.push(m.text()); });
  page.on("pageerror", (e) => problems.push(String(e)));
  await page.addInitScript(() => document.addEventListener("securitypolicyviolation", (e) => console.error("CSP:" + e.violatedDirective + " " + e.blockedURI)));
  for (const path of ROUTES) { await page.goto(path); await page.waitForLoadState("networkidle"); await page.waitForTimeout(1500); }
  expect(problems).toEqual([]);
});

test("traversal and dotfiles on the static server are 404", async ({ request }) => {
  for (const p of ["/..%2f..%2fpackage.json", "/%2e%2e/package.json", "/.env", "/.env.local", "/netlify.toml", "/_headers.bak"]) {
    const r = await request.get(p, { maxRedirects: 0 });
    expect([403, 404], p).toContain(r.status());
    expect(await r.text(), p).not.toMatch(/VITE_|SUPABASE_|"name":\s*"supplement-export-qa"/);
  }
});

test("scan-dist fails on a planted secret and on a doubled CSP, and passes on a clean copy", async () => {
  test.setTimeout(120_000);
  const root = resolve(".");
  test.skip(!existsSync(join(root, "scripts/scan-dist.mjs")) || !existsSync(join(root, "dist/_headers")), "needs scripts/scan-dist.mjs and a build");
  const sandbox = mkdtempSync(join(tmpdir(), "scan-dist-"));
  // A minimal, self-made dist keeps this test independent of what other pages currently say in prose.
  mkdirSync(join(sandbox, "dist/assets"), { recursive: true });
  writeFileSync(join(sandbox, "dist/index.html"), '<!doctype html><html lang="en"><title>t</title><h1>t</h1></html>');
  writeFileSync(join(sandbox, "dist/assets/app.js"), "export const ok = 1;\n");
  cpSync(join(root, "dist/_headers"), join(sandbox, "dist/_headers"));
  cpSync(join(root, "scripts"), join(sandbox, "scripts"), { recursive: true });
  cpSync(join(root, "package.json"), join(sandbox, "package.json"));
  mkdirSync(join(sandbox, "src"), { recursive: true }); mkdirSync(join(sandbox, "netlify/functions"), { recursive: true });
  symlinkSync(join(root, "node_modules"), join(sandbox, "node_modules"));
  const env = { PATH: process.env.PATH, HOME: process.env.HOME, VITE_SUPABASE_URL: SB, VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_TEST_ONLY", SUPABASE_URL: SB, SUPABASE_PUBLISHABLE_KEY: "sb_publishable_TEST_ONLY" };
  const run = () => spawnSync(process.execPath, [join(sandbox, "scripts/scan-dist.mjs")], { cwd: sandbox, env, encoding: "utf8" });

  const clean = run();
  expect(clean.status, clean.stdout + clean.stderr).toBe(0);

  // dummy secret shaped like a real one (assembled so this file itself never contains the literal)
  const fake = ["sk", "ant", "api03"].join("-") + "-" + "x".repeat(40);
  writeFileSync(join(sandbox, "dist/leak.js"), `export const k="${fake}";\n`);
  const leaked = run();
  expect(leaked.status).not.toBe(0);
  expect(leaked.stdout + leaked.stderr).not.toContain(fake); // names the file, never prints the value
  writeFileSync(join(sandbox, "dist/leak.js"), "export const ok=1;\n");

  const headers = readFileSync(join(sandbox, "dist/_headers"), "utf8");
  writeFileSync(join(sandbox, "dist/_headers"), headers + "\n/x\n  Content-Security-Policy: default-src *\n");
  const doubled = run();
  expect(doubled.status).not.toBe(0);
});

test("the e2e build never talks to, or embeds, the live Supabase project", async ({ page }) => {
  const hosts = new Set(); const bodies = [];
  page.on("request", (r) => hosts.add(new URL(r.url()).host));
  page.on("response", async (r) => { if (/\.(js|html|css)$|\/$/.test(new URL(r.url()).pathname)) bodies.push(await r.text().catch(() => "")); });
  for (const path of ROUTES) { await page.goto(path); await page.waitForLoadState("networkidle"); }
  expect([...hosts].filter((h) => /supabase\.co$/i.test(h))).toEqual([]);
  // the CSP meta is not in HTML; only .js/.css bodies are checked for the project URL (pages may name supabase.co in prose)
  expect(bodies.filter((b) => !b.trimStart().startsWith("<!doctype")).join("\n")).not.toMatch(/hifazyjrnbhkchlrzyqq/i); // supabase-js itself names supabase.co in its source, so only the live project ref is checked in bodies
});
