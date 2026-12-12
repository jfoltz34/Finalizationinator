Source: https://developer.mozilla.org/en-US/docs/Web/API/History_API
Read from: https://raw.githubusercontent.com/mdn/content/main/files/en-us/web/api/history_api/index.md
Read on: 2026-12-12

# History API for in-app navigation and Android back

## Facts
- `history.back()`, `forward()`, `go(n)` move through session history (`go(0)` / `go()` reloads). `history.length` is the number of entries.
- `history.pushState(state, title, url)` adds an entry; `replaceState` rewrites the current one. The `popstate` event fires when the active entry changes through back/forward/go; `event.state` is the state object passed earlier (`null` for the initial entry). MDN's example shows state `{page: 1}` reported after `back()`.
- Main thread only (not in Workers).

## For this project
- Router: `pushState` on screen change (products, destination, document pack, console), one `popstate` listener that renders from `location` + `state`. The system back gesture on Android (and the browser Back button) then maps to in-app navigation, as `mobile-platform-quirks` requires.
- Sheets and dialogs: do **not** push history for the Approve `<dialog>`; Esc/Cancel handles it. If a full-screen sheet (e.g. diff viewer) should close on Back, push a state when opening and close on `popstate`.
- Keep URLs free of secrets, chat text and proposal contents (they end up in history and Referrer-Policy is only `same-origin`).
- Netlify must serve `index.html` for client-routed paths (SPA fallback redirect): a Netlify config task for `netlify-engineer`, not covered by the page read **[verify]**.
- Scroll/focus on navigation: after a route change move focus to the new `<h1>` (tabindex=-1) and update `document.title`. This is accessibility practice from the skill `accessibility-wcag`, not from the MDN page.
- The page doesn't cover the Navigation API; stay on History for iOS/Android coverage **[verify support before adopting Navigation API]**.
