# 03: netlify.toml with headers, redirects and functions config, asserted by a test

**Goal.** Keep `netlify.toml` honest: parse it with a TOML parser (`smol-toml`), then run `headers` and `redirects` through Netlify's own `@netlify/headers-parser` and `@netlify/redirect-parser`, and assert the security baseline.

**Files**
- `netlify.toml`: `[build]`, `[functions]` (`node_bundler = "esbuild"`, `included_files`), `[build.environment]`, two redirects (SPA fallback `force = false`, a 301), four `[[headers]]` blocks (CSP/nosniff/Referrer-Policy/Permissions-Policy on `/*`; `/sw.js` no-cache; manifest MIME; `/api/*` no-store).
- `netlify-toml.test.mjs`: 5 tests (config values, no secret names or key patterns in the file, normalized headers incl. CSP without `unsafe-inline`/`unsafe-eval`, normalized redirects incl. no `/api/` redirects, parser rejects a rule with no `from`).
- `package.json`: `smol-toml`, `@netlify/headers-parser` 10.1.1, `@netlify/redirect-parser` 16.1.1.

**Why this is good** (note 03, skill `web-security-headers`): tests what the platform will actually parse; a typo fails CI instead of silently dropping a header; the CSP values come from the project baseline. It does not prove the deployed site serves the headers: check a deploy preview with `curl -I` too.

**Verified:** `npm i && npm test` in a clean copy: `# tests 5 # pass 5 # fail 0`.
**Not covered:** header precedence across rules (gap G8) and anything plan-gated.
