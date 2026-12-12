-- Mirrors supabase/migrations/20261212000000_profiles.sql (owned by B2).
-- If the two ever differ, the file in supabase/migrations/ wins; update this copy and re-run the tests.
-- Design: baseline B-7 + docs/07 SEC-AUTH-09 (trigger function in a non-exposed schema, execute revoked).
-- Written for the owner to apply in the Supabase SQL editor. Agents never apply it.

create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  role text not null default 'user' check (role in ('user', 'super_admin')),
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

-- Supabase grants anon/authenticated broad table privileges by default. Remove them all,
-- then give back only SELECT to authenticated (RLS narrows it to the caller's own row).
revoke all on table public.profiles from anon, authenticated;
grant select on table public.profiles to authenticated;

create policy "profiles: read own row" on public.profiles
  for select to authenticated
  using ((select auth.uid()) = id);

-- Trigger function lives outside the exposed schemas, so it can't be called over the Data API.
create schema if not exists private;
revoke all on schema private from public;

create function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id) values (new.id);  -- id only: never copy raw_user_meta_data
  return new;
end;
$$;

revoke execute on function private.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure private.handle_new_user();
