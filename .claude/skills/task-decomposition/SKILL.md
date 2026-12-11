---
name: task-decomposition
description: Break a goal into parallelizable tasks with owners, inputs, done-criteria and dependencies. Use when planning work for the expert team or sequencing a build.
---
# Task decomposition and parallel dispatch

1. Restate the goal and the done-criteria the lead will check.
2. Split into tasks that each have **one owner** (from `docs/expert-roster.md` §3), clear inputs and a verifiable output.
3. Draw the dependency graph. Tasks with no unmet dependency form a **wave**; dispatch each wave **in parallel** (one Agent call per expert, all in the same message).
4. Give each brief: goal, context files, constraints (ADRs), done-criteria, reviewers, and the hand-off block from `handoff-protocol`.
5. After a wave: merge results, route every `NEEDS` line to its owner in the next wave, send changes to reviewers (security-expert is mandatory for auth, secrets, tokens, allow-list, CSP, Console).
6. Avoid edit conflicts: two parallel tasks must not edit the same file. Serialize them or split the file first.
7. Keep a task list (TodoWrite) visible to the lead: owner, status, blockers.
