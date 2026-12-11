# 10 — Testing and accessibility

## 1. Test layers
| Layer | Tool | What |
|-------|------|------|
| Unit | Vitest | Rule-pack evaluation (product × country → required documents), allow-list/path normalization (including evil paths `../`, `%2e%2e/`, `.github/workflows/x.yml`, `public/sw.js`), session cookie sign/verify/expiry, contentHash canonicalization, model-alias map, `.claude/agents` parser |
| Schema | Ajv | Every `data/rules/*.json` validates; every agent file has name/model; run in CI and in the approve function |
| Function | Vitest + mocked `fetch` (msw) | Each `/api/*` handler: auth required, Origin check, rate limit, upstream timeout → 502, openFDA 404 → empty list, DataWeb 503 → "token expired" message |
| Contract | Recorded fixtures | Saved real responses from eCFR, openFDA, HTS, DataWeb; a weekly scheduled job re-runs one live request per API and alerts on shape changes |
| Claude | Mocked SDK in CI; small live **eval set** run manually | Tool-loop handling (tool_use → tool_result, pause_turn, max_tokens, refusal), streaming parser; evals: "does the EU agent cite Reg. 2022/63 for E171?" |
| GitHub | Mock in CI; live tests only against a **separate sandbox repo** with its own token | Fast-forward success, 422 conflict → stale, deny-listed path rejected at approve time |
| E2E | Playwright (`--trace off` by default) on `netlify dev` and on Deploy Previews | Login, list agents, chat streams, start job → poll → proposal → approve (sandbox repo), offline mode shows cached regulations |
| Devices | Playwright device emulation (iPhone, Pixel) + **real devices** | Install flow on Android Chrome (`beforeinstallprompt`), iOS Add to Home Screen, standalone display, update banner |
| PWA | Chrome DevTools → Application (Manifest, Service Workers), manual checklist | Lighthouse ≥ 12 **dropped the PWA category**, so check installability manually or with a small Playwright script that reads the manifest and SW registration |
| Security | `npm audit`, secret scanning (Netlify + GitHub), a check that no env var name appears in `dist/` | |
| Performance | Lighthouse (performance, a11y, best practices) in CI on the Deploy Preview URL | |

CI: GitHub Actions runs lint, unit, schema, function and e2e tests (against `netlify dev`) on every PR. Netlify Deploy Previews give a URL for manual QA. Keep `main` green; the approve endpoint can refuse to commit if the last CI run on `main` failed (optional).

## 2. Accessibility target: WCAG 2.2 AA
- **Automated:** `@axe-core/playwright` on every page in E2E (zero serious/critical violations). It catches about a third of issues, so manual checks are also needed.
- **Manual:** VoiceOver (iOS Safari + installed PWA), TalkBack (Android Chrome), keyboard-only on desktop, 200 % zoom / 320 px reflow, Windows High Contrast / forced colours.
- **Specific to this app:**
  - Chat log: `role="log"` + `aria-live="polite"`. **Don't announce every token.** Buffer streamed text and update the live region per sentence or on completion; give a "Stop" button with a clear label.
  - Job progress: `role="status"` with step text ("Step 3 of ~8: reading 21 CFR 111"), not a spinner alone.
  - Proposal diff: real text (not images), added/removed lines marked with `+`/`−` symbols and visually hidden "added"/"removed" labels, **not colour alone** (1.4.1); horizontally scrollable code region is focusable (`tabindex="0"`) with a label.
  - Approve dialog: native `<dialog>` with `showModal()`, focus moves into it, Escape cancels, focus returns to the Approve button; the dialog text names the repository, branch and file count.
  - Login: labelled fields, `autocomplete="current-password"`, paste allowed (3.3.8 Accessible Authentication), errors announced and linked with `aria-describedby`.
  - Target size ≥ 24 × 24 CSS px (2.5.8); aim for 44 × 44 on touch.
  - Focus not obscured by sticky headers or the iOS install banner (2.4.11).
  - Respect `prefers-reduced-motion` and `prefers-color-scheme`; contrast ≥ 4.5:1 text, 3:1 UI components.
  - `lang` attribute on the page and on any foreign-language label preview blocks (`lang="ja"`, `lang="zh-Hans"`, `lang="ko"`, `lang="de"` …) so screen readers switch voices.
  - Generated document packs (PDF/DOCX): tagged PDF with headings, table headers, document language and title set.
- **Offline/install UI:** the iOS "Add to Home Screen" help card must be dismissible and not trap focus.
