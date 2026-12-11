---
name: handoff-protocol
description: How every agent on this team receives work from and returns work to the orchestrator. Use at the start and end of every task, and whenever work belongs to another expert.
---
# Hand-off protocol

Experts never call each other. **All hand-offs go through `orchestrator`.**

## When you receive a task
Read the brief: goal, inputs (files, ADRs), done-criteria, owner, reviewers, deadline. If something is missing or ambiguous, say so in your result instead of guessing.

## When you finish, return exactly this block
```
STATUS: done | blocked | partial
SUMMARY: 1–3 sentences
CHANGED: repo-relative paths (or "none")
DECISIONS: choices you made that others must know
NEEDS: work for another expert → "<agent-name>: <what and why>" (one line each)
RISKS: open questions, [verify] items, anything a reviewer must check
```

## Rules
- Stay in your lane: if work belongs to another role, put it under NEEDS. Don't do it yourself.
- Follow the ADRs in `docs/decisions.md`. If one blocks you, report it under NEEDS for `orchestrator`; don't work around it.
- Never put secrets in files, messages or logs.
- Cite sources (doc path or official URL) for facts others will rely on.
