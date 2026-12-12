# Example 03: Approve → one atomic commit on `main`

**Goal:** the last step of Approve (ADR-001): commit a multi-file proposal to `main` as **one** fast-forward commit with the fine-grained token, or change nothing ([docs/05](../../docs/05-github-git-database-commits.md), [06](../../docs/06-fine-grained-pat-and-rate-limits.md)).

**Files:** `commit.mjs` (`commitToMain`, `CommitError`; no dependencies), `mock-github.mjs` (an in-memory Git Database API that enforces the documented rules: fast-forward-only `PATCH` unless `force`, `sha` *or* `content`, `sha:null` deletes, deleting a missing file fails, `User-Agent` required), and `commit.test.mjs`.

**Flow:** get ref → **refuse if main ≠ the reviewed base SHA** → get commit → create tree (`base_tree`, content inline, `sha:null` deletes) → create commit (`parents:[head]`) → update ref with `force:false`.

**What the tests prove (8):**
- Happy path: update, create and delete land in one commit; untouched files are kept; the exact 5 requests are made with the documented headers and `force:false`.
- Main moved since review: `stale`, and nothing is written.
- Race (main moves after the tree is created): GitHub's 422 becomes `conflict` ("nothing was changed") and main keeps the other commit.
- Denied or malformed paths are rejected **before any network call**: `netlify.toml`, `.github/**`, `public/sw.js`, `..`, paths outside ALLOW, a nested `package.json`.
- Mismatched action and content, or a non-SHA base, is `invalid`.
- A bad token gives `auth`, and the token appears in no error.
- 403 with `x-ratelimit-remaining: 0` gives `rate_limited` with a wait time.
- Deleting a missing file fails at the tree step, and main is untouched.

**Run:** `npm test`

**Verified:** `# pass 8`, `# fail 0` (Node 22.23.5, 2026-12-12). The token in the tests is a fake (`github_pat_TEST_ONLY_…`).
