// Smoke test for the mocks, run with: node --test tests/mocks/smoke.mjs
// Uses the real @supabase/supabase-js (repo dependency) against the Supabase mock, plus fetch against the others.
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { startAll } from "./start-all.mjs";
import { totp, TEST_PASSWORD, TEST_TOTP_SECRET, TEST_USERS, decodeJwt } from "./tokens.mjs";

let m; const PUB = "sb_publishable_TEST_ONLY";
const client = (url = m.supabase.url) => createClient(url, PUB, { auth: { flowType: "pkce", persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
const post = (url, path, body, headers = {}) => fetch(url + path, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });

before(async () => { m = await startAll(); });
after(async () => { await m.stop(); });

test("supabase-js signInWithPassword works; wrong password is a generic error", async () => {
  const sb = client();
  const ok = await sb.auth.signInWithPassword({ email: "user@test.local", password: TEST_PASSWORD });
  assert.equal(ok.error, null);
  assert.equal(ok.data.user.email, "user@test.local");
  assert.equal(decodeJwt(ok.data.session.access_token).claims.aal, "aal1");
  const bad = await client().auth.signInWithPassword({ email: "user@test.local", password: "nope-nope-nope" });
  assert.equal(bad.error.message, "Invalid login credentials");
  assert.equal(bad.data.session, null);
});

test("PKCE OAuth round trip (skipBrowserRedirect, then fetch the authorize URL)", async () => {
  const sb = client();
  const redirectTo = "http://localhost:8888/auth/?mode=callback";
  const { data, error } = await sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo, skipBrowserRedirect: true } });
  assert.equal(error, null);
  const authorize = new URL(data.url);
  assert.equal(authorize.pathname, "/auth/v1/authorize");
  assert.equal(authorize.searchParams.get("code_challenge_method"), "s256");
  const r = await fetch(data.url, { redirect: "manual" });
  assert.equal(r.status, 302);
  const back = new URL(r.headers.get("location"));
  assert.equal(back.origin + back.pathname, "http://localhost:8888/auth/");
  assert.equal(back.searchParams.get("mode"), "callback");
  const code = back.searchParams.get("code"); assert.ok(code);
  const ex = await sb.auth.exchangeCodeForSession(code);
  assert.equal(ex.error, null);
  assert.equal(ex.data.session.user.email, "user@test.local");
  // code is single use
  const again = await client().auth.exchangeCodeForSession(code);
  assert.ok(again.error);
  // a redirect_to off the allow-list falls back to the Site URL (no open redirect)
  const evil = await fetch(`${m.supabase.url}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent("https://evil.example/x")}&code_challenge=abc&code_challenge_method=s256`, { redirect: "manual" });
  assert.equal(new URL(evil.headers.get("location")).origin, "http://localhost:8888");
});

test("JWKS verifies tokens; minted bad tokens are rejected by the mock REST and getUser", async () => {
  const jwks = await (await fetch(`${m.supabase.url}/auth/v1/.well-known/jwks.json`)).json();
  assert.equal(jwks.keys[0].alg, "ES256"); assert.equal(jwks.keys[0].crv, "P-256"); assert.equal(jwks.keys[0].d, undefined);
  const headers = (t) => ({ apikey: PUB, authorization: `Bearer ${t}` });
  const row = (t) => fetch(`${m.supabase.url}/rest/v1/profiles?select=id,role`, { headers: headers(t) });
  const good = await row(m.supabase.mint({ user: "admin", aal: "aal2" }));
  assert.deepEqual(await good.json(), [{ id: TEST_USERS.admin.id, role: "super_admin" }]); // own row only
  for (const kind of ["expired", "wrong-iss", "wrong-aud", "none", "hs256", "tampered", "unknown-kid"]) {
    assert.equal((await row(m.supabase.mint({ kind, user: "user" }))).status, 401, kind);
  }
  const userTok = m.supabase.mint({ user: "user" });
  assert.deepEqual(await (await row(userTok)).json(), [{ id: TEST_USERS.user.id, role: "user" }]);
  for (const method of ["POST", "PATCH", "DELETE"]) {
    const r = await fetch(`${m.supabase.url}/rest/v1/profiles?id=eq.${TEST_USERS.user.id}`, { method, headers: { ...headers(userTok), "content-type": "application/json" }, body: method === "DELETE" ? undefined : JSON.stringify({ role: "super_admin" }) });
    assert.equal(r.status, 403, method);
  }
  assert.equal((await fetch(`${m.supabase.url}/rest/v1/profiles`, { method: "PATCH", headers: { apikey: PUB, authorization: `Bearer ${PUB}`, "content-type": "application/json" }, body: "{}" })).status, 401);
  // HTTP mint endpoint (cross-process) works too
  const viaHttp = await (await post(m.supabase.url, "/__test/mint", { kind: "valid", user: "user" })).json();
  assert.equal(decodeJwt(viaHttp.token).claims.iss, m.supabase.issuer);
  // getUser: valid ok, tampered 401
  const live = await fetch(`${m.supabase.url}/auth/v1/user`, { headers: headers(m.supabase.mint({ user: "user" })) });
  assert.equal(live.status, 200); assert.equal((await live.json()).email, "user@test.local"); // minted tokens get a live session for getUser
  assert.equal((await fetch(`${m.supabase.url}/auth/v1/user`, { headers: headers(m.supabase.mint({ kind: "expired" })) })).status, 401);
  assert.equal((await fetch(`${m.supabase.url}/auth/v1/user`, { headers: headers(m.supabase.mint({ kind: "tampered" })) })).status, 401);
});

test("admin password sign-in is aal1; TOTP verify upgrades to aal2", async () => {
  const sb = client();
  const { data } = await sb.auth.signInWithPassword({ email: "admin@test.local", password: TEST_PASSWORD });
  assert.equal(decodeJwt(data.session.access_token).claims.aal, "aal1");
  const lvl = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
  assert.equal(lvl.data.currentLevel, "aal1"); assert.equal(lvl.data.nextLevel, "aal2");
  const { data: ch } = await sb.auth.mfa.challenge({ factorId: TEST_USERS.admin.factorId });
  const wrong = await sb.auth.mfa.verify({ factorId: TEST_USERS.admin.factorId, challengeId: ch.id, code: "000000" });
  assert.ok(wrong.error);
  const { data: ch2 } = await sb.auth.mfa.challenge({ factorId: TEST_USERS.admin.factorId });
  const v = await sb.auth.mfa.verify({ factorId: TEST_USERS.admin.factorId, challengeId: ch2.id, code: totp(TEST_TOTP_SECRET) });
  assert.equal(v.error, null);
  assert.equal(decodeJwt(v.data.access_token).claims.aal, "aal2");
  // enrol a new factor for the plain user and verify it
  const u = client(); await u.auth.signInWithPassword({ email: "user@test.local", password: TEST_PASSWORD });
  const en = await u.auth.mfa.enroll({ factorType: "totp", friendlyName: "phone" });
  assert.equal(en.error, null); assert.ok(en.data.totp.secret);
});

test("signUp needs confirmation; recover is always 200; sign-out kills the session", async () => {
  const sb = client();
  const su = await sb.auth.signUp({ email: "new@test.local", password: "Another-Pass-1!", options: { emailRedirectTo: "http://localhost:8888/auth/?mode=signin" } });
  assert.equal(su.error, null); assert.equal(su.data.session, null);
  assert.equal((await client().auth.signInWithPassword({ email: "new@test.local", password: "Another-Pass-1!" })).error.code, "email_not_confirmed");
  await post(m.supabase.url, "/__test/confirm", { email: "new@test.local" });
  assert.equal((await client().auth.signInWithPassword({ email: "new@test.local", password: "Another-Pass-1!" })).error, null);
  assert.equal((await client().auth.resetPasswordForEmail("nobody@test.local", { redirectTo: "http://localhost:8888/auth/?mode=reset" })).error, null);
  const s = client(); await s.auth.signInWithPassword({ email: "user@test.local", password: TEST_PASSWORD });
  const tok = (await s.auth.getSession()).data.session.access_token;
  assert.equal((await fetch(`${m.supabase.url}/auth/v1/user`, { headers: { apikey: PUB, authorization: `Bearer ${tok}` } })).status, 200);
  await s.auth.signOut();
  const after = await fetch(`${m.supabase.url}/auth/v1/user`, { headers: { apikey: PUB, authorization: `Bearer ${tok}` } });
  assert.equal(after.status, 403); assert.equal((await after.json()).error_code, "session_not_found");
});

test("Anthropic mock streams SSE, scripts propose_changes, records cache_control", async () => {
  const body = { model: "claude-sonnet-5-5", max_tokens: 256, stream: true, system: [{ type: "text", text: "agent prompt", cache_control: { type: "ephemeral" } }], messages: [{ role: "user", content: "PROPOSE_CHANGES please" }] };
  const h = { "x-api-key": "test-anthropic-key", "anthropic-version": "2023-06-01" };
  const r = await post(m.anthropic.url, "/v1/messages", body, h);
  const text = await r.text();
  assert.match(r.headers.get("content-type"), /text\/event-stream/);
  for (const e of ["message_start", "content_block_delta", "input_json_delta", "message_delta", "message_stop"]) assert.ok(text.includes(e), e);
  assert.ok(text.includes('"stop_reason":"tool_use"'));
  const rec = m.anthropic.state.requests.at(-1);
  assert.equal(rec.model, "claude-sonnet-5-5"); assert.equal(rec.systemHasCacheControl, true);
  assert.equal((await post(m.anthropic.url, "/v1/messages", body, { ...h, "x-api-key": "wrong" })).status, 401);
  assert.equal((await post(m.anthropic.url, "/v1/messages", { ...body, model: "claude-3-opus" }, h)).status, 404);
});

test("GitHub mock accepts one fast-forward commit and refuses a stale base", async () => {
  const gh = m.github, base = `${gh.url}/repos/${gh.repo}`, H = { authorization: "Bearer test-github-token", "user-agent": "qa-smoke", "content-type": "application/json" };
  assert.equal((await fetch(`${base}/git/ref/heads/main`, { headers: { ...H, authorization: "Bearer bad" } })).status, 401);
  const head = (await (await fetch(`${base}/git/ref/heads/main`, { headers: H })).json()).object.sha;
  const commit = await (await fetch(`${base}/git/commits/${head}`, { headers: H })).json();
  const blob = await (await post(base, "/git/blobs", { content: "# new\n", encoding: "utf-8" }, H)).json();
  const tree = await (await post(base, "/git/trees", { base_tree: commit.tree.sha, tree: [{ path: "docs/new.md", mode: "100644", type: "blob", sha: blob.sha }] }, H)).json();
  const c = await (await post(base, "/git/commits", { message: "docs: add new\n\nApproved-by: supabase-user 00000000-0000-4000-8000-0000000000b1", tree: tree.sha, parents: [head] }, H)).json();
  const upd = await fetch(`${base}/git/refs/heads/main`, { method: "PATCH", headers: H, body: JSON.stringify({ sha: c.sha, force: false }) });
  assert.equal(upd.status, 200);
  assert.deepEqual(gh.commits().map((x) => x.added), [["docs/new.md"]]);
  assert.equal(gh.filesOnMain()["docs/new.md"], "# new\n");
  // stale: someone else pushes, then our commit (parent = old head) cannot fast-forward
  const t2 = await (await post(base, "/git/trees", { base_tree: commit.tree.sha, tree: [{ path: "docs/other.md", mode: "100644", type: "blob", content: "x" }] }, H)).json();
  const c2 = await (await post(base, "/git/commits", { message: "stale", tree: t2.sha, parents: [head] }, H)).json();
  const stale = await fetch(`${base}/git/refs/heads/main`, { method: "PATCH", headers: H, body: JSON.stringify({ sha: c2.sha, force: false }) });
  assert.equal(stale.status, 422); assert.match((await stale.json()).message, /not a fast forward/);
  const file = await (await fetch(`${base}/contents/docs/README.md?ref=main`, { headers: H })).json();
  assert.equal(Buffer.from(file.content, "base64").toString(), "# Test repo docs\n");
});
