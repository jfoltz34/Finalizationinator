import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse } from "smol-toml";
import { parseAllHeaders } from "@netlify/headers-parser";
import { parseAllRedirects } from "@netlify/redirect-parser";

const tomlPath = fileURLToPath(new URL("./netlify.toml", import.meta.url));
const cfg = parse(readFileSync(tomlPath, "utf8"));

test("build and functions config", () => {
  assert.equal(cfg.build.publish, "dist");
  assert.equal(cfg.functions.node_bundler, "esbuild");
  assert.ok(cfg.functions.included_files.includes("generated/agents.json"));
});

test("no secrets or secret-looking env names in netlify.toml", () => {
  const text = readFileSync(tomlPath, "utf8");
  for (const bad of ["sk-ant-", "github_pat_", "ANTHROPIC_API_KEY", "GITHUB_TOKEN", "SESSION_SECRET"]) {
    assert.ok(!text.includes(bad), `found ${bad}`);
  }
});

// Use Netlify's own parser so we test what the platform will actually read.
test("headers normalize via @netlify/headers-parser", async () => {
  const { headers, errors } = await parseAllHeaders({
    headersFiles: [], netlifyConfigPath: tomlPath, configHeaders: cfg.headers, minimal: true,
  });
  assert.deepEqual(errors, []);
  const byPath = Object.fromEntries(headers.map((h) => [h.for, h.values]));
  const all = byPath["/*"];
  assert.equal(all["X-Content-Type-Options"], "nosniff");
  assert.match(all["Content-Security-Policy"], /connect-src 'self'/);
  assert.match(all["Content-Security-Policy"], /frame-ancestors 'none'/);
  assert.ok(!/unsafe-inline|unsafe-eval/.test(all["Content-Security-Policy"]));
  assert.equal(byPath["/sw.js"]["Cache-Control"], "no-cache");
  assert.equal(byPath["/manifest.webmanifest"]["Content-Type"], "application/manifest+json");
  assert.equal(byPath["/api/*"]["Cache-Control"], "no-store");
});

test("redirects normalize via @netlify/redirect-parser", async () => {
  const { redirects, errors } = await parseAllRedirects({
    redirectsFiles: [], netlifyConfigPath: tomlPath, configRedirects: cfg.redirects, minimal: true,
  });
  assert.deepEqual(errors, []);
  const spa = redirects.find((r) => r.from === "/app/*");
  assert.equal(spa.status, 200);
  assert.equal(spa.force, false); // real files and functions win over the fallback
  assert.ok(redirects.every((r) => !r.from.startsWith("/api/")), "functions use config.path, not redirects");
});

test("parser rejects a broken rule (guards against typos)", async () => {
  const { errors } = await parseAllRedirects({
    redirectsFiles: [], netlifyConfigPath: undefined, configRedirects: [{ to: "/x", status: 301 }], minimal: true,
  });
  assert.equal(errors.length, 1);
  assert.match(String(errors[0].message), /Missing "from"/);
});
