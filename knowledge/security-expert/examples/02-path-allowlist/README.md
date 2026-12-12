# Example 02: path allow-list for agent proposals

**Goal:** decide, server-side and at both proposal time and approve time, which repository paths an agent may change ([docs/07 §4](../../../../docs/07-agent-console-security.md)).

**Files:** `paths.mjs` (`ALLOW`, `DENY`, `LIMITS`, `checkPath`, `checkProposal`, `contentHash`, `redFlags`), `paths.test.mjs`.

**Why it's good** (see [docs/05](../../docs/05-path-allowlist-and-input-validation.md)):
- Canonicalise first, then match. Rejects dot segments, percent-encoding, backslashes, absolute paths, NUL and control characters, and anything outside a strict character set (OWASP Path Traversal and Input Validation cheat sheets: allow-list, not block-list).
- **Deny wins over allow.**
- Proposes new deny entries beyond the project doc: `public/_headers` and `public/_redirects` (Netlify reads these from the publish dir and they could weaken CSP or add proxy rewrites **[verify]**), any `.git` segment, and nested `package.json` files.
- File-count, per-file and total size limits; text only; `contentHash` binds the Approve click to exact bytes; `redFlags` flags external scripts, `eval`, foreign `fetch` and secret-like strings for a second confirmation.

**Verified:** `node --test paths.test.mjs` on Node 22.23.5 gave `# pass 52`, `# fail 0` (re-run by the orchestrator 2026-12-12).
