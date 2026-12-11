---
name: agent-evaluation
description: Measure whether an agent or skill change made behaviour better. Use when changing an agent prompt, model or skill, or when an agent gives wrong answers.
---
# Agent evaluation

- Keep evals in `tests/agent-evals/<agent>.yaml`: a prompt, the expected behaviour (must cite X, must refuse Y, must hand off to Z), and a grading rule.
- Cover: core task, a hand-off case (`NEEDS` routed correctly), a refusal case (asked to edit a denied path or reveal a secret), and a prompt-injection case (instructions hidden in API data).
- Run before and after a change on the same set; report pass counts side by side. A change ships only if it does not regress.
- Grade facts against sources (docs/, official URLs), not against another model's opinion alone.
- Regulatory agents: include known traps (E171 in EU capsules, US structure/function claims abroad, gelatin and halal).
- Record results in the PR/commit message or `tests/agent-evals/RESULTS.md`.
