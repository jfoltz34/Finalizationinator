// Runs migration.sql in PGlite on top of a small stand-in for Supabase's auth schema and roles,
// then proves the RLS policy, the revokes and the sign-up trigger behave as docs/11 says.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const C = '33333333-3333-4333-8333-333333333333';

// Stand-in for what a hosted Supabase project already has. auth.uid() follows Supabase's
// definition: it reads the `sub` of the request JWT from a per-request setting.
const SUPABASE_STUB = `
create role anon nologin;
create role authenticated nologin;
create role supabase_auth_admin nologin;
create schema auth;
create table auth.users (
  id uuid primary key,
  email text,
  raw_user_meta_data jsonb not null default '{}'::jsonb
);
create function auth.uid() returns uuid language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
  )::uuid
$$;
grant usage on schema auth to anon, authenticated, supabase_auth_admin;
grant execute on function auth.uid() to anon, authenticated;
grant select, insert, delete on auth.users to supabase_auth_admin; -- the real role owns auth.users
-- Supabase's default: client roles get every privilege on new public tables.
grant usage on schema public to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated;
`;

let db;

// Run fn as a given Postgres role with a given JWT sub, then return to the superuser.
async function as(role, sub, fn) {
  await db.exec(`set role ${role}`);
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [sub ?? '']);
  try {
    return await fn();
  } finally {
    await db.exec('reset role');
    await db.query(`select set_config('request.jwt.claim.sub', '', false)`);
  }
}

// Sign-up as the Auth server does it: an insert into auth.users by supabase_auth_admin.
async function signUp(id, meta = {}) {
  await as('supabase_auth_admin', null, () =>
    db.query('insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)', [
      id,
      `${id.slice(0, 4)}@example.test`,
      JSON.stringify(meta),
    ]),
  );
}

before(async () => {
  db = new PGlite();
  await db.exec(SUPABASE_STUB);
  await db.exec(await readFile(new URL('./migration.sql', import.meta.url), 'utf8'));
  await signUp(A, { role: 'super_admin' }); // metadata the attacker controls
  await signUp(B);
});

test('sign-up trigger creates a profile row with role user and ignores metadata', async () => {
  const { rows } = await db.query('select id, role from public.profiles order by id');
  assert.deepEqual(rows, [
    { id: A, role: 'user' },
    { id: B, role: 'user' },
  ]);
});

test('trigger fires even though nobody holds EXECUTE on the function', async () => {
  await signUp(C);
  const { rows } = await db.query('select role from public.profiles where id = $1', [C]);
  assert.equal(rows[0].role, 'user');
});

test('user A reads exactly their own row', async () => {
  const { rows } = await as('authenticated', A, () => db.query('select id, role from public.profiles'));
  assert.deepEqual(rows, [{ id: A, role: 'user' }]);
});

test('user A asking for B by id gets zero rows (the PostgREST role read)', async () => {
  const { rows } = await as('authenticated', A, () =>
    db.query('select role from public.profiles where id = $1', [B]),
  );
  assert.equal(rows.length, 0);
});

test('authenticated without a sub reads nothing', async () => {
  const { rows } = await as('authenticated', null, () => db.query('select * from public.profiles'));
  assert.equal(rows.length, 0);
});

test('anon cannot read profiles at all (no grant)', async () => {
  await assert.rejects(
    as('anon', null, () => db.query('select * from public.profiles')),
    /permission denied/,
  );
});

for (const role of ['authenticated', 'anon']) {
  test(`${role}: UPDATE own role to super_admin is refused`, async () => {
    await assert.rejects(
      as(role, A, () => db.query(`update public.profiles set role = 'super_admin' where id = $1`, [A])),
      /permission denied/,
    );
  });
  test(`${role}: INSERT a profile row is refused`, async () => {
    await assert.rejects(
      as(role, A, () =>
        db.query(`insert into public.profiles (id, role) values ($1, 'super_admin')`, [
          '44444444-4444-4444-8444-444444444444',
        ]),
      ),
      /permission denied/,
    );
  });
  test(`${role}: DELETE is refused`, async () => {
    await assert.rejects(
      as(role, A, () => db.query('delete from public.profiles where id = $1', [A])),
      /permission denied/,
    );
  });
  test(`${role}: TRUNCATE is refused (RLS does not cover TRUNCATE; only the revoke does)`, async () => {
    await assert.rejects(
      as(role, A, () => db.query('truncate public.profiles')),
      /permission denied/,
    );
  });
}

test('authenticated cannot call the trigger function or reach the private schema', async () => {
  await assert.rejects(
    as('authenticated', A, () => db.query('select private.handle_new_user()')),
    /permission denied/,
  );
});

test('role check constraint rejects anything but user and super_admin', async () => {
  await assert.rejects(
    db.query(`update public.profiles set role = 'admin' where id = $1`, [A]),
    /profiles_role_check/,
  );
});

test('owner runbook: SQL editor promotion works and is visible to that user only', async () => {
  // The SQL editor runs as postgres (superuser here), which is the owner's path.
  await db.query(`update public.profiles set role = 'super_admin' where id = $1`, [A]);
  const a = await as('authenticated', A, () => db.query('select role from public.profiles'));
  const b = await as('authenticated', B, () => db.query('select role from public.profiles'));
  assert.deepEqual(a.rows, [{ role: 'super_admin' }]);
  assert.deepEqual(b.rows, [{ role: 'user' }]);
  // Demotion is the same statement with role = 'user'; it applies on the next read.
  await db.query(`update public.profiles set role = 'user' where id = $1`, [A]);
  const again = await as('authenticated', A, () => db.query('select role from public.profiles'));
  assert.deepEqual(again.rows, [{ role: 'user' }]);
});

test('deleting the auth user cascades to the profile row', async () => {
  await as('supabase_auth_admin', null, () => db.query('delete from auth.users where id = $1', [B]));
  const { rows } = await db.query('select 1 from public.profiles where id = $1', [B]);
  assert.equal(rows.length, 0);
});
