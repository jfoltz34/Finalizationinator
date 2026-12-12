# Example 01: profiles table, RLS, revokes and sign-up trigger in PGlite

**Goal:** prove the role table behaves as [ADR-005](../../../../docs/decisions.md) and [docs/11 §3](../../../../docs/11-supabase-auth.md) say: a signed-in user reads only their own row, nobody but the owner can change a role, and sign-up always creates a `user` row whatever metadata the person sends.

**Files:** `migration.sql` mirrors `supabase/migrations/20261212000000_profiles.sql` (B2 owns that file; if they differ, the migration file wins and this copy is updated). `rls.test.mjs` builds a small stand-in for Supabase (`auth.users`, the `anon`/`authenticated`/`supabase_auth_admin` roles, Supabase's `auth.uid()` reading `request.jwt.claim.sub`, and Supabase's default grants on `public`), runs the migration, then tests as each role.

**Why it's good** (see [docs/07](../../docs/07-rls-profiles-and-signup-trigger.md)):
- Starts from Supabase's default grants, so the revokes are really exercised. With only B-7's `revoke insert, update, delete`, `TRUNCATE` by `authenticated` succeeds (5 tests fail), which is why this copy uses `revoke all` + `grant select`.
- Policy `to authenticated using ((select auth.uid()) = id)`, per the RLS guide.
- Trigger function in `private`, `security definer set search_path = ''`, `execute` revoked; the trigger still fires.
- Covers: metadata `role: super_admin` ignored; A reads A only; A asking for B gets 0 rows; no `sub` → 0 rows; anon has no access; INSERT/UPDATE/DELETE/TRUNCATE refused for `authenticated` and `anon`; trigger function not callable; `role = 'admin'` violates the check; owner promotion and demotion through the SQL editor; cascade on user delete.

**Run:**
```bash
cp -r knowledge/supabase-auth-engineer/examples/01-profiles-rls-pglite /tmp/ex01 && cd /tmp/ex01
npm ci && node --test
```

**Verified:** Node 22.23.5, `@electric-sql/pglite` 0.6.3: `# tests 18`, `# pass 18`, `# fail 0` (2026-12-12).
