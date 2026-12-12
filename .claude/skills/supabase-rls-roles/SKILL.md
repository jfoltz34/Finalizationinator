---
name: supabase-rls-roles
description: 'Model roles in Supabase Postgres: the public.profiles table, its RLS policy and revokes, the signup trigger, the owner-only super_admin runbook and PGlite tests. Use when writing or reviewing supabase/migrations, role design, RLS policies or the super_admin assignment process.'
---
# Supabase roles and RLS

**Two roles: `user` (default) and `super_admin`. A user can read only their own row and can write none. Only the owner sets super_admin, by hand.**

## Migration `supabase/migrations/20261212000000_profiles.sql` (written, never applied by an agent)
```sql
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  role text not null default 'user' check (role in ('user','super_admin')),
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
create policy "profiles: read own row" on public.profiles
  for select to authenticated using ((select auth.uid()) = id);
revoke insert, update, delete on public.profiles from anon, authenticated;

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = ''
as $$ begin insert into public.profiles (id) values (new.id); return new; end; $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute procedure public.handle_new_user();
```
- Pattern and `security definer set search_path = ''` from [Managing user data](https://supabase.com/docs/guides/auth/managing-user-data); `(select auth.uid())` wrapping for per-statement evaluation from [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security).
- The trigger inserts `id` **only**: never copy `raw_user_meta_data` (the user controls it). A failing trigger blocks sign-ups, so test it.
- No INSERT/UPDATE/DELETE policy exists and the grants are revoked: belt and braces.

## Rules
- Role is read by Functions with the user's JWT (skill `supabase-token-verification`); RLS returns only the caller's row.
- No secret or `service_role` key anywhere; nothing in the app can change a role.
- Agents never run `apply_migration`/`execute_sql` against the live project. The owner applies the file.

## super_admin runbook (owner only)
1. The person signs up and confirms their email; they enrol TOTP.
2. Owner copies their user id from Dashboard → Authentication → Users.
3. Owner runs in the SQL editor: `update public.profiles set role = 'super_admin' where id = '<uuid>';`
4. Owner adds a row to the assignment log (`docs/11`): date, uuid, who, why. Revoke the same way with `role = 'user'`.
5. The change applies on the next request (role is read live).

## PGlite tests
- Stub `auth.users`, the `anon`/`authenticated` roles and `auth.uid()` (from a `request.jwt.claim.sub` setting), then run the migration.
- Assert: trigger creates a `user` row and ignores metadata; user A reads A only; reading B returns 0 rows; INSERT/UPDATE/DELETE as `authenticated` and `anon` fail; `role = 'admin'` violates the check; delete from `auth.users` cascades.
