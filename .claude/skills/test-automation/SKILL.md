---
name: test-automation
description: 'Write and run automated tests: Vitest unit and function tests, msw mocks, contract fixtures and CI. Use when adding features, fixing bugs, or setting up the test pipeline.'
---
# Test automation (strategy: [10 §1](../../../docs/10-testing-and-accessibility.md))

- **Unit (Vitest):** rule evaluation, allow-list, session sign/verify, contentHash, model-alias map, agent/skill parser.
- **Function tests:** call handlers with `new Request(...)`; mock upstreams with msw; assert auth required, Origin check, 429, timeouts → 502, openFDA 404 → empty, DataWeb 503 → "token expired".
- **Schema tests:** every `data/rules/*.json` and agent file validates.
- **Contract fixtures:** `tests/fixtures/<api>/`; a weekly live check alerts on drift.
- **Never** call the real Claude API, GitHub or paid services in CI. Use mocks; live GitHub tests only against a sandbox repo.
- Every bug fix ships with a test that failed before it.
- CI (GitHub Actions): lint → typecheck → unit → function → schema → e2e on `netlify dev`. Because Approve deploys straight to `main` ([ADR-001](../../../docs/decisions.md)), CI on `main` runs after each approval and failures go to the lead immediately.
