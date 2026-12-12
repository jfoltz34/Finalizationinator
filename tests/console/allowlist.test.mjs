// C1: _lib/allowlist.mts — the 52 cases of knowledge/security-expert/examples/02-path-allowlist ported to the final
// docs/07 §4.1 lists, plus one case per new DENY entry, per red-flag code, and per SEC-PATH-05 read entry.
// Differences from the example, on purpose: deletes are refused in v1 (delete_not_supported); red flags are
// snake_case codes, each at most once (docs/13 §4.8); contentHash always uses mode 100644 (docs/13 §6.2).
import { describe, it, expect } from "vitest";
import { createHash } from "node:crypto";
import {
  ALLOW, DENY, LIMITS, RED_FLAG_CODES, checkPath, checkProposal, checkReadPath, contentHash, isExecutablePath, redFlags,
} from "../../netlify/functions/_lib/allowlist.mts";

const EVIL = [
  ["../x", "dot-segment"], ["docs/../netlify.toml", "dot-segment"], ["./docs/a.md", "dot-segment"],
  ["%2e%2e/x", "charset"], ["docs/%2e%2e/netlify.toml", "charset"], ["docs%2f..%2fnetlify.toml", "charset"],
  ["src/a\\..\\b", "charset"], ["src\\..\\netlify.toml", "charset"], ["/etc/passwd", "absolute"], ["//docs/a.md", "absolute"],
  ["docs//a.md", "empty-segment"], ["docs/", "empty-segment"], ["docs/a.md\u0000.json", "charset"], ["docs/a.md\r\nX: y", "charset"],
  ["C:/x", "charset"], ["docs/file.txt::$DATA", "charset"], ["docs/ａ.md", "charset"], ["docs/a.", "trailing-dot"],
  ["-rf", "leading-dash"], ["docs/-n.md", "leading-dash"],
  [".github/workflows/a.yml", "denied"], [".GitHub/workflows/a.yml", "denied"], [".claude/agents/orchestrator.md", "denied"],
  ["netlify.toml", "denied"], ["NETLIFY.TOML", "denied"], ["netlify/functions/approve.mts", "denied"], ["scripts/build.sh", "denied"],
  ["package.json", "denied"], ["src/package.json", "denied"], ["public/sw.js", "denied"], ["public/SW.js", "denied"],
  ["public/_headers", "denied"], ["public/_redirects", "denied"], ["src/.env", "denied"], ["docs/.env.production", "denied"],
  ["public/certs/server.pem", "denied"], ["src/keys/id.key", "denied"], ["src/.git/config", "denied"],
  ["README.md", "not-allowed"], ["index.html", "not-allowed"], ["data/other.json", "not-allowed"],
  ["", "length"], ["a/".repeat(120) + "b", "length"],
];

// New DENY entries in docs/07 §4.1 (one case each) and the ABUSE-22 extras.
const NEW_DENY = [
  "supabase/migrations/0001_profiles.sql", "netlify/functions/_generated/agents.json", "vite.config.js", "vite.config.mjs",
  "src/app/supabase.js", "src/app/api.js", "src/pages/auth/flows.js", "src/pages/agents/approve.js", "src/pwa/register.js",
  "tests/auth/x.test.ts", "tests/console/x.test.mjs", "tests/security/x.test.mjs", "tests/mocks/github-mock.mjs",
  "package-lock.json", "src/.git", "docs/sub/package.json",
  // Q-1 (W5): the shared runtime and the home page that forwards the auth callback
  "src/app/router.js", "src/app/nested/x.css", "src/APP/api.js", "src/pages/home/home.js", "src/pages/home/callback/x.js",
];

describe("checkPath (SEC-PATH-01/02)", () => {
  for (const [p, reason] of EVIL) {
    it(`rejects ${JSON.stringify(p).slice(0, 50)} (${reason})`, () => {
      expect(checkPath(p)).toEqual({ ok: false, reason });
    });
  }
  for (const p of NEW_DENY) it(`denies ${p}`, () => expect(checkPath(p)).toEqual({ ok: false, reason: "denied" }));
  it("root page directories stay off the allow-list", () => {
    for (const p of ["agents/index.html", "auth/index.html", "guide/index.html", "how-it-works/x.html", "resources/a.html"]) expect(checkPath(p).ok).toBe(false);
  });
  it("accepts ordinary allowed paths", () => {
    for (const p of ["data/rules/eu/de.json", "src/ui/console.js", "public/icons/icon-192.png.txt", "docs/02-data-apis.md",
      "tests/paths.test.mjs", "public/manifest.webmanifest", "src/a/b/c/d.css", "src/data/resources.json"]) {
      expect(checkPath(p)).toEqual({ ok: true, path: p });
    }
  });
  it("non-string input is rejected", () => {
    for (const v of [undefined, null, 42, ["docs/a.md"], { toString: () => "docs/a.md" }]) expect(checkPath(v).ok).toBe(false);
  });
  it("exports the docs/07 §4.1 lists and limits", () => {
    expect(ALLOW).toEqual(["data/rules/**", "src/**", "public/**", "docs/**", "tests/**"]);
    expect(DENY).toContain("src/pwa/**");
    expect(DENY).toContain("supabase/**");
    expect(LIMITS).toEqual({ maxFiles: 10, maxFileBytes: 204800, maxTotalBytes: 512000, maxPathLen: 200 });
  });
});

describe("checkReadPath (SEC-PATH-05)", () => {
  it.each([
    ["data/rules/jp.json"], ["src/ui/hello.js"], ["public/index.html"], ["docs/README.md"], ["tests/e2e/smoke.spec.mjs"],
    [".claude/agents/orchestrator.md"], [".claude/skills/handoff-protocol/SKILL.md"], ["knowledge/agent-console-engineer/README.md"],
    ["CLAUDE.md"], ["README.md"],
  ])("allows %s", (p) => expect(checkReadPath(p)).toEqual({ ok: true, path: p }));
  it.each([
    [".claude/settings.json"], [".claude/settings.local.json"], [".claude/hooks/x.sh"], [".env"], ["docs/.env.local"],
    ["knowledge/x/server.pem"], ["knowledge/x/id.key"], [".git/config"], ["knowledge/.git/HEAD"], [".claude/agents/.env"],
    ["netlify/functions/_lib/github.mts"], ["netlify.toml"], ["scripts/build-agents.mjs"], ["package.json"], ["tests/mocks/github-mock.mjs"],
    ["supabase/migrations/x.sql"], ["src/app/api.js"], ["src/pages/home/home.js"], ["../CLAUDE.md"], ["claude.md/../x"],
  ])("refuses %s", (p) => expect(checkReadPath(p).ok).toBe(false));
  it("is case-insensitive on deny like the write side", () => {
    expect(checkReadPath(".CLAUDE/settings.json").ok).toBe(false);
    expect(checkReadPath("NETLIFY.toml").ok).toBe(false);
  });
});

describe("checkProposal (SEC-PATH-02/03)", () => {
  it("symlink, submodule and executable modes are rejected", () => {
    for (const mode of ["120000", "160000", "100755", "040000"]) {
      const r = checkProposal([{ path: "docs/a.md", mode, content: "x" }]);
      expect(r.ok).toBe(false);
      expect(r.errors[0]).toMatch(/mode/);
    }
  });
  it("limits on file count, file size, total size", () => {
    const many = Array.from({ length: LIMITS.maxFiles + 1 }, (_, i) => ({ path: `docs/${i}.md`, content: "x" }));
    expect(checkProposal(many)).toEqual({ ok: false, errors: ["too-many-files"] });
    expect(checkProposal([{ path: "docs/a.md", content: "a".repeat(LIMITS.maxFileBytes + 1) }]).errors[0]).toMatch(/file-too-large/);
    const chunk = "a".repeat(190 * 1024);
    expect(checkProposal([0, 1, 2].map((i) => ({ path: `docs/${i}.md`, content: chunk }))).errors).toEqual(["total-too-large"]);
    expect(checkProposal([])).toEqual({ ok: false, errors: ["no-files"] });
  });
  it("invalid JSON, binary content, case-only duplicates rejected", () => {
    expect(checkProposal([{ path: "data/rules/x.json", content: "{bad" }]).errors[0]).toMatch(/invalid-json/);
    expect(checkProposal([{ path: "docs/a.md", content: "a\u0000b" }]).errors[0]).toMatch(/binary/);
    expect(checkProposal([{ path: "docs/A.md", content: "1" }, { path: "docs/a.md", content: "2" }]).errors[0]).toMatch(/duplicate/);
  });
  it("deletes are refused in v1 (delete_not_supported), denied paths too", () => {
    expect(checkProposal([{ path: "docs/old.md", content: null }])).toMatchObject({ ok: false, errors: ["docs/old.md: delete_not_supported"] });
    expect(checkProposal([{ path: "netlify.toml", content: null }]).ok).toBe(false);
  });
  it("one bad file fails the whole proposal and reports the first path", () => {
    const r = checkProposal([{ path: "docs/a.md", content: "ok" }, { path: ".github/workflows/x.yml", content: "on: push" }]);
    expect(r).toMatchObject({ ok: false, path: ".github/workflows/x.yml" });
  });
});

describe("contentHash (SEC-PATH-04, docs/13 §6.2)", () => {
  it("is order-independent, changes with any byte, and matches the spec formula", () => {
    const a = [{ path: "docs/b.md", content: "B" }, { path: "docs/a.md", content: "A" }];
    expect(contentHash(a)).toBe(contentHash([...a].reverse()));
    expect(contentHash(a)).not.toBe(contentHash([{ path: "docs/a.md", content: "A " }, a[0]]));
    expect(contentHash(a)).not.toBe(contentHash([{ path: "docs/c.md", content: "A" }, a[0]]));
    const canon = JSON.stringify([{ path: "docs/a.md", mode: "100644", content: "A" }, { path: "docs/b.md", mode: "100644", content: "B" }]);
    expect(contentHash(a)).toBe("sha256:" + createHash("sha256").update(canon, "utf8").digest("hex"));
    expect(contentHash(a)).toMatch(/^sha256:[0-9a-f]{64}$/);
  });
  it("ignores a client-supplied mode (always 100644)", () => {
    expect(contentHash([{ path: "docs/a.md", content: "A", mode: "100755" }])).toBe(contentHash([{ path: "docs/a.md", content: "A" }]));
  });
});

describe("redFlags (SEC-PATH-06) and isExecutablePath (SEC-PATH-07)", () => {
  const ALL = [
    ["external_script", '<script src="https://cdn.evil.test/x.js"></script>'],
    ["eval", "eval('1')"], ["eval", "new Function('a', 'b')"],
    ["foreign_fetch", "fetch('https://evil.test/x')"],
    ["service_worker", "navigator.serviceWorker.register('/sw2.js')"], ["service_worker", "importScripts('x.js')"],
    ["secret_like", "key sk-ant-abc"], ["secret_like", "github_pat_x"], ["secret_like", "sb_secret_x"], ["secret_like", "service_role"],
    ["base64_blob", "A".repeat(400)],
    ["csp_meta", '<meta http-equiv="Content-Security-Policy" content="x">'], ["csp_meta", '<meta http-equiv="refresh" content="0">'],
    ["iframe", "<iframe src=x>"],
  ];
  for (const [code, content] of ALL) {
    it(`${code} on a docs path: ${content.slice(0, 40)}`, () => expect(redFlags([{ path: "docs/a.md", content }])).toEqual([code]));
  }
  const EXEC = [
    ["token_access", "localStorage.getItem('x')"], ["token_access", "document.cookie"], ["token_access", "headers.Authorization"],
    ["token_access", "supabase.auth.getSession()"], ["token_access", "createClient(url)"], ["token_access", "x.supabase.co"],
    ["approve_call", "fetch('/api/proposals/1/approve')"], ["html_sink", "el.innerHTML = x"], ["html_sink", "window.postMessage(x)"],
    ["dynamic_import", "await import('./x.js')"],
  ];
  for (const [code, content] of EXEC) {
    it(`${code} on an executable path, quiet on docs: ${content}`, () => {
      expect(redFlags([{ path: "src/app/x.js", content }])).toContain(code);
      expect(redFlags([{ path: "docs/x.md", content }])).not.toContain(code);
    });
  }
  it("each code at most once, only known codes", () => {
    const f = redFlags([{ path: "src/a.js", content: "eval(1); eval(2); el.innerHTML=1" }, { path: "src/b.js", content: "eval(3)" }]);
    expect(f).toEqual(["eval", "html_sink"]);
    for (const c of f) expect(RED_FLAG_CODES).toContain(c);
    expect(redFlags([{ path: "docs/a.md", content: "plain text" }])).toEqual([]);
  });
  it("isExecutablePath", () => {
    for (const p of ["src/a.js", "src/a.mjs", "src/a.ts", "public/index.html", "src/x.css", "public/i.svg", "public/manifest.webmanifest", "public/x.json"]) expect(isExecutablePath(p)).toBe(true);
    for (const p of ["docs/a.md", "data/rules/jp.json", "tests/a.js", "src/readme.md"]) expect(isExecutablePath(p)).toBe(false);
  });
  it("isExecutablePath (Q-3): all of src/** and public/** except .md/.txt/.csv and src/data/**.json; unknown extensions fail closed", () => {
    for (const p of ["src/a.wasm", "public/x.xml", "public/robots", "src/x.jsx", "public/icons/a.png", "src/ui/x.json", "src/data/x.js", "src/datax/a.json", "public/data/a.json"]) expect(isExecutablePath(p)).toBe(true);
    for (const p of ["src/notes.TXT", "public/a.csv", "src/a/b.md", "src/data/resources.json", "src/data/sub/deep.json", "data/rules/eu/de.json"]) expect(isExecutablePath(p)).toBe(false);
  });
});
