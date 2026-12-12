# Decisions (ADR log)

Decisions made by the project lead. Agents build against these; changing one needs a new entry here and the lead's approval.

## ADR-001: Approve commits straight to `main` (2026-12-11)
**Decision:** When the user clicks **Approve** in the Agent Console, the Netlify Function makes **one atomic, fast-forward commit directly to `main`** (Git Database API, [09 Option B](09-github-commits.md)). The push triggers the Netlify production deploy. There is no branch, pull request or second approval.

**Consequences**
- `main` must accept direct pushes from the token owner: no "require a pull request" branch rule on `main`. Keep "block force pushes" and "block deletion" on.
- No Deploy Preview stands between Approve and production, so the safety net is: server-side allow-list re-check at approve time, the content-hash binding, the red-flag scan with a second confirmation ([07](07-agent-console-security.md)), CI on `main` after the fact, and **fast rollback** (Netlify "Publish deploy" on the previous deploy, then `git revert`).
- The PR flow ([06](06-agent-console.md), [09 Option C](09-github-commits.md)) is **not built**. The token does **not** get the Pull requests permission.

## ADR-002: Stay on the Netlify Free plan (2026-12-11)
**Decision:** Build for the **Free** plan. Anything that needs a paid plan must have a Free-plan path, or be left out.

**Consequences** (plan features change often: `netlify-engineer` confirms each **[verify]** item on Netlify's pricing and docs pages before relying on it)
- **Long agent jobs:** design for the case where **background functions are not available on Free** **[verify]**. The default runner is the **step loop**: the browser calls `POST /api/jobs/:id/step` repeatedly; each call runs one bounded agent step (one Claude call + its tool calls) inside the synchronous time limit and saves state to Blobs ([08](08-long-running-agent-jobs.md)). If background functions turn out to be available on Free, they can be switched on later behind the same job API.
- ~~**Password gate:** Netlify's site-wide password protection is a paid feature, so **the app's own gate is the only gate** ([07 §1](07-agent-console-security.md)).~~ **Superseded by [ADR-004](#adr-004-sign-in-with-supabase-auth-replacing-the-shared-password-gate-2026-12-12) (2026-12-12):** the shared password gate is retired. Sign-in is Supabase Auth; the Functions' own per-request checks are still the only gate (Netlify's paid password protection stays unused).
- **Rate limiting:** don't depend on Netlify's declarative rate-limit rules **[verify Free availability]**; the Blobs counters are the primary limiter.
- **Environment variables:** per-deploy-context values and the "contains secret values" flag may be paid-only **[verify]**. Keep secrets in Functions scope, keep secret scanning on, and **don't give Deploy Previews a GitHub token at all** (if per-context values aren't available, the approve function refuses to run unless `CONTEXT === "production"`).
- **Usage caps:** Free has monthly limits (function invocations/compute, bandwidth, build minutes) and the site can be paused when they are exceeded. Cache API responses in Blobs, poll jobs with backoff, and keep agent steps short.
- Netlify Blobs, Functions (synchronous and streaming), scheduled functions and Deploy Previews are assumed available on Free **[verify]**.

## ADR-003: GitHub access through a fine-grained personal access token (2026-12-11)
**Decision:** The Approve function authenticates to GitHub with a **fine-grained personal access token**, not a GitHub App.

**Token settings:** resource owner = repo owner; **Only select repositories → `Finalizationinator`**; Repository permissions **Contents: Read and write** only (Metadata read is automatic); **expiration ≤ 90 days**; stored as Netlify env var `GITHUB_TOKEN` (Functions scope), production only.

**Consequences**
- Commits are authenticated as the token owner. Agent identity goes in the commit message trailers (`Agent:`, `Proposal:`).
- Someone must rotate the token before it expires. The app shows a clear "GitHub token expired" message on 401, and `qa-engineer`'s release checklist includes the expiry date.
- A GitHub App remains the upgrade path if the token's tie to a person or its manual rotation becomes a problem.
