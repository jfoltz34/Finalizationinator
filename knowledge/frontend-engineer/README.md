# Knowledge: frontend-engineer

Reference notes and tested examples for the front end of the supplement-export QA PWA (Vite + TypeScript, Agent Console UI, Approve dialog, accessibility). Every note says which doc it came from and when it was read (2026-12-12). Facts I could not confirm are marked **[verify]**.

## Docs
| File | Summary |
|------|---------|
| `docs/01-streaming-fetch-and-abort.md` | Read a streamed `fetch` body with `getReader()`/`for await`, decode with `TextDecoderStream`, stop with `AbortController`. |
| `docs/02-dialog-element-and-focus.md` | `<dialog>.showModal()`: inert background, Esc, `autofocus`, `returnValue`; safe default focus for Approve. |
| `docs/03-safe-rendering-textcontent.md` | `textContent` vs `innerHTML` (XSS); rules for rendering model output and diffs. |
| `docs/04-live-regions-and-log-role.md` | `role="log"`, `role="status"`, `aria-live`, `aria-atomic`: how to announce chat and job progress. |
| `docs/05-wcag-focus-and-target-size.md` | WCAG 2.2 Focus Visible, Focus Not Obscured, Focus Appearance, Target Size (Minimum). |
| `docs/06-css-custom-properties-and-safe-area.md` | Tokens as custom properties, `var()` limits, `env(safe-area-inset-*)`. |
| `docs/07-history-api-navigation.md` | `pushState`/`popstate` for in-app routing and Android back. |
| `docs/08-vite-build-and-assets.md` | Vite build target, `public/` vs imported assets, hashing, `VITE_` env exposure, preload errors. |

## Examples (all run and passing)
| Folder | Summary |
|--------|---------|
| `examples/01-streaming-chat-reader/` | Stream reader that buffers per sentence into a `role="log"` region, rAF-throttled partial text, Stop via `AbortController`; Node test and Playwright test against a local `node:http` stream. |
| `examples/02-safe-diff-renderer/` | Unified diff rendered with `textContent`, +/− markers and hidden Added/Removed labels; Playwright proves an injected `<img onerror>` stays text. |
| `examples/03-accessible-approve-dialog/` | `showModal()` Approve dialog: focus in (on Cancel), Esc closes, focus back to trigger, background inert; Playwright verified. |

Run from each folder with `npm test` (Node 22; Playwright resolved from the global install in this sandbox, so use a devDependency in the real repo).

## Sources read (all on 2026-12-12, via raw.githubusercontent.com mirrors of the official repos)
- MDN (`mdn/content`): Streams API / Using readable streams; TextDecoderStream; AbortController; `<dialog>`; Node.textContent; Element.innerHTML; History API; ARIA live regions guide; ARIA `log` role; CSS custom properties guide; `env()`.
- Vite (`vitejs/vite` docs/guide): index (Getting Started), build, assets (static asset handling), env-and-mode.
- WCAG Understanding docs (`w3c/wcag`): 2.4.7 Focus Visible (20/), 2.5.8 Target Size Minimum, 2.4.11 Focus Not Obscured Minimum, 2.4.13 Focus Appearance (22/).

## Gaps
- Fetched but not used: MDN `aria-live` attribute page (the live-regions guide covered it).
- Not read: Vite `features.md` details (CSS, dynamic import, workers) beyond the four guide pages; the Vite config reference (`build-options`, `shared-options`); MDN `AbortSignal`, `ReadableStream` reference, `aria-busy`, `inert`, Navigation API, `prefers-reduced-transparency`; WCAG 1.4.3 / 1.4.11 / 2.5.5 pages; Trusted Types page. Anything about them is **[verify]**.
- Not checked: cross-browser behaviour. Focus return after `<dialog>` close was tested in Chromium only. Screen-reader announcements were not tested with VoiceOver/TalkBack (only DOM mutations and the accessibility tree).
- `viewport-fit=cover` requirement for safe-area insets comes from repo skill `mobile-platform-quirks`, not from a page read here.
- Sentence segmentation for CJK (`Intl.Segmenter`) not researched.
- Unreachable per the brief (not needed): developer.mozilla.org, w3.org, web.dev.
