Source: https://playwright.dev/docs/best-practices , https://playwright.dev/docs/locators , https://playwright.dev/docs/trace-viewer
Read from: https://raw.githubusercontent.com/microsoft/playwright/main/docs/src/best-practices-js.md , locators.md , trace-viewer.md
Read on: 2026-12-12

# Locators and best practices

1. **Test user-visible behaviour**, not function names or CSS classes.
2. **Isolate tests**: no shared state; use `beforeEach` (or a setup project for login) rather than test order.
3. **Prefer role/label/text locators**: `getByRole('button', { name: 'Approve' })`, `getByLabel`, `getByText`, `getByTestId` as a contract fallback. Avoid long CSS/XPath. Chain and filter: `getByRole('listitem').filter({ hasText: 'E171' }).getByRole('button')`. Locators are strict: more than one match throws.
4. **Web-first assertions** that auto-retry: `await expect(loc).toBeVisible()`, `toHaveText`, `toHaveCount`. Never `expect(await loc.isVisible()).toBe(true)`.
5. **Do not test third parties**; mock with `page.route`.
6. Run on all projects; lint tests (`@typescript-eslint/no-floating-promises`); keep Playwright up to date; use sharding for speed; soft assertions (`expect.soft`) for multi-field checks.
7. Debug failures with the trace viewer: `npx playwright show-trace trace.zip` or the HTML report; it shows actions, DOM snapshots, console, network. Recording is off unless asked, so rerun the single failing test with `--trace on`.
8. Role locators double as an accessibility check: if `getByRole('button', { name })` cannot find it, a screen reader likely cannot either.
