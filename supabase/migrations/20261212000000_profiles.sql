-- 20261212000000_profiles.sql
-- Roles for the Supplement Export QA app (baseline B-7, ADR-005, docs/07 SEC-AUTH-09).
-- Owner: supabase-auth-engineer (B2). WRITTEN, NOT APPLIED BY AN AGENT: the project owner applies it
-- (Supabase SQL editor or `supabase db push`). Tested against PGlite in tests/auth/migration.test.mjs.
--
-- What it does, one sentence per part:
--   1. public.profiles holds exactly one role per auth user: 'user' (default) or 'super_admin'.
--   2. RLS is on, and the only policy lets a signed-in user SELECT their own row; there is no write policy.
--   3. Table grants: anon gets nothing; authenticated gets SELECT only (no INSERT/UPDATE/DELETE/TRUNCATE).
--   4. Rows are created by a trigger on auth.users that inserts the new id only (never user metadata).
--   5. The trigger function lives in schema `private`, which the Data API does not expose, and nobody but
--      its owner may EXECUTE it.
--   6. super_admin is set only by the owner, by hand (runbook at the end).
-- Sources: https://supabase.com/docs/guides/auth/managing-user-data (profiles + trigger, security definer,
-- search_path = ''), https://supabase.com/docs/guides/database/postgres/row-level-security ((select auth.uid())
-- wrapping), https://supabase.com/docs/guides/database/database-advisors (security definer functions in
-- exposed schemas).

-- 1. Table ------------------------------------------------------------------------------------------------
create table public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  role       text not null default 'user' check (role in ('user', 'super_admin')),
  created_at timestamptz not null default now()
);

comment on table public.profiles is
  'One row per auth user. role is read live by Netlify Functions with the user''s own JWT (RLS). Only the owner sets super_admin.';

-- 2. Row Level Security -----------------------------------------------------------------------------------
alter table public.profiles enable row level security;

create policy "profiles: read own row" on public.profiles
  for select
  to authenticated
  using ((select auth.uid()) = id);

-- 3. Grants (belt and braces next to RLS) -----------------------------------------------------------------
-- Supabase's default privileges grant ALL on new public tables to anon and authenticated. TRUNCATE is not
-- governed by RLS, so revoke everything and grant back only SELECT to authenticated.
revoke all on table public.profiles from public;
revoke all on table public.profiles from anon;
revoke all on table public.profiles from authenticated;
revoke insert, update, delete on table public.profiles from anon, authenticated; -- explicit, per B-7
grant select on table public.profiles to authenticated;

-- 4 + 5. Sign-up trigger, in a schema the Data API does not expose ------------------------------------------
create schema if not exists private;
revoke all on schema private from public;
revoke all on schema private from anon, authenticated;

create function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- id only: raw_user_meta_data / raw_app_meta_data are never read (users control their metadata).
  insert into public.profiles (id) values (new.id);
  return new;
end;
$$;

comment on function private.handle_new_user() is
  'Creates the public.profiles row (role user) for a new auth user. Inserts the id only.';

revoke all on function private.handle_new_user() from public;
revoke execute on function private.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- Backfill: users who signed up before this migration get a 'user' row (id only), otherwise the app would
-- answer 403 forbidden_role for them. Idempotent.
insert into public.profiles (id)
  select u.id from auth.users as u
  on conflict (id) do nothing;

-- 6. super_admin runbook (owner only; never an agent, never the app) ---------------------------------------
-- Preconditions: the person has signed up, confirmed their email and enrolled a verified TOTP factor.
--   update public.profiles set role = 'super_admin' where id = '<uuid>';
-- Demote:
--   update public.profiles set role = 'user' where id = '<uuid>';
-- Log each change in the docs/11 assignment log (date, uuid, by whom, why; no email). It applies on the
-- next request because Functions read the role live.
--
