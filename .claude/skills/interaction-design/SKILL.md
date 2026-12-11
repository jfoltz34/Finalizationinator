---
name: interaction-design
description: 'Design task flows and interactions: product → country → document pack, and the Agent Console chat, job and approval flows. Use when designing a new flow or reviewing usability.'
---
# Interaction and information design

Core flows:
1. **Document pack:** choose product → choose destination(s) → see required documents (have / missing / needs verification) → fix gaps → export pack.
2. **Regulation lookup:** search a rule or CFR section → see text, source and last-verified date.
3. **Agent Console:** pick an agent → chat (streamed) → optionally "Run as task" → watch steps → review proposal → Approve/Reject.

Principles:
- One primary action per screen; progressive disclosure for detail.
- Always show **where data came from and how fresh it is**.
- Approve is high-stakes (straight to production, [ADR-001](../../../docs/decisions.md)): a review screen with the file list and diff, then a confirm sheet naming repo, branch and file count. Never one-tap.
- Long work shows step-by-step progress with text, a Stop control, and survives the phone sleeping.
- Errors say what happened and what to do next.
- Validate flows with quick prototypes and the real users (the QA team).
