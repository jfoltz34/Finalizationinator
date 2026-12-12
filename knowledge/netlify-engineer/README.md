# knowledge/netlify-engineer

Reference notes and worked examples for the Netlify engineer. Built 2026-12-12 from sources that could be read; everything else is listed under Gaps and stays **[verify]**.

## Docs
| File | Summary |
|------|---------|
| `docs/01-functions-api.md` | Modern function shape, `Context`, `Config` fields (path, method, schedule, background, rateLimit, includedFiles), timeout constants in the package. |
| `docs/02-blobs-api.md` | `@netlify/blobs` API, consistency modes, conditional writes, deploy stores, local `BlobsServer`, caveats found by testing. |
| `docs/03-netlify-toml-shape.md` | Keys the official config validators accept; headers and redirects parser rules; context blocks. |
| `docs/04-cli-env-dev-deploy.md` | CLI `dev`, `functions`, `deploy`, `blobs`, auth. |
| `docs/05-env-vars-contexts-scopes.md` | Env var contexts, scopes, `--secret`, mapping to ADR-003. |
| `docs/06-local-testing.md` | How to test functions, Blobs and config without Netlify. |
| `docs/07-gaps-and-verify.md` | Table of unconfirmed facts with the canonical docs.netlify.com URL to check. |

## Examples (all run and pass)
| Dir | Summary |
|-----|---------|
| `examples/01-function-direct-test/` | Modern function with `config.path`/`method`, tested with a `Request`, stub context and stubbed `Netlify.env` (7 tests + tsc). |
| `examples/02-blobs-job-store/` | Strong-consistency job store, prefix listing, lock key on `BlobsServer` (7 tests). |
| `examples/03-netlify-toml-test/` | `netlify.toml` parsed with smol-toml and Netlify's header/redirect parsers (5 tests). |

To run an example: copy its folder anywhere, `npm i && npm test`. No `node_modules` are committed.

## Sources read (all on 2026-12-12)
- `@netlify/functions` 7.0.0: README, `dist/main.d.ts`, `dist/main.js` (https://registry.npmjs.org/@netlify/functions/-/functions-7.0.0.tgz)
- `@netlify/types` 4.0.0: `dist/main.d.ts` (https://registry.npmjs.org/@netlify/types/-/types-4.0.0.tgz)
- `@netlify/blobs` 11.1.13: README, `dist/main.d.ts`, `dist/server.d.ts`, `dist/server.js`, `dist/chunk-*.js` (https://registry.npmjs.org/@netlify/blobs/-/blobs-11.1.13.tgz)
- `@netlify/config` 25.9.0, `@netlify/headers-parser` 10.1.1, `@netlify/redirect-parser` 16.1.1 (npm tarballs, README and `lib/`)
- https://raw.githubusercontent.com/netlify/cli/main/docs/commands/{env,dev,deploy,functions,blobs}.md
- https://raw.githubusercontent.com/netlify/build/main/packages/config/README.md and `README.md`

## Gaps (not reachable; facts stay [verify])
- docs.netlify.com and netlify.com: not reachable. This blocks confirmation of: synchronous function timeout and payload limits, background functions on Free, declarative rate-limit rules availability, env var contexts/scopes/secret flag on Free, usage caps, Blobs limits and production consistency behaviour, rollback and deploy locking, secret scanning, header rule precedence, scheduled function limits. Each has its canonical URL in `docs/07-gaps-and-verify.md`.
- GitHub API (`api.github.com`) for `netlify/build` and `netlify/cli` was refused for this session, so repo trees were not listed; only known raw paths were fetched. Other netlify-org repos (edge-functions, plugins) were not read.
- Some canonical docs paths in 07 are best guesses and marked "verify exact path".
- Conflict to resolve: the skill `netlify-functions` says sync limit 10 s default / 26 s max; the `@netlify/functions` 7.0.0 constant says 30 s. Neither is confirmed for the Free plan.
