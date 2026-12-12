# Example 03: eCFR URL builders and XML heading extraction

**Goal:** fetch current 21 CFR text (e.g. part 111) for the QA pack and cite it correctly.

**Files:** `ecfr.mjs` (`ecfrUrls`, `fetchXml`, `sectionHeading`, `latestIssueDate`), `ecfr.test.mjs`, `fixtures/title-21-part-111-section-1.sample.xml`.

**Why it's good** ([docs/05](../../docs/05-ecfr-api.md)):
- URL builders follow the documented Versioner paths and validate every segment (date, title, part, section), so user input can't inject paths or query strings.
- `fetchXml` sends `Accept-Encoding: gzip`, which the eCFR page says is required for full XML, and handles a gzipped body.
- `latestIssueDate` reads `titles.json` so we never ask for a date past a title's latest issue.

**Caveats:** the `part`/`section` subset parameter names and the exact `titles.json` field shape are **[verify]** (not in the page text read); the test marks the shape as assumed.

**Verified:** `node --test ecfr.test.mjs` on Node 22.23.5 gave `# pass 4`, `# fail 0` (re-run by the orchestrator 2026-12-12).
