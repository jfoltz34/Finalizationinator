// PGlite tests of supabase/migrations/20261212000000_profiles.sql (B-7, SEC-AUTH-09, ABUSE-11, -12).
// The Supabase pieces the migration depends on are stubbed: auth.users, auth.uid() (from request.jwt.claim.sub),
// roles anon / authenticated / supabase_auth_admin, and Supabase's default privileges on schema public.
// Never applied to the live project.
import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const MIGRATION = readFileSync(new URL("../../supabase/migrations/20261212000000_profiles.sql", import.meta.url), "utf8");
const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const EARLY = "00000000-0000-4000-8000-0000000000e0";

const SUPABASE_STUB = `
  create role anon nologin;
  create role authenticated nologin;
  create role supabase_auth_admin nologin;
  create schema auth;
  create table auth.users (
    id uuid primary key, email text,
    raw_user_meta_data jsonb not null default '{}'::jsonb,
    raw_app_meta_data jsonb not null default '{}'::jsonb
  );
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated, supabase_auth_admin;
  grant execute on function auth.uid() to anon, authenticated;
  grant insert, delete, select on auth.users to supabase_auth_admin;
  -- Supabase's defaults: the API roles get ALL on new public tables and functions.
  grant usage on schema public to anon, authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant all on functions to anon, authenticated;
`;

let db;

/** Run statements as a Data API role in a rolled-back transaction. Returns rows or throws. */
async function as(role, sub, sql, params = []) {
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [sub ?? ""]);
    await tx.exec(`set local role ${role}`);
    const r = await tx.query(sql, params);
    await tx.rollback();
    return r.rows;
  });
}
const denied = (p) => expect(p).rejects.toThrow(/permission denied|violates row-level security/);

async function signUp(id, meta = {}) { // as GoTrue does: insert into auth.users as supabase_auth_admin
  await db.transaction(async (tx) => {
    await tx.exec("set local role supabase_auth_admin");
    await tx.query("insert into auth.users (id, email, raw_user_meta_data, raw_app_meta_data) values ($1, $2, $3, $3)", [id, `${id}@test.local`, JSON.stringify(meta)]);
  });
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(SUPABASE_STUB);
  await db.query("insert into auth.users (id) values ($1)", [EARLY]); // signed up before the migration
  await db.exec(MIGRATION);
  await signUp(A, { role: "super_admin" }); // ABUSE-12: metadata tries to escalate
  await signUp(B);
});

describe("migration shape", () => {
  it("RLS is on with exactly one SELECT policy, to authenticated, using (select auth.uid()) = id", async () => {
    const { rows: [t] } = await db.query("select relrowsecurity from pg_class where oid = 'public.profiles'::regclass");
    expect(t.relrowsecurity).toBe(true);
    const { rows } = await db.query("select cmd, roles::text[] as roles, qual from pg_policies where schemaname = 'public' and tablename = 'profiles'");
    expect(rows).toHaveLength(1);
    expect(rows[0].cmd).toBe("SELECT");
    expect(rows[0].roles).toEqual(["authenticated"]);
    expect(rows[0].qual).toMatch(/SELECT auth\.uid\(\)/i);
  });

  it("grants: anon none; authenticated SELECT only (no INSERT/UPDATE/DELETE/TRUNCATE)", async () => {
    const priv = async (role, p) => (await db.query(`select has_table_privilege($1, 'public.profiles', $2) as ok`, [role, p])).rows[0].ok;
    for (const p of ["SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE", "REFERENCES", "TRIGGER"]) expect(await priv("anon", p), `anon ${p}`).toBe(false);
    expect(await priv("authenticated", "SELECT")).toBe(true);
    for (const p of ["INSERT", "UPDATE", "DELETE", "TRUNCATE", "REFERENCES", "TRIGGER"]) expect(await priv("authenticated", p), `authenticated ${p}`).toBe(false);
  });

  it("the trigger function is security definer, search_path='', in schema private, and nobody else may execute it", async () => {
    const { rows: [f] } = await db.query(`select n.nspname, p.prosecdef, p.proconfig from pg_proc p join pg_namespace n on n.oid = p.pronamespace where p.proname = 'handle_new_user'`);
    expect(f.nspname).toBe("private");
    expect(f.prosecdef).toBe(true);
    expect(f.proconfig).toEqual(['search_path=""']);
    for (const r of ["public", "anon", "authenticated", "supabase_auth_admin"]) {
      const role = r === "public" ? "anon" : r; // PUBLIC is covered by checking a role with no direct grant
      expect((await db.query(`select has_function_privilege($1, 'private.handle_new_user()', 'execute') as ok`, [role])).rows[0].ok, r).toBe(false);
    }
    expect((await db.query(`select has_schema_privilege('authenticated', 'private', 'usage') as ok`)).rows[0].ok).toBe(false);
    expect((await db.query(`select count(*)::int as n from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'handle_new_user'`)).rows[0].n).toBe(0);
  });

  it("the function body inserts the id only and never reads user metadata", () => {
    const body = MIGRATION.split("$$")[1];
    expect(body).toMatch(/insert into public\.profiles \(id\) values \(new\.id\)/);
    expect(body.replace(/--.*$/gm, "")).not.toMatch(/meta_data|raw_|role/);
  });
});

describe("sign-up trigger", () => {
  it("creates a 'user' row for each new auth user, even when metadata says super_admin (ABUSE-12)", async () => {
    const { rows } = await db.query("select id, role from public.profiles where id in ($1, $2) order by id", [A, B]);
    expect(rows).toEqual([{ id: A, role: "user" }, { id: B, role: "user" }]);
  });

  it("backfills users that existed before the migration", async () => {
    expect((await db.query("select role from public.profiles where id = $1", [EARLY])).rows).toEqual([{ role: "user" }]);
  });

  it("delete from auth.users cascades to the profile", async () => {
    const C = "00000000-0000-4000-8000-00000000000c";
    await signUp(C);
    expect((await db.query("select 1 from public.profiles where id = $1", [C])).rows).toHaveLength(1);
    await db.query("delete from auth.users where id = $1", [C]);
    expect((await db.query("select 1 from public.profiles where id = $1", [C])).rows).toHaveLength(0);
  });
});

describe("RLS as the Data API roles", () => {
  it("user A reads only A's row; reading B returns 0 rows", async () => {
    expect(await as("authenticated", A, "select id, role from public.profiles")).toEqual([{ id: A, role: "user" }]);
    expect(await as("authenticated", A, "select id from public.profiles where id = $1", [B])).toEqual([]);
  });

  it("anon reads nothing (no grant)", async () => {
    await denied(as("anon", null, "select * from public.profiles"));
  });

  it("ABUSE-11 authenticated cannot UPDATE its role, INSERT, DELETE or TRUNCATE", async () => {
    await denied(as("authenticated", A, "update public.profiles set role = 'super_admin' where id = $1", [A]));
    await denied(as("authenticated", A, "insert into public.profiles (id, role) values ($1, 'super_admin')", ["00000000-0000-4000-8000-0000000000ff"]));
    await denied(as("authenticated", A, "delete from public.profiles where id = $1", [A]));
    await denied(as("authenticated", A, "truncate public.profiles"));
    await denied(as("anon", null, "update public.profiles set role = 'super_admin'"));
    await denied(as("anon", null, "insert into public.profiles (id) values ($1)", ["00000000-0000-4000-8000-0000000000fe"]));
  });

  it("ABUSE-11 authenticated cannot call the trigger function", async () => {
    await denied(as("authenticated", A, "select private.handle_new_user()"));
  });

  it("role values outside user|super_admin violate the check", async () => {
    await expect(db.query("update public.profiles set role = 'admin' where id = $1", [B])).rejects.toThrow(/check constraint/);
  });

  it("owner runbook: the SQL-editor update sets super_admin, and the user then reads it under RLS; demote works", async () => {
    await db.query("update public.profiles set role = 'super_admin' where id = $1", [A]);
    expect(await as("authenticated", A, "select role from public.profiles where id = $1", [A])).toEqual([{ role: "super_admin" }]);
    expect(await as("authenticated", B, "select role from public.profiles")).toEqual([{ role: "user" }]);
    await db.query("update public.profiles set role = 'user' where id = $1", [A]);
    expect(await as("authenticated", A, "select role from public.profiles")).toEqual([{ role: "user" }]);
  });
});
