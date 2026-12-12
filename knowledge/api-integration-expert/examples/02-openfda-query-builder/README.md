# Example 02: openFDA query builder and response handling

**Goal:** build openFDA URLs exactly as the official syntax pages describe, and turn responses into our normalized shape.

**Files:** `openfda.mjs` (`buildUrl`, `query`, `phrase`, `field`, `and`, `or`, `range`, `LIMITS`), `openfda.test.mjs`, `fixtures/food-enforcement.sample.json` (recorded-shape fixture). It reuses the client from example 01, so keep the two folders side by side.

**Why it's good** ([docs/01](../../docs/01-openfda-query-syntax.md)–[04](../../docs/04-openfda-food-event-caers.md)):
- `api_key` goes first, as the authentication page says; `+AND+`, `+OR+` with parentheses, `[a+TO+b]` ranges, `.exact` for counts.
- Enforces the documented `limit` ≤ 1000 and `skip` ≤ 25000.
- `phrase()` strips quotes so user text can't break out of a phrase (query injection).
- **404 = no matches** becomes an empty list, without a retry. The source URL in results has the key stripped.

**Verified:** `node --test openfda.test.mjs` (run from the repo layout, next to example 01) on Node 22.23.5 gave `# pass 6`, `# fail 0` (re-run by the orchestrator 2026-12-12).
