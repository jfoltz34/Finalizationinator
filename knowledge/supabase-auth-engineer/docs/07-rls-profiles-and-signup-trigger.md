Source: https://supabase.com/docs/guides/database/postgres/row-level-security
Read from: https://raw.githubusercontent.com/supabase/supabase/master/apps/docs/content/guides/database/postgres/row-level-security.mdx (repo commit 6cf74b7e)
Source: https://supabase.com/docs/guides/auth/managing-user-data
Read from: https://raw.githubusercontent.com/supabase/supabase/master/apps/docs/content/guides/auth/managing-user-data.mdx
Read on: 2026-12-12

# RLS, the profiles table and the sign-up trigger

Applies to: `supabase/migrations/20261212000000_profiles.sql` (B2), `requireRole`, docs/07 SEC-AUTH-06/09/10. Worked code: [examples/01](../examples/01-profiles-rls-pglite/).

## Answer first
1. "A table in an exposed schema without RLS is readable and writable by any role with a grant on it. Enable RLS on every table in an exposed schema. On projects that **still grant `anon` and `authenticated` by default, revoke those grants. Adding policies doesn't remove them.**"
2. Recommended order: enable RLS → `revoke all on table … from anon, authenticated` → grant back only what is needed. For us: `grant select on public.profiles to authenticated`.
3. Policy: `for select to authenticated using ((select auth.uid()) = id)`. Wrapping in `select` "causes an `initPlan`… to 'cache' the results per-statement, rather than calling the function on each row." `to authenticated` keeps `anon` out before the condition runs.
4. `auth.uid()` returns `null` when the JWT has no `sub`; never add an `or auth.uid() is null` branch ("returns every row").
5. Trigger pattern: `after insert on auth.users` → function `security definer set search_path = ''`. "If the trigger fails, it could block signups, so test your code thoroughly." With an empty search path, unqualified names fail and "every sign-up fails with `Database error saving new user`", so always write `public.profiles`.
6. "A `security definer` function in an exposed schema is callable over the Data API with the creator's privileges. **Never create one in a schema listed under 'Exposed schemas'.**" So the trigger function goes in `private` (docs/07 SEC-AUTH-09) and `execute` is revoked from `public, anon, authenticated`. Example 01 shows the trigger still fires.
7. "Users can edit their own user metadata… Don't use user metadata, including the `user_metadata` claim in the JWT, in RLS policies or authorization logic." `app_metadata` is safe from users but needs the secret key to set, so ADR-006 rules it out too. Role lives in `profiles.role` only.
8. "Don't insert the profile from the client after sign-up… a client insert fails with `new row violates row-level security policy`." We go further: no insert grant at all.
9. `on delete cascade` on `profiles.id → auth.users`: deleting a user removes the role row (tested).

## Finding: revoke **all**, not just insert/update/delete (tested in example 01)
- B-7/ADR-005 write `revoke insert, update, delete on public.profiles from anon, authenticated`. On a project with Supabase's default grants, that **leaves `TRUNCATE`, `REFERENCES`, `TRIGGER` to both roles and `SELECT` to `anon`**. RLS does not apply to `TRUNCATE`. Running example 01 with the literal B-7 revoke: `truncate public.profiles` as `authenticated` **succeeds** (5 tests fail).
- PostgREST exposes no TRUNCATE, so this is defence in depth, not an open hole. The fix matches the RLS guide: `revoke all on table public.profiles from anon, authenticated; grant select on table public.profiles to authenticated;`. **B2's committed migration already does this** (checked 2026-12-12); ADR-005's wording is the narrower form.
- Whether a new hosted project still has the default grants is **[verify]**: the guide says "projects that still grant…", so newer projects may not. The `revoke all` form is correct either way.

## How `requireRole` reads the role
`GET ${SUPABASE_URL}/rest/v1/profiles?id=eq.<sub>&select=id,role` with `apikey` + the user's Bearer token. RLS returns the caller's row only, so asking for someone else's id returns `[]`, not an error. A missing row (migration not applied) → `[]` → treated as `user` / 403 on console routes (fail closed).
