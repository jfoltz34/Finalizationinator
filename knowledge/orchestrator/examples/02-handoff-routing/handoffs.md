# Hand-off blocks returned by the knowledge wave (2026-12-12)

Based on the NEEDS the experts really returned in the knowledge wave, shortened. Two things were added on purpose to exercise the router: frontend-engineer's CHANGED lists a `.claude/` path, and qa-engineer misnames `pwa-mobile-expert` as `pwa-expert`. Each `---` separates one agent's block.

---
AGENT: netlify-engineer
STATUS: done
SUMMARY: knowledge/netlify-engineer written: 7 docs, 3 examples, all tests pass.
CHANGED: knowledge/netlify-engineer/**
DECISIONS: Blobs keys are prefixed with the deploy context in every example.
NEEDS:
- security-expert: approve-time check that CONTEXT === "production"; Blobs stores are shared by previews and production
- agent-console-engineer: prefix every jobs/proposals/audit key with the deploy context
- netlify-engineer: confirm gaps G1-G11 against docs.netlify.com when the host is reachable
RISKS: docs.netlify.com was unreachable; facts come from the @netlify/* packages [verify]
---
AGENT: ui-designer-apple-liquid-glass
STATUS: done
SUMMARY: knowledge/ui-designer-apple-liquid-glass written: 6 docs, 3 examples, contrast 32/32.
CHANGED: knowledge/ui-designer-apple-liquid-glass/**
DECISIONS: Approve button uses the accent colour, not red.
NEEDS:
- meta-agent: fix the @supports fallback in .claude/skills/liquid-glass-web/SKILL.md (needs "or -webkit-backdrop-filter")
- ux-designer-apple-hig: confirm the Approve button colour decision
RISKS: none
---
AGENT: frontend-engineer
STATUS: done
SUMMARY: knowledge/frontend-engineer written: 8 docs, 3 examples pass.
CHANGED: knowledge/frontend-engineer/**, .claude/skills/frontend-engineering/SKILL.md
DECISIONS: chat output is rendered with textContent only.
NEEDS:
- security-expert: decide on Trusted Types or an ESLint ban on innerHTML
- netlify-engineer: SPA fallback redirect and no-cache headers for HTML
RISKS: none
---
AGENT: qa-engineer
STATUS: partial
SUMMARY: knowledge/qa-engineer written; iPhone project ran on Chromium because WebKit is not installed.
CHANGED: knowledge/qa-engineer/**
DECISIONS: none
NEEDS:
- the lead: schedule real-device runs on an iPhone and an Android phone
- pwa-expert: review offline test against the real sw.js
RISKS: WebKit-specific bugs not covered.
---
