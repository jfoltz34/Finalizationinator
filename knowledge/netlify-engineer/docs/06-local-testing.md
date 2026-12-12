Source: https://www.npmjs.com/package/@netlify/blobs (Server API reference), https://www.npmjs.com/package/@netlify/functions, https://github.com/netlify/cli/blob/main/docs/commands/dev.md
Read from: package tarballs 11.1.13 / 7.0.0 and raw CLI docs listed in 04
Read on: 2026-12-12

# Testing functions and Blobs without Netlify

1. **Unit-test the handler directly.** A modern function is a plain async function of `(Request, context)`. Build a `Request`, a hand-made context object with only the fields the code reads (`requestId`, `params`, `url`, `deploy`), assign `globalThis.Netlify = { env: { get, has, ... } }`, call it and assert on the `Response`. No bundler or `netlify dev` needed. Node v22.23.5 (used here) ran the `.mts` file under `node --test` with no flags; use `import type` for type-only imports and run `tsc --noEmit` for real type checking (done in example 01). Example 01.
2. **Blobs against `BlobsServer`.** Start it on a temp dir, create the store with `edgeURL`, `uncachedEdgeURL`, `token`, `siteID` (all pointing at the local server) and the same `consistency` you use in production. Test idempotent create, listing by prefix, conditional writes. Remember the server is not atomic under concurrent conditional writes (02). Example 02.
3. **Config tests.** Parse `netlify.toml` with Netlify's parsers (03). Example 03.
4. **Integration.** `netlify dev` runs functions with redirects/headers applied; `netlify functions:invoke name --payload '{}'` pokes one function. In `netlify dev` Blobs run in a local sandbox **[verify: not stated in the sources read]**; do not point local runs at production Blobs or production env values (`--context` defaults to `dev`).
5. **Never** call Claude or GitHub from tests; stub `fetch` (project rule).
