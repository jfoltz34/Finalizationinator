# 03 axe accessibility check: failing page fixed

**Goal:** show an axe scan with `@axe-core/playwright` that fails on a bad page and passes on the fixed one.

**Files:** `pages.mjs` (`bad` and `good` HTML), `a11y.spec.ts`, `playwright.config.ts`, `package.json`.

**Defects in `bad` and their fixes:** missing `lang` on `<html>` (`html-has-lang`) -> `lang="en"`; image with no alt (`image-alt`) -> `alt=""` (decorative); input with no label (`label`) -> wrapped in `<label>`; grey `#aaa` button text on white (`color-contrast`) -> `#1a1a1a`; also added `<main>`/`<h1>` landmarks.

**Why good** (docs/04): `withTags` WCAG A/AA; assertion `violations` equals `[]`; results attached via `testInfo.attach`; a scoped `.include('main')` scan filtered to serious/critical. Remember automation finds only part of the issues; manual passes still required.

Verified: `cd examples/03-axe-accessibility && PW_CHROMIUM=/opt/pw-browsers/chromium npx playwright test --trace off` -> `3 passed (2.4s)`; the bad page logged `violations: color-contrast, html-has-lang, image-alt, label`; the fixed page returned zero (@axe-core/playwright 4.14.1).
