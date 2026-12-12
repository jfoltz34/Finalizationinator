# Design decisions

Record of design choices that cross platforms (skill `cross-platform-design`). Newest last.

## D-001: Dark mode follows the system setting; no theme toggle (2026-12-12)
- **Decision:** colour scheme comes from `prefers-color-scheme` only. There is no visible theme toggle and the app never writes `data-theme`.
- **Why:** fewer controls, no stored preference, one less thing to test. Users already choose in their OS. The `[data-theme]` hooks in `src/styles/tokens/*.css` stay for QA and a design sample page only.
- **Consequence:** `theme-color` in the manifest and page heads stays one value (`#0b5394`); a per-scheme value is a later refinement [verify].

## D-002: Header navigation, one component for all platforms (2026-12-12)
- Header with brand, account area and a wrapping five-link nav; footer repeats the links. Sticky with the glass recipe from 48rem up (iOS tokens give glass, Android and neutral give tonal surfaces). On phones the header scrolls away so it never hides focus or content (WCAG 2.4.11).
- An iOS bottom tab bar and an Android navigation bar are a later step for the HIG and Material UX designers.
- **Known gap (Remy D4 #7, deferred):** on Android the header nav is not an M3 bottom navigation bar. Tracked for the Material UX designer; the five links are reachable from the header and footer meanwhile.

## D-003: Platform "other" (desktop) (2026-12-12)
- Uses the neutral token defaults; `src/styles/base.css` adds the missing roles and a dark set so desktop also follows the system.

## D-004: Auth page details (2026-12-12)
- `detectSessionInUrl: false`; `/auth/` exchanges a `?code=` exactly once. A stray code on `/` is forwarded to `/auth/?mode=callback`.
- `next` is a same-origin path in the URL for password and MFA steps. For Google and sign-up it is kept in `sessionStorage` because Supabase redirect URLs must match exactly.

## D-005: Dialogs own one history entry; guard redirects replace (2026-12-12)
- Approve and Reject dialogs push one history entry when they open; Back closes the dialog (not the page); closing any other way pops the entry (`src/pages/agents/dialogs.js`). Auth hops and guard redirects use `location.replace`, so Back never returns into a guard or a spent code.
- Colours for the browser bar: two `theme-color` meta tags, `#f5fbf7` (light) and `#0e1513` (dark).
