# 01: modern Netlify function, tested directly in Node

**Goal.** Show the shape of a project function and how to test it with no Netlify runtime: default export `(req, context)`, `config.path` with a path param, `config.method`, a server-side secret read via `Netlify.env`, and a stubbed `Netlify` global.

**Files**
- `job-step.mts`: the function (`/api/jobs/:id/step`, POST). Origin check, JSON content-type check, secret presence check, bounded `maxTokens`, `Cache-Control: no-store`, request id in every error.
- `job-step.test.mjs`: 7 `node:test` cases using a real `Request`, a hand-made context and `globalThis.Netlify = { env }`.
- `package.json`: only `@netlify/functions` 7.0.0 (types), plus `typescript`/`@types/node` for the type check.

**Why this is good** (notes 01, 06): handlers are plain functions so tests need no bundler; the secret is read with `Netlify.env` and the test asserts it never appears in a response; errors carry `context.requestId` but no env names or values (skill `secrets-management`); `method` and `path` live in `config` so routing sits beside the code; types come from `@netlify/functions` `Context`/`Config`.

**Verified:** `npm i && npm test` in a clean copy: `# tests 7 # pass 7 # fail 0` (Node v22.23.5, `.mts` run natively). `npm run typecheck` (tsc `--strict`, nodenext): exit 0.
