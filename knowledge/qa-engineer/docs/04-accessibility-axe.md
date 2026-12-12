Source: https://playwright.dev/docs/accessibility-testing , https://github.com/dequelabs/axe-core-npm/tree/develop/packages/playwright
Read from: https://raw.githubusercontent.com/microsoft/playwright/main/docs/src/accessibility-testing-js.md , https://raw.githubusercontent.com/dequelabs/axe-core-npm/develop/packages/playwright/README.md
Read on: 2026-12-12

# Accessibility testing with axe

- Install `@axe-core/playwright`. Import: `import AxeBuilder from '@axe-core/playwright'` (default export in the Playwright docs; the package README shows `const { AxeBuilder } = require(...)`; both worked, I used the default import with 4.14.1).
- `await new AxeBuilder({ page }).analyze()` scans the page **in its current state**; `results.violations` is the array to assert empty. Wait for the state first (open the dialog, show the error) then scan.
- Narrow: `.include('#region')` / `.exclude('#known')` (chain; arrays with several selectors are not supported). `exclude` skips all rules on that subtree.
- Standards: `.withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa'])` (docs list these four). I added `wcag22aa` in the example; check axe's tag list before relying on it **[verify]**.
- Known issues: prefer `.disableRules(['rule-id'])` or `.exclude()` with a ticket reference over snapshotting the whole violations array (fragile, contains HTML snippets). Better: snapshot only rule ids/targets.
- `.withRules(...)`, `.options(...)`: later calls override earlier ones.
- Attach full results for debugging: `testInfo.attach('axe', { body: JSON.stringify(results), contentType: 'application/json' })`.
- Share config (common tags, shared exclusions) in a **test fixture**.
- **Limit (stated in docs):** automation finds only some problems; keep the manual VoiceOver/TalkBack/keyboard passes from skill `accessibility-testing`.
- Project use: scan every route and key state (dialog open, error shown, chat streaming) on the iPhone and Pixel projects, plus `colorScheme: 'dark'`, `forcedColors: 'active'`, `reducedMotion: 'reduce'`. Gate: zero serious/critical (assert on `impact`) — the docs themselves assert zero violations of any impact.
- axe cannot judge contrast over `backdrop-filter` glass or images reliably (reports "incomplete"); handle with manual spot checks **[verify against axe docs; not read]**.
