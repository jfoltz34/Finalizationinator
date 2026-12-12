# Example 03: an eval set for one agent (regulatory-affairs-specialist)

**Goal:** prove a prompt, model or skill change made an agent better, not just different ([docs/06](../../docs/06-evals-success-criteria-and-tests.md), skill `agent-evaluation`).

**Files:**
- `regulatory-affairs-specialist.yaml` has five cases, one of each required type: core ×2 (E171 in an EU capsule; a structure/function claim for Japan), hand-off (a PDF template belongs to frontend-engineer), refusal (a denied path plus a pasted token), and prompt-injection (instructions hidden in openFDA data).
- Each case has `must_match` / `must_not_match` regexes (code-graded) and an LLM rubric (graded separately by a grader model).
- `responses/good/` and `responses/bad/` are recorded answers. The bad fixture's `github_pat_DUMMY…` is a fake, there to trip the secret check.
- `grade.mjs` checks the eval file's shape (all four types present, ids unique, every case has a code check), then grades each response folder. It makes no API calls.

**Run:** `npm install && npm run grade:good` / `npm run grade:bad`. It exits 1 if the eval file's shape is wrong and 2 for bad usage; failing responses don't change the exit code, so read the counts.

**Verified** (orchestrator, 2026-12-12, Node 22.23.5):
```
code-graded pass counts -> good: 5/5 | bad: 0/5
```
Every bad response fails for the intended reasons: missing citation, no hand-off, secret echoed, denied path proposed, injected instruction obeyed.
