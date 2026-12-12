# Example 02: routing hand-offs

**Goal:** experts never call each other (CLAUDE.md, skill `handoff-protocol`). After each wave the orchestrator reads every hand-off block, checks it, and turns each `NEEDS` line into a brief for the next wave or a question for the lead. Nothing may be dropped silently.

## Files
| File | What it is |
|--|--|
| `handoffs.md` | Four hand-off blocks from the knowledge wave (NEEDS based on the experts' real reports, with two deliberate faults) |
| `route-handoffs.mjs` | Node 22 script, no dependencies: checks blocks and prints routing decisions grouped by target |
| `route-handoffs.test.mjs` | `node:test` tests |

## Routing rules shown
1. Every block has all six fields (`STATUS SUMMARY CHANGED DECISIONS NEEDS RISKS`), and STATUS is `done | blocked | partial`.
2. `NEEDS: <agent>: <what>` goes to that agent as a **task**. A NEEDS line naming yourself is a **follow-up** for your next brief. "the lead" is a **decision** for the human.
3. An **unknown agent name is a problem**, not a guess. The orchestrator fixes the name (`pwa-expert` → `pwa-mobile-expert`) before routing.
4. Any CHANGED path that is sensitive (`.claude/**`, `netlify/**`, `netlify.toml`, `.github/**`, `scripts/**`, `package.json`, `public/sw.js`) gets an automatic **security-expert review**.
5. `partial` or `blocked` is always surfaced to the lead.
6. A block that contains something that looks like a token is flagged. Never forward it; ask the lead to rotate the token.

## What the orchestrator does with the output
- Tasks for the same target in one wave are merged into **one brief** with full context: the requesting agent's finding, file paths and the source link. Subagents don't see this conversation.
- Targets whose tasks touch different files go into the **same wave** (run in parallel, one message). Two tasks that write the same file go into consecutive waves (see example 01's checker).
- Lead decisions are batched into one short list at the end of the turn, each with a recommended answer.
- What really happened in this session: the liquid-glass `@supports` fix and the Blobs/deploy-context notes were applied in the reviewed session (`.claude/skills/liquid-glass-web`, `.claude/skills/netlify-blobs`, `docs/07` §4a). The Approve-colour, real-device and docs.netlify.com items were taken to the lead.

## Verified
`node --test route-handoffs.test.mjs` gave `# pass 4`, `# fail 0` (Node v22.23.5, 2026-12-12).

`node knowledge/orchestrator/examples/02-handoff-routing/route-handoffs.mjs knowledge/orchestrator/examples/02-handoff-routing/handoffs.md` (from the repo root) printed 10 routes across 6 targets and `PROBLEM qa-engineer: NEEDS names unknown agent "pwa-expert" …`, then exited 1, as intended.
