---
name: change-review-approval
description: Review a proposed change and present it for human Approve. Use when an agent proposes code or data changes, or before anything is committed to main.
---
# Change review and approval

Approve commits **straight to `main`** and deploys to production ([ADR-001](../../../docs/decisions.md)). Review as if it ships immediately, because it does.

Checklist:
1. **Scope:** every path is on the allow-list and off the deny-list (`path-allowlist-validation`); ≤ 10 files, size limits met.
2. **Intent:** the diff does what the rationale says and nothing else. No unrelated edits.
3. **Safety red flags:** new external `<script src>`, `eval`, `fetch` to non-self origins, base64 blobs, secret-like strings, service-worker changes. Any one of these needs security-expert review.
4. **Correctness:** JSON parses and matches its schema; rule-pack entries have `source` and `last_verified`.
5. **Freshness:** base commit is still `main` HEAD for the touched files; otherwise mark stale.
6. **Presentation to the human:** one-paragraph rationale, file list with + / − counts, risk level (content vs executable), and what Approve will do ("commit N files to main and redeploy").
7. After commit: record SHA in audit, confirm the deploy, and know the rollback (Netlify "Publish deploy" on the previous deploy, then `git revert`).
