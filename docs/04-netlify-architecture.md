# 04 — Architecture: static Netlify site + Netlify Functions

> Sources: Netlify docs on static deploys, Functions, background functions, streaming, environment variables, Blobs, file-based config, build hooks.
> These pages could not be fetched from the research environment on 2026-12-11. Numbers below are from prior knowledge and are **[verify]**: Netlify changed function limits more than once. Re-check the "Functions overview / limits" page before relying on any timeout.

## 1. Shape
```
Browser / installed PWA (static files from Netlify CDN)
   │  same-origin fetch, HttpOnly session cookie
   ▼
Netlify Functions (/api/*)  ── env vars: ANTHROPIC_API_KEY, GITHUB_TOKEN, APP_PASSWORD_HASH, SESSION_SECRET, OPENFDA_API_KEY, DATAWEB_TOKEN
   ├── data proxies: eCFR, openFDA, HTS, DataWeb  (cache → Netlify Blobs)
   ├── docs: build document packs from rule packs + product data
   ├── agents: list / chat (streaming) / jobs (background) / proposals / approve
   └── auth: login / logout / session
   ▼
Netlify Blobs (stores: cache, jobs, proposals, audit, ratelimit)
GitHub repo (source of truth for code, .claude/agents, data/rules) ── push to main ⇒ Netlify auto-deploy
```

## 2. Repository layout (proposal)
```
/                     package.json, netlify.toml
/public               index.html, manifest.webmanifest, sw.js, icons/   (published dir)
/src                  front-end source (vanilla TS or a light framework; built by Vite into /public or /dist)
/netlify/functions    *.mts  (one file per endpoint)
/netlify/functions/agent-run-background.mts   long agent jobs (15-min background function)
/data/rules           country rule packs (JSON)  ← agents may propose edits
/.claude/agents       agent definitions (*.md with YAML front matter)
/scripts/build-agents.mjs   parses .claude/agents/*.md at build time → netlify/functions/_generated/agents.json (served only by the gated /api/agents function)
/docs                 this research
/tests                unit, function, e2e (Playwright)
```

## 3. `netlify.toml` (starting point)
```toml
[build]
  command = "npm run build"        # runs scripts/build-agents.mjs then vite build
  publish = "dist"

[functions]
  node_bundler = "esbuild"
  included_files = [".claude/agents/**", "data/rules/**"]

[[redirects]]
  from = "/api/*"
  to = "/.netlify/functions/:splat"
  status = 200

[[headers]]
  for = "/*"
  [headers.values]
    Content-Security-Policy = "default-src 'self'; connect-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
    X-Content-Type-Options = "nosniff"
    Referrer-Policy = "same-origin"
    Permissions-Policy = "camera=(self), geolocation=()"

[[headers]]
  for = "/manifest.webmanifest"
  [headers.values]
    Content-Type = "application/manifest+json"

[[headers]]
  for = "/sw.js"
  [headers.values]
    Cache-Control = "no-cache"
```
Modern functions can instead declare their route in code: `export const config = { path: "/api/agents/chat" }`, which avoids the redirect.

## 4. Function style (modern Netlify Functions, Web-standard Request/Response)
```ts
// netlify/functions/hts-search.mts
import type { Context, Config } from "@netlify/functions";
import { getStore } from "@netlify/blobs";

export default async (req: Request, context: Context) => {
  const q = new URL(req.url).searchParams.get("q")?.trim();
  if (!q) return Response.json({ error: "q required" }, { status: 400 });
  const cache = getStore("cache");
  const key = `hts:${q.toLowerCase()}`;
  const hit = await cache.get(key, { type: "json" });
  if (hit) return Response.json(hit);
  const r = await fetch(`https://hts.usitc.gov/reststop/search?keyword=${encodeURIComponent(q)}`,
                        { signal: AbortSignal.timeout(8000) });
  if (!r.ok) return Response.json({ error: "HTS unavailable" }, { status: 502 });
  const data = await r.json();
  await cache.setJSON(key, { data, fetchedAt: new Date().toISOString(), source: r.url });
  return Response.json({ data });
};
export const config: Config = { path: "/api/hts/search" };
```
Env vars: `Netlify.env.get("ANTHROPIC_API_KEY")` (or `process.env`).

## 5. Limits that shape the design [verify all]
| Kind | Time limit | Notes |
|------|-----------|-------|
| Synchronous function | Short. Historically **10 s default, raisable to 26 s**; check current docs | Must not wait on a multi-step agent loop |
| Streaming response | Same execution limit as sync; response size cap (~20 MB) | Good for **one** Claude turn streamed token-by-token |
| **Background function** (`*-background` filename suffix) | **15 minutes** | Caller gets **202 immediately**; no response body, so results go to Blobs |
| Scheduled function | ~30 s | Nightly eCFR change check, DataWeb token-expiry check |
| Edge function | Small CPU budget per request | Not for LLM work |
| Payload | ~6 MB sync request/response; background request body much smaller (~256 KB) | Pass a job id, not the whole conversation |

## 6. Environment variables
- Set in Netlify UI or CLI (`netlify env:set NAME value`) with **scopes**. Give secrets the **Functions** scope only (not Builds unless needed) so they never enter the build output.
- Mark them **"Contains secret values"** where available. Netlify's **secret scanning** fails a build if a secret value appears in the published files or function bundles.
- **Never** prefix secrets with `VITE_`, `PUBLIC_` or similar. Those get inlined into browser JS.
- Different values per deploy context (production vs deploy-preview): use a **separate, lower-privilege GitHub token for previews**, or none.

## 7. Netlify Blobs
```ts
import { getStore } from "@netlify/blobs";
const jobs = getStore({ name: "jobs", consistency: "strong" }); // default consistency is eventual (can lag up to ~60 s)
await jobs.setJSON(id, { status: "queued" });
const job = await jobs.get(id, { type: "json" });
const { blobs } = await jobs.list({ prefix: "2026-12/" });
await jobs.delete(id);
```
Stores used: `cache` (API responses), `jobs` (agent job state + events), `proposals` (pending changes), `audit` (append-only log, one key per event), `ratelimit` (counters). Use **strong consistency** for jobs, proposals and rate limits.

## 8. Deploys
- Link the site to the GitHub repo. **A push to the production branch (`main`) triggers a production deploy automatically**, so committing an approved change *is* the redeploy. A **build hook** (`POST https://api.netlify.com/build_hooks/<id>`) is only needed to rebuild without a commit.
- Pull requests get **Deploy Previews**. That supports a safer approval flow (§ [06](06-agent-console.md)).
- Rollback: Netlify UI → Deploys → "Publish deploy" on a previous deploy (instant), then revert the commit in Git.
- Local development: `netlify dev` runs the site, functions, redirects and env vars together.
