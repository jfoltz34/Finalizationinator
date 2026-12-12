Source: https://www.npmjs.com/package/@netlify/blobs (README, `dist/main.d.ts`, `dist/server.d.ts`, and implementation `dist/chunk-*.js`, `dist/server.js`) version 11.1.13
Read from: https://registry.npmjs.org/@netlify/blobs/-/blobs-11.1.13.tgz (unpacked)
Read on: 2026-12-12

# Netlify Blobs: API, consistency, conditional writes

## Getting a store
- `getStore('name')` or `getStore({ name, consistency, region? })`; inside a Netlify function the site ID and token come from the environment (`NETLIFY_BLOBS_CONTEXT`, populated automatically). Outside, pass `siteID` + `token` (API access) or `edgeURL` + `token` (edge access).
- `getDeployStore()` gives a store tied to one deploy: kept while the deploy exists, wiped when it is deleted. Default stores are site-wide and shared across deploys and deploy contexts; "users are responsible for managing that data". **Consequence: Deploy Previews and production share the same stores unless we use deploy stores or prefix keys.** Check this when designing preview behaviour.
- `getStore` also accepts `region` (`us-east-1`, `us-east-2`, `eu-central-1`, `ap-southeast-1`, `ap-southeast-2`); the type comment says omitting it means the API's default region and that data does not move if the value changes. Pick a region once.
- Lambda compatibility mode (legacy handlers) needs `connectLambda(event)` before `getStore`. Not needed for modern functions.

## Consistency (README and types)
- Edge access: "fast reads across multiple locations ... eventually-consistent with a drift of up to 60 seconds". API access: "the recommended method if you're looking for a strong-consistency way of accessing data, where latency is not mission critical".
- `consistency: 'eventual' | 'strong'` is accepted on `getStore` and per call (`get`, `getMetadata`, `getWithMetadata` options).
- Observed in the implementation: with edge access, a strong read or write throws `BlobsConsistencyError` unless an `uncachedEdgeURL` is configured ("the environment has not been configured with a 'uncachedEdgeURL' property"). Netlify's runtime supplies it; **local tests must pass it** (example 02 does).
- Project rule (skill `netlify-blobs`): `jobs`, `proposals`, `ratelimit` strong; `cache` eventual.

## Methods
| Method | Notes |
|--------|-------|
| `get(key, {type})` | `type`: `text` (default), `json`, `arrayBuffer`, `blob`, `stream`. Returns `null` if missing. |
| `getWithMetadata(key, {type, etag})` | Returns `{data, etag, metadata}`; with `etag` it is a conditional read (data `null` if unchanged). |
| `getMetadata(key)` | Existence check without transferring the body. |
| `set(key, data, opts)` / `setJSON(key, obj, opts)` | Overwrites unless a condition is given. Return `{ modified: boolean, etag? }`. `opts.metadata` is a JSON-serialisable object. |
| `delete(key)` | Always resolves `undefined`, even if the key did not exist. |
| `deleteAll()` | Returns `{ deletedBlobs }`. Dangerous; never in app code. |
| `list({prefix, directories, paginate})` | Returns `{blobs:[{key, etag}], directories:[]}`. Server pages are up to 1,000 entries; by default `list()` fetches all pages; `paginate: true` returns an async iterable. `directories: true` treats `/` as a folder separator. Use a trailing `/` in the prefix (`cats/` vs `catsuit`). |
| `listStores()` | Top-level function; returns `{stores, next_cursor?}`. |

## Conditional writes (the only concurrency primitive)
`SetOptions` accepts exactly one of:
- `onlyIfNew: true`: succeeds only if the key does not exist; otherwise `modified: false`.
- `onlyIfMatch: <etag>`: succeeds only if the key exists and its ETag matches; "or if a concurrent write to the same key wins the race, the operation will return with `modified: false`".
Build the lock key and idempotent job creation from these. There are no transactions.

Caveat found while testing (example 02): the **local `BlobsServer` checks the condition and then writes in separate async steps** (`dist/server.js` `put`), so two truly concurrent conditional writes can both succeed locally. The type comment promises race-safety on the real service; whether the production guarantee holds under contention is **[verify]** (we found no official statement beyond that comment). Design locks as best effort plus idempotent steps (skill `long-running-jobs` already requires repeat-safe steps).

## Local test server
`import { BlobsServer } from '@netlify/blobs/server'` in 11.x (the README still shows importing it from the main entry; the package `exports` map has a separate `./server`). Options: `directory` (required), `port` (random if omitted), `token`, `debug`, `onRequest`. `start()` resolves `{address, family, port}`; `stop()` shuts down. ETag = quoted MD5 of the content, so rewriting identical content keeps the ETag.

## Data hygiene
Blobs are not auto-expired by the library. The 30-day cleanup of `jobs/*` must be a scheduled function (see 01).
