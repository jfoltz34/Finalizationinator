---
name: frontend-engineering
description: 'Build the web front end: components, routing, state, forms, the streaming chat UI and the diff viewer. Use when implementing screens or front-end behaviour.'
---
# Front-end engineering

- One codebase, TypeScript, built by Vite into the publish dir. Small dependencies; no CDN scripts (CSP `'self'`).
- Platform-adaptive UI from one design-token set (`cross-platform-design`); detect the platform once and set `data-platform="ios|android|other"` on `<html>`.
- Fetch only `/api/*`, with `credentials: "same-origin"`; handle 401 → login, 429 → show retry time, 5xx → friendly error with request id.
- Chat: read the streamed body with a `Reader`, append text to a buffer, and update the visible message on animation frames; update the live region per sentence (see `accessibility-wcag`). Stop button aborts via `AbortController`.
- Jobs: step loop with backoff; resume on `visibilitychange`.
- Diff viewer: server-provided unified diff, rendered as text with +/− markers; never `innerHTML` model output (use `textContent` or a sanitizer).
- Conversations in `sessionStorage` only.
- Unit-test logic and components; E2E in Playwright.
