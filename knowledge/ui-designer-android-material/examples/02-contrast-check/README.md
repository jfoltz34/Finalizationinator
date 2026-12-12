# 02: contrast gate for the generated scheme

**Goal:** fail the build if any on-colour pair drops below WCAG 2.x thresholds: 4.5:1 text, 3:1 non-text UI parts (outline, focus colour).

**Files:** `check-contrast.mjs`, `output.txt` (recorded run).

**Why it is good:** matches the accessibility-wcag skill. Checks 24 pairs x light and dark, including all surface-container levels and `outline` on `surface` (1.4.11). Lowest results: light outline 4.29:1, dark outline 5.84:1. Not covered: `outline-variant` (decorative dividers only; must not carry meaning), disabled-state colours (exempt from WCAG but still design them), and any success/warning tokens we add.

Verified: `node check-contrast.mjs` (after example 01's `npm run generate`) -> `all pairs pass`, exit 0, 48 PASS lines.
