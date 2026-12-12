// Local mock of the Supabase pieces this app uses: GoTrue (Auth) and PostgREST `profiles`.
// Port 54321 (override with startSupabaseMock({ port }) or SUPABASE_MOCK_PORT). Test-only: contains no real
// secret. The ES256 key pair is generated in memory at start; the TOTP secret and passwords are dummies.
//
// Auth:  /auth/v1/.well-known/jwks.json, /signup, /token?grant_type=password|refresh_token|pkce, /logout,
//        /recover, /user (GET, PUT), /authorize?provider=google (302 with ?code=), /factors, /factors/:id/challenge,
//        /factors/:id/verify (TOTP, issues an aal2 token), DELETE /factors/:id
// REST:  /rest/v1/profiles  (SELECT: caller's own row only; POST/PATCH/DELETE: 401 anon / 403 authenticated)
// Test control (test-only, never in production): /__health, /__test/mint, /__test/state, /__test/reset,
//        /__test/set-role, /__test/confirm, /__test/jwks-mode (asymmetric|empty|error|oct), /__test/force,
//        /__test/last-recover, /__test/create-user, /__test/attacker-jwks + /__test/attacker-fetches (ABUSE-05 canary)
import crypto from "node:crypto";
import { createKeys, mintToken, decodeJwt, OCT_KID, OCT_SECRET, buildClaims, signJwt, verifyJwt, totp, base32Encode, TEST_USERS, TEST_PASSWORD, TEST_TOTP_SECRET } from "./tokens.mjs";
import { readBody, sendJson, listen, isMain } from "./http-util.mjs";

export const SUPABASE_MOCK_PORT = 54321;
const ALLOWED_REDIRECTS = [process.env.URL, process.env.SITE_URL, "http://localhost:8888", "http://127.0.0.1:8888", "http://localhost:5173", "http://127.0.0.1:5173"];
const FALLBACK_SITE_URL = process.env.URL || "http://localhost:8888"; // like Supabase: a redirect_to not on the allow-list falls back to the Site URL

const authError = (res, status, error_code, msg) => sendJson(res, status, { code: status, error_code, msg });

export async function startSupabaseMock({ port = Number(process.env.SUPABASE_MOCK_PORT ?? SUPABASE_MOCK_PORT) } = {}) {
  const keys = createKeys();
  const state = {};
  let issuer = ""; // set after listen
  const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY ?? "sb_publishable_TEST_ONLY";

  function reset() {
    state.users = new Map(); // id -> user
    state.profiles = new Map(); // id -> { id, role, created_at }
    state.factors = new Map(); // id -> { id, userId, secret, status }
    state.challenges = new Map();
    state.sessions = new Map(); // session_id -> { userId, aal, refresh }
    state.refresh = new Map(); // refresh token -> session_id
    state.codes = new Map(); // pkce auth code -> { userId, challenge, method, aal }
    state.requests = [];
    state.jwksMode = "asymmetric"; // asymmetric | empty | error
    state.attackerFetches = 0;
    state.forced = []; // [{ prefix, status, body, times }]
    for (const [name, u] of Object.entries(TEST_USERS)) {
      state.users.set(u.id, { id: u.id, email: u.email, password: TEST_PASSWORD, confirmed: true, provider: "email", created_at: new Date().toISOString() });
      state.profiles.set(u.id, { id: u.id, role: u.role, created_at: new Date().toISOString() });
      if (name === "admin") state.factors.set(u.factorId, { id: u.factorId, userId: u.id, secret: TEST_TOTP_SECRET, status: "verified", friendly_name: "test-authenticator" });
    }
  }
  reset();

  const userByEmail = (email) => [...state.users.values()].find((u) => u.email === String(email).toLowerCase());
  const userJson = (u) => ({
    id: u.id, aud: "authenticated", role: "authenticated", email: u.email, phone: "",
    email_confirmed_at: u.confirmed ? u.created_at : null, confirmed_at: u.confirmed ? u.created_at : null,
    app_metadata: { provider: u.provider, providers: [u.provider] }, user_metadata: u.metadata ?? {},
    identities: [{ id: u.id, user_id: u.id, identity_data: { email: u.email, sub: u.id }, provider: u.provider }],
    factors: [...state.factors.values()].filter((f) => f.userId === u.id).map((f) => ({ id: f.id, friendly_name: f.friendly_name, factor_type: "totp", status: f.status, created_at: u.created_at, updated_at: u.created_at })),
    created_at: u.created_at, updated_at: u.created_at,
  });

  function newSession(userId, aal = "aal1", sessionId = crypto.randomUUID(), amr) {
    const refresh = crypto.randomBytes(9).toString("base64url");
    state.sessions.set(sessionId, { userId, aal, amr });
    state.refresh.set(refresh, sessionId);
    const claims = buildClaims({ issuer, user: { id: userId, email: state.users.get(userId).email }, aal, sessionId, amr });
    const access_token = signJwt(claims, { keys });
    return { access_token, token_type: "bearer", expires_in: 3600, expires_at: claims.exp, refresh_token: refresh, user: userJson(state.users.get(userId)) };
  }

  /** Verify bearer; returns { claims } or null. `requireSession` also checks the session was not logged out. */
  function bearer(req, { requireSession = false } = {}) {
    const m = /^Bearer (.+)$/.exec(req.headers.authorization ?? "");
    if (!m) return null;
    if (m[1] === publishableKey) return { anon: true };
    try {
      const claims = verifyJwt(m[1], { keys, issuer });
      if (requireSession && !state.sessions.has(claims.session_id)) return null;
      return { claims };
    } catch { return null; }
  }

  const cors = (req) => ({
    "access-control-allow-origin": req.headers.origin ?? "*",
    "access-control-allow-headers": req.headers["access-control-request-headers"] ?? "authorization,apikey,content-type,x-client-info,x-supabase-api-version,accept-profile,prefer",
    "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS", "access-control-expose-headers": "*", vary: "origin",
  });

  const handler = async (req, res) => {
    const url = new URL(req.url, "http://x");
    const p = url.pathname;
    for (const [k, v] of Object.entries(cors(req))) res.setHeader(k, v);
    if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
    const { json, invalid } = await readBody(req);
    if (!p.startsWith("/__")) state.requests.push({ method: req.method, path: p, search: url.search, headers: { ...req.headers }, body: json });

    // ---- test control ----
    if (p === "/__health") return sendJson(res, 200, { ok: true, mock: "supabase", issuer });
    if (p === "/__test/mint" && req.method === "POST") {
      try { return sendJson(res, 200, { token: mint(json ?? {}), issuer }); }
      catch (e) { return sendJson(res, 400, { error: String(e.message) }); }
    }
    if (p === "/__test/state") return sendJson(res, 200, { issuer, kid: keys.kid, jwksMode: state.jwksMode, profiles: [...state.profiles.values()], users: [...state.users.values()].map(({ password, ...u }) => u), factors: [...state.factors.values()].map(({ secret, ...f }) => f), requests: state.requests });
    if (p === "/__test/reset" && req.method === "POST") { reset(); return sendJson(res, 200, { ok: true }); }
    if (p === "/__test/set-role" && req.method === "POST") {
      const prof = state.profiles.get(json?.id) ?? [...state.profiles.values()].find((x) => state.users.get(x.id)?.email === json?.email);
      if (!prof) return sendJson(res, 404, { error: "no such profile" });
      prof.role = json.role; return sendJson(res, 200, prof);
    }
    if (p === "/__test/confirm" && req.method === "POST") {
      const u = userByEmail(json?.email); if (!u) return sendJson(res, 404, { error: "no such user" });
      u.confirmed = true; return sendJson(res, 200, { ok: true });
    }
    if (p === "/__test/attacker-jwks") { state.attackerFetches = (state.attackerFetches ?? 0) + 1; return sendJson(res, 200, { keys: [] }); } // must never be requested (ABUSE-05)
    if (p === "/__test/attacker-fetches") return sendJson(res, 200, { count: state.attackerFetches ?? 0 });
    if (p === "/__test/create-user" && req.method === "POST") { // fresh identity (own rate-limit buckets): { role?, totp?, email?, password? }
      const id = crypto.randomUUID();
      const email = (json?.email ?? `u-${id.slice(0, 8)}@test.local`).toLowerCase();
      const u = { id, email, password: json?.password ?? TEST_PASSWORD, confirmed: true, provider: "email", created_at: new Date().toISOString() };
      state.users.set(id, u); state.profiles.set(id, { id, role: json?.role ?? "user", created_at: u.created_at });
      if (json?.totp) { const fid = crypto.randomUUID(); state.factors.set(fid, { id: fid, userId: id, secret: TEST_TOTP_SECRET, status: "verified", friendly_name: "test-authenticator" }); u.factorId = fid; }
      return sendJson(res, 200, { id, email, factorId: u.factorId ?? null, password: u.password });
    }
    if (p === "/__test/last-recover") return sendJson(res, 200, state.lastRecover ?? null);
    if (p === "/__test/jwks-mode" && req.method === "POST") { state.jwksMode = json?.mode ?? "asymmetric"; return sendJson(res, 200, { mode: state.jwksMode }); }
    if (p === "/__test/force" && req.method === "POST") { state.forced.push({ prefix: json.prefix, status: json.status ?? 500, body: json.body ?? { msg: "forced" }, times: json.times ?? 1 }); return sendJson(res, 200, { ok: true }); }

    const forced = state.forced.find((f) => p.startsWith(f.prefix) && f.times > 0);
    if (forced) { forced.times--; return sendJson(res, forced.status, forced.body); }

    // ---- GoTrue ----
    if (p === "/auth/v1/.well-known/jwks.json") {
      if (state.jwksMode === "error") return sendJson(res, 500, { msg: "jwks unavailable" });
      // oct: a symmetric key is planted next to the real one (ABUSE-04); verifiers must ignore it.
      const list = state.jwksMode === "empty" ? [] : state.jwksMode === "oct" ? [keys.jwk, { kty: "oct", kid: OCT_KID, alg: "HS256", use: "sig", k: Buffer.from(OCT_SECRET).toString("base64url") }] : [keys.jwk];
      return sendJson(res, 200, { keys: list }, { "cache-control": "public, max-age=600" });
    }
    if (!p.startsWith("/auth/v1/") && !p.startsWith("/rest/v1/")) return sendJson(res, 404, { message: "Not Found" });
    if (invalid) return authError(res, 400, "bad_json", "Could not parse request body as JSON");
    if (p !== "/auth/v1/authorize" && !req.headers.apikey && !req.headers.authorization) return authError(res, 401, "no_authorization", "No API key found in request");

    if (p === "/auth/v1/signup" && req.method === "POST") {
      const email = String(json?.email ?? "").toLowerCase();
      if (!email || !json?.password) return authError(res, 422, "validation_failed", "To signup, please provide your email and password");
      if (String(json.password).length < 8) return authError(res, 422, "weak_password", "Password should be at least 8 characters.");
      const existing = userByEmail(email);
      if (existing) { // like Supabase with email confirmation on: indistinguishable obfuscated user, no session
        return sendJson(res, 200, { ...userJson({ ...existing, id: crypto.randomUUID(), confirmed: false }), identities: [] });
      }
      const id = crypto.randomUUID();
      const u = { id, email, password: json.password, confirmed: false, provider: "email", created_at: new Date().toISOString(), metadata: json.data ?? {} };
      state.users.set(id, u);
      state.profiles.set(id, { id, role: "user", created_at: u.created_at }); // the on-insert trigger; role is never taken from metadata
      return sendJson(res, 200, userJson(u)); // confirmation required: user, no session
    }

    if (p === "/auth/v1/token" && req.method === "POST") {
      const grant = url.searchParams.get("grant_type");
      if (grant === "password") {
        const u = userByEmail(json?.email);
        if (!u || u.password !== json?.password) return authError(res, 400, "invalid_credentials", "Invalid login credentials");
        if (!u.confirmed) return authError(res, 400, "email_not_confirmed", "Email not confirmed");
        return sendJson(res, 200, newSession(u.id));
      }
      if (grant === "refresh_token") {
        const sid = state.refresh.get(json?.refresh_token);
        if (!sid) return authError(res, 400, "refresh_token_not_found", "Invalid Refresh Token: Refresh Token Not Found");
        state.refresh.delete(json.refresh_token); // rotation
        const s = state.sessions.get(sid);
        return sendJson(res, 200, newSession(s.userId, s.aal, sid, s.amr));
      }
      if (grant === "pkce") {
        const entry = state.codes.get(json?.auth_code);
        if (!entry) return authError(res, 404, "flow_state_not_found", "invalid flow state, no valid flow state found");
        state.codes.delete(json.auth_code); // single use
        const challenge = entry.method === "plain" ? json.code_verifier : crypto.createHash("sha256").update(String(json.code_verifier ?? "")).digest("base64url");
        if (challenge !== entry.challenge) return authError(res, 400, "bad_code_verifier", "code challenge does not match previously saved code verifier");
        return sendJson(res, 200, { ...newSession(entry.userId), provider_token: null });
      }
      return authError(res, 400, "validation_failed", "unsupported grant_type");
    }

    if (p === "/auth/v1/authorize" && req.method === "GET") {
      if (url.searchParams.get("provider") !== "google") return authError(res, 400, "validation_failed", "Unsupported provider: provider is not enabled");
      let redirect = url.searchParams.get("redirect_to") ?? FALLBACK_SITE_URL;
      let target; try { target = new URL(redirect); } catch { target = new URL(FALLBACK_SITE_URL); }
      if (!ALLOWED_REDIRECTS.filter(Boolean).includes(target.origin)) target = new URL(FALLBACK_SITE_URL);
      const email = (url.searchParams.get("mock_email") ?? TEST_USERS.user.email).toLowerCase(); // pick the Google account in tests
      let u = userByEmail(email);
      if (!u) { // first Google sign-in creates the user and (via trigger) a 'user' profile
        u = { id: crypto.randomUUID(), email, confirmed: true, provider: "google", created_at: new Date().toISOString() };
        state.users.set(u.id, u); state.profiles.set(u.id, { id: u.id, role: "user", created_at: u.created_at });
      }
      const challenge = url.searchParams.get("code_challenge");
      if (!challenge) { // implicit flow is not used by this app; refuse so a regression is loud
        return authError(res, 400, "validation_failed", "PKCE required: code_challenge missing");
      }
      const code = crypto.randomUUID();
      state.codes.set(code, { userId: u.id, challenge, method: (url.searchParams.get("code_challenge_method") ?? "s256").toLowerCase() });
      target.searchParams.set("code", code);
      res.writeHead(302, { location: target.toString() }); return res.end();
    }

    if (p === "/auth/v1/logout" && req.method === "POST") {
      const b = bearer(req); if (!b?.claims) return authError(res, 401, "bad_jwt", "invalid JWT");
      const scope = url.searchParams.get("scope") ?? "global";
      if (scope === "global") { for (const [sid, s] of state.sessions) if (s.userId === b.claims.sub) state.sessions.delete(sid); }
      else state.sessions.delete(b.claims.session_id);
      res.writeHead(204); return res.end();
    }

    if (p === "/auth/v1/recover" && req.method === "POST") { // always 200: no account enumeration
      // Stand-in for the emailed link: when the caller sent a PKCE challenge and the user exists, remember a one-time
      // code bound to it. Tests read it from /__test/last-recover and open `${redirect_to}&code=<code>`.
      const u = userByEmail(json?.email);
      state.lastRecover = { email: json?.email, redirect_to: url.searchParams.get("redirect_to"), code: null };
      if (u && json?.code_challenge) {
        const code = crypto.randomUUID();
        state.codes.set(code, { userId: u.id, challenge: json.code_challenge, method: String(json.code_challenge_method ?? "s256").toLowerCase() });
        state.lastRecover.code = code;
      }
      return sendJson(res, 200, {});
    }

    if (p === "/auth/v1/user") {
      const b = bearer(req); // signature, iss, aud, exp
      if (!b?.claims) return authError(res, 401, "bad_jwt", "invalid JWT: unable to parse or verify signature");
      // a validly signed token whose session was signed out: 403 session_not_found (error reference; live check V2 in docs/11 §10)
      if (!state.sessions.has(b.claims.session_id)) return authError(res, 403, "session_not_found", "Session from session_id claim in JWT does not exist");
      const u = state.users.get(b.claims.sub); if (!u) return authError(res, 403, "user_not_found", "User from sub claim in JWT does not exist");
      if (req.method === "GET") return sendJson(res, 200, userJson(u));
      if (req.method === "PUT") {
        if (json?.password) {
          if (String(json.password).length < 8) return authError(res, 422, "weak_password", "Password should be at least 8 characters.");
          if (json.password === u.password) return authError(res, 422, "same_password", "New password should be different from the old password.");
          u.password = json.password;
        }
        if (json?.data) u.metadata = { ...(u.metadata ?? {}), ...json.data };
        return sendJson(res, 200, userJson(u));
      }
    }

    // ---- MFA (TOTP) ----
    if (p.startsWith("/auth/v1/factors")) {
      const b = bearer(req, { requireSession: true });
      if (!b?.claims) return authError(res, 401, "bad_jwt", "invalid JWT");
      const userId = b.claims.sub;
      const parts = p.split("/").filter(Boolean); // auth v1 factors [id] [challenge|verify]
      if (parts.length === 3 && req.method === "POST") {
        if (json?.factor_type !== "totp") return authError(res, 400, "validation_failed", "factor_type must be totp");
        const secret = base32Encode(crypto.randomBytes(20)), id = crypto.randomUUID();
        state.factors.set(id, { id, userId, secret, status: "unverified", friendly_name: json.friendly_name ?? "" });
        const u = state.users.get(userId);
        const uri = `otpauth://totp/${encodeURIComponent(json.issuer ?? "Supplement Export QA")}:${encodeURIComponent(u.email)}?secret=${secret}&issuer=${encodeURIComponent(json.issuer ?? "Supplement Export QA")}`;
        return sendJson(res, 200, { id, type: "totp", friendly_name: json.friendly_name ?? "", totp: { qr_code: `data:image/svg+xml;utf-8,<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>`, secret, uri } });
      }
      const f = state.factors.get(parts[3]);
      if (!f || f.userId !== userId) return authError(res, 404, "mfa_factor_not_found", "MFA factor not found");
      if (parts.length === 4 && req.method === "DELETE") { state.factors.delete(f.id); return sendJson(res, 200, { id: f.id }); }
      if (parts[4] === "challenge" && req.method === "POST") {
        const id = crypto.randomUUID(); state.challenges.set(id, { factorId: f.id, expires: Date.now() + 300_000 });
        return sendJson(res, 200, { id, type: "totp", expires_at: Math.floor((Date.now() + 300_000) / 1000) });
      }
      if (parts[4] === "verify" && req.method === "POST") {
        const ch = state.challenges.get(json?.challenge_id);
        if (!ch || ch.factorId !== f.id || ch.expires < Date.now()) return authError(res, 400, "mfa_challenge_expired", "MFA challenge has expired, verify against another challenge or create a new challenge.");
        state.challenges.delete(json.challenge_id);
        const code = String(json?.code ?? "");
        if (![-1, 0, 1].some((o) => totp(f.secret, Date.now(), o) === code)) return authError(res, 400, "mfa_verification_failed", "Invalid TOTP code entered");
        f.status = "verified";
        const s = state.sessions.get(b.claims.session_id);
        s.aal = "aal2"; s.amr = [{ method: "totp", timestamp: Math.floor(Date.now() / 1000) }, { method: "password", timestamp: b.claims.iat }];
        // issue a fresh aal2 token for the SAME session and rotate its refresh token
        for (const [r, sid] of state.refresh) if (sid === b.claims.session_id) state.refresh.delete(r);
        return sendJson(res, 200, newSession(userId, "aal2", b.claims.session_id, s.amr));
      }
      return authError(res, 404, "not_found", "Not Found");
    }

    // ---- PostgREST profiles (RLS emulation) ----
    if (p === "/rest/v1/profiles") {
      const b = bearer(req);
      const pgErr = (status, code, message) => sendJson(res, status, { code, details: null, hint: null, message });
      if (req.method !== "GET" && req.method !== "HEAD") { // INSERT/UPDATE/DELETE revoked from anon + authenticated
        return b?.claims ? pgErr(403, "42501", "permission denied for table profiles") : pgErr(401, "42501", "permission denied for table profiles");
      }
      if (!b) return pgErr(401, "PGRST301", "JWT invalid"); // bad/expired/tampered/foreign-signature token
      if (b.anon) return sendJson(res, 200, []); // anon key only: RLS policy is `to authenticated`, so no rows
      let rows = [...state.profiles.values()].filter((r) => r.id === b.claims.sub); // `(select auth.uid()) = id`
      const idf = url.searchParams.get("id"); if (idf?.startsWith("eq.")) rows = rows.filter((r) => r.id === idf.slice(3));
      const sel = url.searchParams.get("select"); if (sel && sel !== "*") rows = rows.map((r) => Object.fromEntries(sel.split(",").filter((c) => c in r).map((c) => [c, r[c]])));
      if (String(req.headers.accept ?? "").includes("vnd.pgrst.object+json")) {
        return rows.length === 1 ? sendJson(res, 200, rows[0]) : pgErr(406, "PGRST116", "JSON object requested, multiple (or no) rows returned");
      }
      return sendJson(res, 200, rows);
    }
    return sendJson(res, 404, { message: "Not Found" });
  };

  // Mint a token and register its session so /auth/v1/user (the getUser fallback) accepts it.
  function mint(opts = {}) {
    const token = mintToken({ keys, issuer, ...opts });
    try {
      const { claims } = decodeJwt(token);
      if (opts.kind !== "tampered" && claims.session_id && !state.sessions.has(claims.session_id)) state.sessions.set(claims.session_id, { userId: claims.sub, aal: claims.aal });
    } catch { /* unsigned tokens carry no session */ }
    return token;
  }

  const srv = await listen(handler, port);
  issuer = `${srv.url}/auth/v1`;
  return {
    url: srv.url, port: srv.port, issuer, keys, publishableKey, state, reset, close: srv.close,
    /** In-process token minting. kind: valid|expired|wrong-iss|wrong-aud|none|hs256|tampered|unknown-kid */
    mint: (opts = {}) => mint(opts),
  };
}

if (isMain(import.meta.url)) {
  const m = await startSupabaseMock();
  console.log(`[supabase-mock] listening on ${m.url} (issuer ${m.issuer})`);
  for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => m.close().then(() => process.exit(0)));
}
