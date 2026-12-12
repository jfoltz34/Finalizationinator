Source: https://supabase.com/docs/guides/auth
Read from: https://raw.githubusercontent.com/supabase/supabase/master/apps/docs/content/guides/auth.mdx (repo commit 6cf74b7e)
Source: https://supabase.com/docs/guides/getting-started/api-keys
Read from: https://raw.githubusercontent.com/supabase/supabase/master/apps/docs/content/guides/getting-started/api-keys.mdx
Read on: 2026-12-12

# Supabase Auth overview and API keys

Applies to: ADR-004, ADR-006, env vars `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`.

## Answer first
1. **Authentication** (who you are) is Supabase Auth issuing a JWT. **Authorization** (what you may do) is ours: RLS in Postgres plus the role checks in our Functions.
2. Auth stores users in the `auth` schema of the project's Postgres. The `auth` schema is **not exposed** through the Data API; you connect your own tables to it "using triggers and foreign key references" (our `public.profiles`).
3. The **publishable key** (`sb_publishable_...`) is "safe to expose online", including source code. It maps to the `anon` Postgres role, or to `authenticated` when a user JWT is also sent. It only reaches what RLS allows.
4. The **secret key** (`sb_secret_...`) and legacy `service_role` key **bypass RLS** (`BYPASSRLS`). We never use them (ADR-006). A secret key sent from a browser is refused with 401 (matched on `User-Agent`).
5. Publishable and secret keys are short strings, not JWTs. "If a tool, tutorial, or AI assistant tells you to copy a long key that begins with `eyJ`, it was written for the legacy keys."
6. Creating new keys **doesn't revoke** the legacy `anon`/`service_role` keys. They stay valid until disabled in **Settings > API Keys**, which is a separate step (owner checklist, docs/11).

## How the keys meet RLS (API keys guide, "How API keys work")
| Key sent | User JWT sent? | Postgres role |
|---|---|---|
| Publishable key | No | `anon` |
| Publishable key | Yes | `authenticated` |
| Secret key | — | `service_role` (bypasses RLS) |

- "Postgres evaluates table grants first, and only then applies Row Level Security." A missing grant gives a **permission error**; a policy that matches nothing gives an **empty result**. Our `requireRole` must treat both as "not super_admin" (docs/13 §5).
- Our Functions call PostgREST with `apikey: SUPABASE_PUBLISHABLE_KEY` and `Authorization: Bearer <user JWT>`, so the request runs as `authenticated` with that user's `sub`.

## Env var naming (API keys guide, "Find and use your keys")
- Browser-safe: framework prefix (Vite: `VITE_`). Server-only: never prefixed, "or your bundler will ship the key". We have no server-only Supabase key at all.

## Our deviation, on purpose
- The guide treats the publishable key as fine to commit. ADR-006 still keeps its **value** out of the repo (set in Netlify env vars) so a key rotation never needs a commit and scanners stay quiet.

## Doc URL note
- `docs/README.md` links `https://supabase.com/docs/guides/api/api-keys`. The search index gives the canonical page as **`/docs/guides/getting-started/api-keys`**. Whether the old path redirects is **[verify]** (its redirect file is generated at build and not in the repo).
