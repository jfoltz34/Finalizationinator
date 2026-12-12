// Auth gate for every Netlify Function except GET /api/health. Owner: supabase-auth-engineer (B2).
// Interface: docs/13 §5 (exact names and shapes). Controls: docs/07 SEC-AUTH-01..08, SEC-APPR-04, SEC-ENV-02/04/05.
//
// One sentence per check:
//  - requireUser: the Bearer token must be shaped like a JWT, then be proven by Supabase's public keys (JWKS)
//    or, when the project has no asymmetric keys, by Supabase itself (GET /auth/v1/user). 401 otherwise.
//  - requireRole: the role is read live from public.profiles with the caller's own JWT, so RLS returns only
//    their row; it never comes from a claim or metadata, and it is never cached. 403 if not allowed.
//  - requireConsole: super_admin + aal2 (break-glass only if REQUIRE_AAL2 is exactly "false", and audited).
//  - requireStepUp: Approve needs a TOTP entered in the last 10 minutes (lead decision D8).
//  - toResponse: the flat error envelope {error, requestId}; never a message, stack, token or env value.
//
// We hold no secret: only SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY (ADR-006). Only ES256/RS256 tokens are
// accepted (docs/13 §5, SEC-AUTH-01): HS256 and none are refused before any network call, so the Supabase project
// must sign with an asymmetric JWT signing key (owner setting, SEC-AUTH-12). Tokens are never logged.
import { createLocalJWKSet, jwtVerify, type JSONWebKeySet, type JWK } from "jose";
import { loadAuthConfig, type AuthConfig } from "./config.mts";

export type Role = "user" | "super_admin";
export type Aal = "aal1" | "aal2";

const ROLES: readonly Role[] = ["user", "super_admin"];

/**
 * An expected, client-safe failure. `code` is a docs/13 §2.4 error code, never free text.
 * (Plain fields, no TS parameter properties: Functions run with Node type stripping.)
 */
export class HttpError extends Error {
  status: number;
  code: string;
  headers: Record<string, string>;
  extra: { currentStep?: number; path?: string };
  /**
   * Server-side only, set on 401s by auth.mts (decision D25, docs/07 SEC-RL-01): "expired" = the payload's `exp` is
   * past, decided BEFORE any JWKS fetch or getUser call (so it may be a forged token, but it cost no network call);
   * "missing" = no Authorization header; "invalid" = anything else (bad signature, shape, alg, unknown kid, wrong
   * claims, getUser refusal). Never sent to the client (toResponse ignores it).
   */
  reason?: AuthFailReason;
  constructor(
    status: number,
    code: string,
    headers: Record<string, string> = {},
    extra: { currentStep?: number; path?: string } = {},
  ) {
    super(code);
    this.name = "HttpError";
    this.status = status;
    this.code = code;
    this.headers = headers;
    this.extra = extra;
  }
}

export type AuthFailReason = "expired" | "missing" | "invalid";

export interface AuthUser {
  userId: string;   // JWT sub (UUID)
  email?: string;   // from verified claims or getUser; may be absent
  aal: Aal;         // from the verified token's "aal" claim (absent = aal1)
  amr: { method: string; timestamp: number }[]; // "amr" claim; [] if missing
  token: string;    // the raw access token, only for calls to Supabase as this user
}

// ---------------------------------------------------------------------------------------------
// Constants (docs/13 §5, docs/07 SEC-AUTH-01..05)
// ---------------------------------------------------------------------------------------------
const MAX_TOKEN_LENGTH = 8192; // SEC-AUTH-01: <= 8 KB
const JWT_SHAPE = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/; // three parts, non-empty signature
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const ASYMMETRIC_ALGS = ["ES256", "RS256"] as const;
const JWKS_TTL_MS = 10 * 60 * 1000;        // SEC-AUTH-04: <= 10 min
const JWKS_REFETCH_COOLDOWN_MS = 60 * 1000; // unknown kid: at most one refetch per 60 s per instance
const JWKS_TIMEOUT_MS = 3000;
const GETUSER_TIMEOUT_MS = 5000;
const PROFILE_TIMEOUT_MS = 3000;
const CLOCK_TOLERANCE_S = 30; // docs/13 §5 clockTolerance: 30 (SEC-AUTH-02 skew <= 30 s)
const RETRY_AFTER_UNAVAILABLE = "5";

// ---------------------------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------------------------
function unauthorized(detail: string, reason: AuthFailReason = "invalid"): HttpError {
  logAuth("auth.reject", detail);
  const e = new HttpError(401, "unauthorized");
  e.reason = reason;
  return e;
}

function unavailable(reason: string): HttpError {
  logAuth("auth.unavailable", reason);
  return new HttpError(503, "auth_unavailable", { "Retry-After": RETRY_AFTER_UNAVAILABLE });
}

/** Server-side log line: a reason code only. Never a token, key, email or upstream body. */
function logAuth(evt: string, reason: string): void {
  console.warn(JSON.stringify({ level: "warn", evt, reason }));
}

function config(): AuthConfig {
  const r = loadAuthConfig();
  if (!r.ok) {
    logAuth("config.error", r.problem);
    void emitAudit({ type: r.problem === "forbidden_env_present" ? "forbidden_env_present" : "config_error", userId: null, role: null, aal: null, data: { code: r.problem } }, { onceKey: r.problem });
    throw new HttpError(503, "config_error");
  }
  return r.config;
}

function decodePart(part: string): Record<string, unknown> | null {
  try {
    const v = JSON.parse(Buffer.from(part, "base64url").toString("utf8"));
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function audIncludesAuthenticated(aud: unknown): boolean {
  return aud === "authenticated" || (Array.isArray(aud) && aud.includes("authenticated"));
}

function aalOf(claims: Record<string, unknown>): Aal {
  return claims.aal === "aal2" ? "aal2" : "aal1"; // missing or unknown = aal1 (docs/13 §5, [S3] auth-mfa)
}

function emailOf(v: unknown): string | undefined {
  return typeof v === "string" && v.length > 0 && v.length <= 320 ? v : undefined;
}

/** Reads `Authorization: Bearer <jwt>` and checks its shape before any network call (SEC-AUTH-01). */
function readBearer(req: Request): { token: string; header: Record<string, unknown>; payload: Record<string, unknown> } {
  const h = req.headers.get("authorization");
  if (!h) throw unauthorized("missing_header", "missing");
  if (!h.startsWith("Bearer ")) throw unauthorized("not_bearer");
  const token = h.slice(7);
  if (token.length === 0 || token.length > MAX_TOKEN_LENGTH) throw unauthorized("token_length");
  if (!JWT_SHAPE.test(token)) throw unauthorized("token_shape"); // also rejects alg:none (empty signature)
  const [h64, p64] = token.split(".");
  const header = decodePart(h64);
  const payload = decodePart(p64);
  if (!header || !payload) throw unauthorized("token_decode");
  if (header.typ !== undefined && header.typ !== "JWT") throw unauthorized("token_typ");
  const alg = header.alg;
  if (alg !== "ES256" && alg !== "RS256") throw unauthorized("alg_not_allowed"); // none, HS256 (alg confusion), PS*, ...
  return { token, header, payload };
}

// ---------------------------------------------------------------------------------------------
// JWKS: own in-memory cache (TTL 10 min, filtered to ES256/RS256 keys, kid-miss refetch <= 1/60 s)
// ---------------------------------------------------------------------------------------------
interface JwksEntry { keys: JWK[]; fetchedAt: number; lastRefetchAt: number; set: ReturnType<typeof createLocalJWKSet> }
const jwksCache = new Map<string, JwksEntry>();

/** Keep only signing keys we accept: EC P-256 (ES256) and RSA (RS256). oct and everything else is dropped (SEC-AUTH-03). */
function usableKeys(raw: unknown): JWK[] {
  const keys = (raw as { keys?: unknown })?.keys;
  if (!Array.isArray(keys)) throw new Error("jwks_shape");
  return keys.filter((k): k is JWK => {
    if (!k || typeof k !== "object") return false;
    const j = k as JWK;
    if (j.use !== undefined && j.use !== "sig") return false;
    if (j.kty === "EC") return j.crv === "P-256" && (j.alg === undefined || j.alg === "ES256") && typeof j.x === "string" && typeof j.y === "string" && j.d === undefined;
    if (j.kty === "RSA") return (j.alg === undefined || j.alg === "RS256") && typeof j.n === "string" && typeof j.e === "string" && j.d === undefined;
    return false;
  }).map((j) => {
    // Pin each key to one algorithm so a key can only verify its own alg.
    const { key_ops: _ops, ...rest } = j as JWK & { key_ops?: unknown };
    return { ...rest, alg: j.kty === "EC" ? "ES256" : "RS256" } as JWK;
  });
}

async function fetchJwks(cfg: AuthConfig): Promise<JWK[]> {
  let res: Response;
  try {
    res = await fetch(cfg.jwksUrl, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(JWKS_TIMEOUT_MS), redirect: "error" });
  } catch {
    throw unavailable("jwks_fetch");
  }
  if (res.status !== 200) throw unavailable(`jwks_status_${res.status}`);
  try {
    return usableKeys(await res.json());
  } catch {
    throw unavailable("jwks_parse");
  }
}

async function getJwks(cfg: AuthConfig, opts: { refetchForUnknownKid?: boolean } = {}): Promise<JwksEntry> {
  const now = Date.now();
  const hit = jwksCache.get(cfg.jwksUrl);
  if (hit && now - hit.fetchedAt < JWKS_TTL_MS && !opts.refetchForUnknownKid) return hit;
  if (hit && opts.refetchForUnknownKid && now - hit.lastRefetchAt < JWKS_REFETCH_COOLDOWN_MS) return hit;
  const keys = await fetchJwks(cfg);
  const entry: JwksEntry = { keys, fetchedAt: now, lastRefetchAt: opts.refetchForUnknownKid ? now : (hit?.lastRefetchAt ?? 0), set: createLocalJWKSet({ keys } as JSONWebKeySet) };
  jwksCache.set(cfg.jwksUrl, entry);
  return entry;
}

function kidKnown(entry: JwksEntry, kid: unknown, alg: unknown): boolean {
  return entry.keys.some((k) => k.alg === alg && (kid === undefined || k.kid === kid));
}

/** Local verification with jose against the cached key set. Header jku/jwk/x5u/x5c are never used (local set only). */
async function verifyWithJwks(cfg: AuthConfig, token: string, header: Record<string, unknown>, entry: JwksEntry): Promise<Record<string, unknown>> {
  if (header.alg !== "ES256" && header.alg !== "RS256") throw unauthorized("alg_not_asymmetric");
  let e = entry;
  if (!kidKnown(e, header.kid, header.alg)) {
    e = await getJwks(cfg, { refetchForUnknownKid: true });
    if (!kidKnown(e, header.kid, header.alg)) throw unauthorized("unknown_kid");
  }
  try {
    const { payload } = await jwtVerify(token, e.set, {
      algorithms: [...ASYMMETRIC_ALGS],
      issuer: cfg.issuer,
      audience: "authenticated",
      clockTolerance: CLOCK_TOLERANCE_S,
      requiredClaims: ["exp", "sub", "iss", "aud"],
    });
    return payload as Record<string, unknown>;
  } catch (err) {
    const code = (err as { code?: string })?.code ?? "verify_failed";
    throw unauthorized(code, code === "ERR_JWT_EXPIRED" ? "expired" : "invalid"); // expiry is normally caught pre-network
  }
}

// ---------------------------------------------------------------------------------------------
// getUser: Supabase Auth vouches for the token (GET /auth/v1/user, publishable key + the user's token)
// ---------------------------------------------------------------------------------------------
async function getUser(cfg: AuthConfig, token: string): Promise<{ id: string; email?: string }> {
  let res: Response;
  try {
    res = await fetch(`${cfg.supabaseUrl}/auth/v1/user`, {
      headers: { apikey: cfg.publishableKey, Authorization: `Bearer ${token}`, Accept: "application/json" },
      signal: AbortSignal.timeout(GETUSER_TIMEOUT_MS),
      redirect: "error",
    });
  } catch {
    throw unavailable("getuser_fetch");
  }
  if (res.status !== 200) {
    await res.body?.cancel().catch(() => {});
    if (res.status === 429 || res.status >= 500) throw unavailable(`getuser_status_${res.status}`);
    throw unauthorized(`getuser_status_${res.status}`); // 401 bad/expired/signed-out, 403 deleted user, ...
  }
  let body: { id?: unknown; email?: unknown };
  try { body = await res.json(); } catch { throw unavailable("getuser_parse"); }
  if (typeof body?.id !== "string" || !UUID.test(body.id)) throw unauthorized("getuser_no_id");
  return { id: body.id, email: emailOf(body.email) };
}

/** Claims every accepted token must carry, whichever way it was proven (SEC-AUTH-02). */
function checkClaims(cfg: AuthConfig, claims: Record<string, unknown>, nowS: number): void {
  if (typeof claims.sub !== "string" || !UUID.test(claims.sub)) throw unauthorized("sub");
  if (claims.role !== "authenticated") throw unauthorized("role_claim"); // rejects anon and service_role tokens
  if (claims.iss !== cfg.issuer) throw unauthorized("iss");
  if (!audIncludesAuthenticated(claims.aud)) throw unauthorized("aud");
  if (typeof claims.exp !== "number") throw unauthorized("exp_missing");
  // Only reached for a proven token (verified signature, or getUser said 200), so this is a genuine expiry.
  if (claims.exp + CLOCK_TOLERANCE_S <= nowS) throw unauthorized("exp", "expired");
  if (claims.is_anonymous === true) throw unauthorized("anonymous"); // anonymous sign-ins are off (SEC-AUTH-12)
}

// ---------------------------------------------------------------------------------------------
// Public API (docs/13 §5)
// ---------------------------------------------------------------------------------------------

function amrOf(claims: Record<string, unknown>): { method: string; timestamp: number }[] {
  if (!Array.isArray(claims.amr)) return [];
  return claims.amr
    .filter((e): e is { method: string; timestamp: number } =>
      !!e && typeof e === "object" && typeof (e as { method?: unknown }).method === "string" && Number.isFinite((e as { timestamp?: unknown }).timestamp))
    .map((e) => ({ method: e.method, timestamp: e.timestamp }));
}

/** 401 "unauthorized" | 503 "auth_unavailable" | 503 "config_error". forceGetUser adds a getUser call to the configured mode (Approve). */
export async function requireUser(req: Request, opts: { forceGetUser?: boolean } = {}): Promise<AuthUser> {
  const cfg = config();
  const { token, header, payload } = readBearer(req); // shape + alg allow-list, before any network call
  const nowS = Math.floor(Date.now() / 1000);
  // D25 / SEC-RL-01: exp is checked from the (not yet verified) payload BEFORE any JWKS fetch or getUser call,
  // in every mode, so an expired token, genuine or forged, costs no network call. That is what makes it safe for
  // the authfail limit to skip reason "expired". A token without a numeric exp is "invalid".
  if (typeof payload.exp !== "number" || !Number.isFinite(payload.exp)) throw unauthorized("exp_missing");
  if (payload.exp + CLOCK_TOLERANCE_S <= nowS) throw unauthorized("exp_prenetwork", "expired");

  let claims: Record<string, unknown>;
  let email: string | undefined;
  let gotUser = false;

  const viaGetUser = async () => {
    const u = await getUser(cfg, token);
    gotUser = true;
    if (payload.sub !== u.id) throw unauthorized("sub_mismatch");
    email = u.email;
    return payload; // Supabase has just vouched for this exact token
  };

  if (cfg.jwtVerify === "getuser") {
    claims = await viaGetUser();
  } else {
    const entry = await getJwks(cfg);
    if (entry.keys.length > 0) claims = await verifyWithJwks(cfg, token, header, entry);
    else if (cfg.jwtVerify === "jwks") throw unavailable("jwks_empty"); // SEC-AUTH-05
    else claims = await viaGetUser(); // auto + no ES256/RS256 key in the JWKS
  }

  checkClaims(cfg, claims, nowS);

  if (opts.forceGetUser && !gotUser) { // Approve: Supabase also vouches (signed-out sessions, deleted users)
    const u = await getUser(cfg, token);
    if (u.id !== claims.sub) throw unauthorized("sub_mismatch");
    email = email ?? u.email;
  }

  return {
    userId: claims.sub as string,
    email: emailOf(claims.email) ?? email,
    aal: aalOf(claims),
    amr: amrOf(claims),
    token,
  };
}

/** Fresh profiles read. 403 "forbidden_role" | 403 "mfa_required" | 401 (bad user arg) | 503 "auth_unavailable" (any non-200).
 *  With opts.aal === "aal2": when REQUIRE_AAL2 === "false" (exact string) and !opts.strictAal, an aal1 user passes with breakGlass: true. */
export async function requireRole(
  user: AuthUser,
  roles: Role[],
  opts: { aal?: "aal2"; strictAal?: boolean } = {},
): Promise<{ role: Role; breakGlass: boolean }> {
  if (!Array.isArray(roles) || roles.length === 0 || roles.some((r) => !ROLES.includes(r))) throw new Error("requireRole: bad roles argument");
  if (!user || typeof user.userId !== "string" || !UUID.test(user.userId) || typeof user.token !== "string") throw unauthorized("no_user");
  const cfg = config();

  let res: Response;
  try {
    res = await fetch(`${cfg.supabaseUrl}/rest/v1/profiles?id=eq.${encodeURIComponent(user.userId)}&select=id,role`, {
      headers: { apikey: cfg.publishableKey, Authorization: `Bearer ${user.token}`, Accept: "application/json" },
      signal: AbortSignal.timeout(PROFILE_TIMEOUT_MS),
      redirect: "error",
    });
  } catch {
    throw unavailable("profile_fetch"); // network error or timeout: fail closed
  }
  if (res.status !== 200) {
    await res.body?.cancel().catch(() => {});
    // Any non-200, 401 included: the token was already verified, so a PostgREST refusal is an outage (docs/13 §5, R1).
    throw unavailable(`profile_status_${res.status}`); // fail closed, never allow
  }
  let rows: unknown;
  try { rows = await res.json(); } catch { throw unavailable("profile_parse"); }
  if (!Array.isArray(rows)) throw unavailable("profile_shape");

  // Exactly one row, the caller's own, with a known role (SEC-AUTH-06). 0 rows, 2+ rows, another id or
  // an unknown role -> 403 (fail closed). The role never comes from a claim or metadata and is never cached.
  const row = rows.length === 1 ? (rows[0] as { id?: unknown; role?: unknown }) : null;
  if (!row || row.id !== user.userId || !ROLES.includes(row.role as Role)) {
    logAuth("auth.forbidden", rows.length === 0 ? "no_profile_row" : "profile_rows_unexpected");
    throw new HttpError(403, "forbidden_role");
  }
  const role = row.role as Role;

  if (!roles.includes(role)) {
    logAuth("auth.forbidden", "role");
    throw new HttpError(403, "forbidden_role");
  }

  let breakGlass = false;
  if (opts.aal === "aal2" && user.aal !== "aal2") {
    if (!opts.strictAal && !cfg.requireAal2) breakGlass = true; // REQUIRE_AAL2 === "false" exactly
    else {
      logAuth("auth.forbidden", "aal");
      throw new HttpError(403, "mfa_required");
    }
  }
  return { role, breakGlass };
}

/** The config.path pattern for an audit record (docs/13 §6.3): ids and agent names become :name / :id. */
function routePattern(url: string): string | null {
  let path: string;
  try { path = new URL(url).pathname; } catch { return null; }
  return path
    .replace(/^\/api\/agents\/[^/]+\/(chat|jobs)\/?$/, "/api/agents/:name/$1")
    .replace(/^\/api\/(jobs|proposals)\/[^/]+(\/(step|approve|reject))?\/?$/, "/api/$1/:id$2")
    .slice(0, 100);
}

/** requireUser + requireRole(user, ["super_admin"], { aal: "aal2" }); writes the aal2_break_glass audit event when breakGlass is true. */
export async function requireConsole(req: Request): Promise<{ user: AuthUser; role: Role; breakGlass: boolean }> {
  const user = await requireUser(req);
  const { role, breakGlass } = await requireRole(user, ["super_admin"], { aal: "aal2" });
  if (breakGlass) {
    const route = routePattern(req.url);
    const ok = await emitAudit({
      type: "aal2_break_glass",
      userId: user.userId,
      role,
      aal: user.aal,
      route,
      requestId: req.headers.get("x-nf-request-id"),
      data: {},
    }, { required: true });
    if (!ok) { // no unaudited break-glass (R3 finding 4)
      logAuth("auth.unavailable", "break_glass_audit_failed");
      throw new HttpError(503, "audit_unavailable", { "Retry-After": RETRY_AFTER_UNAVAILABLE });
    }
  }
  return { user, role, breakGlass };
}

/**
 * Step-up for Approve (lead decision D8, docs/07 SEC-APPR-04): 403 "step_up_required" unless some amr entry has
 * method "totp" and timestamp >= now - maxAgeSeconds (default 600), i.e. the admin entered a TOTP code just now.
 * Claim shape `amr: [{ method, timestamp }]` per https://supabase.com/docs/guides/auth/auth-mfa; whether a
 * re-verify inside an aal2 session refreshes the totp timestamp is [verify] (B1). Call after requireUser.
 * `maxAgeSec` is accepted as an alias of `maxAgeSeconds`.
 */
export function requireStepUp(user: AuthUser, opts: { maxAgeSeconds?: number; maxAgeSec?: number } = {}): void {
  const maxAge = opts.maxAgeSeconds ?? opts.maxAgeSec ?? 600;
  const deny = (reason: string): never => {
    logAuth("auth.step_up", reason);
    throw new HttpError(403, "step_up_required");
  };
  if (!user || !Array.isArray(user.amr)) return deny("no_amr");
  if (user.aal !== "aal2") return deny("not_aal2");
  const nowS = Math.floor(Date.now() / 1000);
  const fresh = user.amr.some((e) =>
    e?.method === "totp" && Number.isFinite(e.timestamp) && e.timestamp >= nowS - maxAge && e.timestamp <= nowS + CLOCK_TOLERANCE_S);
  if (!fresh) deny("no_fresh_totp");
}

/** Error body per docs/13 §2.4. HttpError -> status/code/headers/extra; anything else -> 500 "internal". Never includes err.message or a stack. */
export function toResponse(err: unknown, requestId: string): Response {
  const rid = typeof requestId === "string" && requestId.length > 0 && requestId.length <= 128 ? requestId : crypto.randomUUID();
  let status = 500;
  const extraHeaders: Record<string, string> = {};
  const body: { error: string; requestId: string; currentStep?: number; path?: string } = { error: "internal", requestId: rid };

  if (err instanceof HttpError && Number.isInteger(err.status) && err.status >= 400 && err.status <= 599 && /^[a-z][a-z0-9_]{0,63}$/.test(err.code)) {
    status = err.status;
    body.error = err.code;
    if (Number.isInteger(err.extra?.currentStep)) body.currentStep = err.extra.currentStep;
    if (typeof err.extra?.path === "string") body.path = err.extra.path.slice(0, 80); // §2.4: truncated to 80 chars
    for (const [k, v] of Object.entries(err.headers ?? {})) {
      const lk = k.toLowerCase();
      if (lk === "content-type" || lk === "cache-control" || lk === "x-request-id" || lk === "set-cookie") continue;
      if (typeof v === "string" && !/[\r\n]/.test(v)) extraHeaders[k] = v;
    }
  } else {
    const name = (err as { name?: unknown })?.name;
    console.error(JSON.stringify({ level: "error", evt: "internal", requestId: rid, name: typeof name === "string" ? name : "unknown" }));
  }

  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...extraHeaders,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Request-Id": rid,
    },
  });
}

// ---------------------------------------------------------------------------------------------
// Audit hand-off. The store lives in _lib/audit.mts (owner agent-console-engineer); event shape docs/13 §6.3.
// ---------------------------------------------------------------------------------------------
export interface AuthAuditEvent {
  type: "aal2_break_glass" | "config_error" | "forbidden_env_present";
  userId: string | null;
  role: Role | null;
  aal: Aal | null;
  route?: string | null;
  requestId?: string | null;
  data: Record<string, unknown>;
}
type AuditSink = (event: AuthAuditEvent) => unknown | Promise<unknown>;
let auditSink: AuditSink | null = null;
const auditedOnce = new Set<string>();

/** Registers the audit writer (audit.mts or a test). Pass null to restore the default (dynamic import of ./audit.mts). */
export function setAuditSink(fn: AuditSink | null): void {
  auditSink = fn;
}

type AuditLoader = () => Promise<{ writeAudit?: AuditSink }>;
const defaultAuditLoader: AuditLoader = () => import("./audit.mts") as Promise<{ writeAudit?: AuditSink }>;
let auditLoader: AuditLoader = defaultAuditLoader;

/**
 * Writes an audit event. Never throws. Returns false if the write failed, or, with `required` (break-glass),
 * if no audit writer could be loaded: a log line is not an audit record.
 */
async function emitAudit(event: AuthAuditEvent, opts: { onceKey?: string; required?: boolean } = {}): Promise<boolean> {
  if (opts.onceKey) {
    if (auditedOnce.has(opts.onceKey)) return true;
    auditedOnce.add(opts.onceKey);
  }
  let sink = auditSink;
  if (!sink) {
    try {
      const mod = await auditLoader();
      if (typeof mod.writeAudit === "function") sink = mod.writeAudit;
    } catch { /* audit module not present yet: fall back to the log line below */ }
  }
  if (!sink) {
    console.warn(JSON.stringify({ level: "warn", evt: "audit.fallback", audit: event }));
    return !opts.required;
  }
  try {
    await sink(event);
    return true;
  } catch {
    logAuth("audit.write_failed", event.type);
    return false;
  }
}

/** Test hook: replace how ./audit.mts is loaded (null restores the default dynamic import). */
export function __setAuditLoaderForTests(fn: AuditLoader | null): void {
  auditLoader = fn ?? defaultAuditLoader;
}

/** Test hook: forget the cached JWKS and once-only audit markers. Roles are never cached. */
export function __resetAuthCachesForTests(): void {
  jwksCache.clear();
  auditedOnce.clear();
}
