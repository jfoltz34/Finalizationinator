---
name: frontend-engineering
description: 'Build the web front end: components, routing, state, forms, the streaming chat UI and the diff viewer. Use when implementing screens or front-end behaviour.'
---
# Front-end engineering

- One codebase, built by Vite into `dist/`. Small dependencies; no CDN scripts (CSP `'self'`).
- Platform-adaptive UI from one design-token set (`cross-platform-design`); detect the platform once and set `data-platform="ios|android|other"` on `<html>`.
- Vite 8 multi-page app, vanilla JS ES modules (`/`, `/auth/`, `/agents/`, `/how-it-works/`, `/resources/`, `/guide/`); shared code in `src/app/`.
- Call `/api/*` only through `src/app/api.js`, which adds `Authorization: Bearer <access_token>` (no cookies). 401 → refresh once, retry once, then `/auth/?mode=signin&next=<page>`; 403 `mfa_required` → `/auth/?mode=mfa`; 403 `step_up_required` → back to the Approve dialog; other 403 → "You're not allowed to do this."; 429 → show retry time; 5xx → friendly error with request id. Auth pages follow skill `supabase-auth-flows`.
- Page guards (for example `/agents/` for super_admin) are UX only.
- Chat: read the streamed body with a `Reader`, append text to a buffer, and update the visible message on animation frames; update the live region per sentence (see `accessibility-wcag`). Stop button aborts via `AbortController`.
- Jobs: step loop with backoff; resume on `visibilitychange`.
- Diff viewer: server-provided unified diff, rendered as text with +/− markers; never `innerHTML` or other HTML sinks (the CSP enforces Trusted Types); build the DOM with `textContent`.
- Conversations in `sessionStorage` only, cleared on sign-out. Nothing private in `localStorage` except the supabase-js session.
- Unit-test logic and components; E2E in Playwright.
