---
name: path-allowlist-validation
description: Enforce which repository paths agents may change and validate proposed content. Use when building or testing proposals and Approve, or reviewing a proposed change's paths.
---
# Path allow-list and input validation

```js
const ALLOW = ["data/rules/**", "src/**", "public/**", "docs/**", "tests/**"];
const DENY  = [".github/**", ".claude/**", "netlify.toml", "netlify/**", "scripts/**",
               "package.json", "package-lock.json", "**/package.json", "**/.env*", "**/*.pem", "**/*.key",
               "public/sw.js", "public/_headers", "public/_redirects", "**/.git", "**/.git/**"];
```
- Enforce at proposal time **and again at approve time** (server-side; never trust the client or the model).
- Normalize before matching: reject absolute paths, `..`, `\`, `//`, NUL, percent-encoded separators, leading `-`, anything outside `^[A-Za-z0-9._/-]+$`, and symlink modes.
- **Deny wins over allow.**
- Limits: ≤ 10 files, ≤ 200 KB per file, ≤ 500 KB total, UTF-8 text only; JSON must parse; rule packs must pass their schema.
- The diff shown to the user is generated server-side from the stored proposal, and the approve request must carry its `contentHash`.
- Test with evil inputs: `../x`, `%2e%2e/x`, `.github/workflows/a.yml`, `docs/../netlify.toml`, `public/sw.js`, `src/a\..\b`.
