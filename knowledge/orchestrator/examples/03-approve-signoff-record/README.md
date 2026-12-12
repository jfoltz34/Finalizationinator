# Example 03: Approve sign-off record

**Goal:** Approve commits straight to `main`, and `main` deploys production (ADR-001), so there is no PR stage to catch mistakes. Before the orchestrator tells the lead "ready to Approve", it fills in one sign-off record and checks it. This example is that record and its check.

## Files
| File | What it is |
|--|--|
| `records/good-rule-pack-update.json` | A complete record: EU E171 rule-pack change, security approve, QA pass, source plus `last_verified` plus QA-lead sign-off, rollback, smoke test, lead approves last |
| `records/bad-sensitive-and-unreviewed.json` | A realistic bad record, blocked for 9 reasons |
| `check-signoff.mjs` | Node 22 script, no dependencies |
| `check-signoff.test.mjs` | `node:test` tests |

## What a record must show (and why)
| Check | Why |
|--|--|
| `base_sha` is a full 40-hex SHA | The commit updates the ref with `force:false` against this SHA, so a concurrent change fails instead of being overwritten (skill `github-rest-commits`) |
| Every path normalized, on ALLOW, not on DENY | docs/07 §4, where deny wins. `netlify.toml`, `.github/**`, `.claude/**`, `public/sw.js` and `package.json` are reviewed-session only |
| ≤ 10 files, ≤ 200 KB each, ≤ 500 KB total | docs/07 §4 limits |
| security-expert `approve` and qa-engineer `pass` | CLAUDE.md "Reviews" |
| Rule packs: sources, `last_verified`, human QA-lead sign-off | CLAUDE.md: regulatory content is research, not legal advice |
| Rollback: instant Netlify publish of the previous deploy, then `git revert` | skill `release-signoff` |
| Smoke test listed | Run right after the deploy |
| Lead approval timestamp after the last review | The human approves what was reviewed, not an earlier version |

The checker's ALLOW/DENY lists are copies of docs/07 §4. If that section changes, change them too.

## Verified (Node v22.23.5, 2026-12-12)
- `node --test check-signoff.test.mjs` gave `# pass 4`, `# fail 0`.
- `node check-signoff.mjs records/good-rule-pack-update.json` printed `READY: present to the lead for Approve` and exited 0.
- `node check-signoff.mjs records/bad-sensitive-and-unreviewed.json` printed 9 `BLOCK` lines and `NOT READY: 9 blocking issue(s)`, then exited 1. The 9 blocks: a branch name used as the SHA; `netlify.toml` on DENY; a `..` path to `.github`; a 912 KB file; the total size; no security review; no rollback; no smoke test; the lead approved before QA.
- The first run caught a bug in this checker's own glob conversion (`docs/**` became `docs/.[^/]*`). It is fixed now, and that is why the good-record test exists.
