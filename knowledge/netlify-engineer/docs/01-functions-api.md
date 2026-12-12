Source: https://www.npmjs.com/package/@netlify/functions (published package `@netlify/functions` 7.0.0, `dist/main.d.ts`, `dist/main.js`, README) and https://www.npmjs.com/package/@netlify/types (4.0.0, `dist/main.d.ts`)
Read from: https://registry.npmjs.org/@netlify/functions/-/functions-7.0.0.tgz and https://registry.npmjs.org/@netlify/types/-/types-4.0.0.tgz (unpacked)
Read on: 2026-12-12

# Netlify Functions: handler shape, Context, Config

The npm README of `@netlify/functions` only documents the legacy API (`builder`, `schedule`, `Handler`). The modern API is visible in the published type definitions, which are the authority used here.

## Modern function (what this project writes)
- A file in `netlify/functions/` that default-exports `(req: Request, context: Context) => Response | Promise<Response>` and optionally `export const config: Config`. Types: `FetchHandler = (req: Request, context: FunctionContext) => Response | Promise<Response>`.
- `Context` is re-exported from `@netlify/types` as `FunctionContext`. Members we use:
  - `context.params: Record<string,string>` (path parameters, e.g. `/api/jobs/:id/step` gives `params.id`)
  - `context.requestId`, `context.ip`, `context.url: URL`, `context.cookies` (get/set/delete), `context.geo`
  - `context.deploy` = `{ context, id, published, branch? }`. `deploy.context` is the deploy context string (we compare it to `"production"` before using `GITHUB_TOKEN`; value set is **[verify]** against docs.netlify.com, the CLI documents `production`, `deploy-preview`, `branch-deploy`, `dev`).
  - `context.waitUntil(promise)`: keep work running after the response is returned.
  - `context.site` = `{ id?, name?, url? }`, `context.account.id`, `context.server.region`.
  - Deprecated, do not use: `context.json`, `context.log`, `context.rewrite`.
- Global `Netlify` (declared by the package): `Netlify.env` has `get`, `has`, `set`, `delete`, `toObject`; `Netlify.context` is the current Context or `null`. In unit tests assign `globalThis.Netlify = { env: {...} }` (see example 01).

## `Config` (export const config)
| Field | Meaning (from the type docs) |
|-------|------------------------------|
| `path` | One or more paths the function serves; must start with `/`. Path params like `:id` are available through `context.params`. Cannot be combined with `schedule`. |
| `excludedPath` | Paths where it must not run. With `path` only. |
| `method` | `'GET' \| 'POST' \| 'PUT' \| 'PATCH' \| 'DELETE' \| 'OPTIONS'` or an array. If unset, all methods. |
| `preferStatic` | Serve a matching static file first; run the function only if none exists. |
| `includedFiles` | Globs of files to ship with the function, relative to the declaring file; `!` prefix excludes. "Overrides any `included_files` set for the function in `netlify.toml`." |
| `schedule` | Cron string; the function is then not reachable over HTTP and cannot have `path`. |
| `background` | `true` = fire-and-forget: the platform answers the client immediately and the return value is discarded. Handler type becomes `BackgroundFetchHandler`. Whether this is allowed on the Free plan is **[verify]** (see 07-gaps). |
| `rateLimit` | `{ windowSize, windowLimit, action?: 'rate_limit' \| 'rewrite', aggregateBy?: 'domain' \| 'ip' \| array, to? }`. The type comment links https://ntl.fyi/rate-limiting-code. Plan availability **[verify]** (ADR-002 already says not to rely on it). |
| `region` | Airport code: `cmh dub fra gru iad lhr nrt pdx sfo sin syd yul`. |
| `memory` / `vcpu` | Mutually exclusive. `memory` number (MB) or string like `"2gb"`; `vcpu` 0.5 to 2. Any plan limits **[verify]**. |
| `generator` | For frameworks, not for our own functions. |

Other exported event handlers on a function module (deployBuilding, deploySucceeded, deployFailed, formSubmitted, user* identity events) exist in `NetlifyFunction`; this project does not use them.

## Timeout constants shipped in the package
`dist/main.js` exports `SYNCHRONOUS_FUNCTION_TIMEOUT = 30` ("Default timeout for synchronous functions in seconds") and `BACKGROUND_FUNCTION_TIMEOUT = 900`. These are library constants, not a statement of what the Free plan allows. The older note in our skill (10 s default, 26 s max) disagrees with the 30 s constant. **Do not design to either number; keep the step budget well below 10 s until docs.netlify.com is read** (ADR-002).

## Legacy API (avoid for new code)
`Handler`, `HandlerEvent`, `HandlerResponse`, `builder()` (On-demand Builders), `schedule(cron, handler)`, `stream(handler)`. The README labels scheduled functions "currently in beta" (README text may lag the platform). Prefer `config.schedule` in a modern function for the 30-day cleanup job.

## For this project
- One endpoint per file; set `method` so wrong verbs get rejected by the platform before our code runs, and still check `req.method` in code.
- Set `path` in `config` instead of a `/api/*` redirect, so routing lives next to the code.
- Declare runtime-read files in `includedFiles` or `[functions] included_files`, never rely on them being bundled.
