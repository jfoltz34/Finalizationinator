// Single config reader for the Functions (docs/07 SEC-ENV-02). Owner: supabase-auth-engineer (B2).
//
// Every env read for these names goes through this file. It validates, never logs or returns a value
// it did not have to, and fails closed: a bad configuration makes gated routes answer 503 (docs/13 §2.4
// `not_configured`), it never makes them more permissive.
//
//   SEC-ENV-04  production SUPABASE_URL is pinned to the project URL (not secret, baseline B-3);
//               outside production only that URL or a loopback URL (the mock on 54321) is accepted.
//   SEC-ENV-05  forbidden env names present -> gated routes 503 (audit `forbidden_env_present`).
//   SEC-ENV-03  ANTHROPIC_BASE_URL / GITHUB_API_URL: ignored in production, loopback-only elsewhere.
//   SEC-AUTH-05 SUPABASE_JWT_VERIFY must be auto|jwks|getuser (unset = auto); anything else -> 503.
//   SEC-AUTH-08 REQUIRE_AAL2 is off only for the exact string "false".
//
// Only env var NAMES appear in this file. No key value, ever (ADR-006).

export const PINNED_SUPABASE_URL = "https://hifazyjrnbhkchlrzyqq.supabase.co";
export const DEFAULT_ANTHROPIC_BASE_URL = "https://api.anthropic.com";
export const DEFAULT_GITHUB_API_URL = "https://api.github.com";

/** Names that must never be set for this site (docs/07 SEC-ENV-05, docs/13 §8). The list itself is the only place they appear. */
export const FORBIDDEN_ENV_NAMES: readonly string[] = Object.freeze([
  "SUPABASE_SECRET_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "SUPABASE_JWT_SECRET",
  "APP_PASSWORD_HASH",
  "SESSION_SECRET",
]);

export type JwtVerifyMode = "auto" | "jwks" | "getuser";

export interface AuthConfig {
  context: string;           // CONTEXT, or "dev"
  isProduction: boolean;
  supabaseUrl: string;       // normalised origin, no trailing slash
  issuer: string;            // `${supabaseUrl}/auth/v1`
  jwksUrl: string;           // `${supabaseUrl}/auth/v1/.well-known/jwks.json`
  publishableKey: string;    // sent as `apikey` to Supabase only; never logged or returned
  jwtVerify: JwtVerifyMode;
  requireAal2: boolean;      // false only when REQUIRE_AAL2 === "false"
}

/** Why a config is unusable. Internal reason, for server logs and audit only (never sent to a client). */
export type ConfigProblem =
  | "forbidden_env_present"
  | "supabase_url_missing"
  | "supabase_url_invalid"
  | "supabase_url_not_pinned"
  | "publishable_key_missing"
  | "publishable_key_not_publishable"
  | "jwt_verify_mode_invalid";

export type ConfigResult = { ok: true; config: AuthConfig } | { ok: false; problem: ConfigProblem };

/** Reads one env var: Netlify.env in Functions, process.env in the local runner and in tests. */
export function readEnv(name: string): string | undefined {
  const n = (globalThis as { Netlify?: { env?: { get?: (k: string) => string | undefined } } }).Netlify;
  const v = n?.env?.get ? n.env.get(name) : undefined;
  if (v !== undefined && v !== null) return v;
  return typeof process !== "undefined" ? process.env[name] : undefined;
}

/**
 * The deploy context. A missing CONTEXT means "dev" only off Netlify (local runner, tests). On Netlify
 * (NETLIFY=true or SITE_ID set [verify: names per https://docs.netlify.com/configure-builds/environment-variables/])
 * a missing CONTEXT is treated as "production", so the test overrides (SEC-ENV-03) and the test Approve switch
 * can never switch on by accident (R3 finding 5).
 */
export function deployContext(): string {
  const ctx = readEnv("CONTEXT");
  if (ctx) return ctx;
  return readEnv("NETLIFY") === "true" || !!readEnv("SITE_ID") ? "production" : "dev";
}

export function isProductionContext(): boolean {
  return deployContext() === "production";
}

/** Forbidden names that are set (non-empty). Names only, never values. */
export function forbiddenEnvPresent(): string[] {
  return FORBIDDEN_ENV_NAMES.filter((k) => {
    const v = readEnv(k);
    return typeof v === "string" && v.length > 0;
  });
}

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

export function isLoopbackUrl(u: URL): boolean {
  return (u.protocol === "http:" || u.protocol === "https:") && LOOPBACK_HOSTS.has(u.hostname);
}

/** A bare origin: no credentials, path, query or fragment. Returns the origin or null. */
function bareOrigin(raw: string): URL | null {
  let u: URL;
  try { u = new URL(raw); } catch { return null; }
  if (u.username || u.password || u.search || u.hash) return null;
  if (u.pathname !== "/" && u.pathname !== "") return null;
  return u;
}

/** SEC-ENV-04. Returns the normalised origin or a problem. */
export function checkSupabaseUrl(raw: string | undefined, production: boolean): { ok: true; url: string } | { ok: false; problem: ConfigProblem } {
  if (!raw) return { ok: false, problem: "supabase_url_missing" };
  const u = bareOrigin(raw.trim());
  if (!u) return { ok: false, problem: "supabase_url_invalid" };
  const pinned = new URL(PINNED_SUPABASE_URL);
  const isPinned = u.protocol === "https:" && u.host === pinned.host; // host includes a port if one is set
  if (production) return isPinned ? { ok: true, url: pinned.origin } : { ok: false, problem: "supabase_url_not_pinned" };
  // Outside production: the project itself (deploy previews share it, docs/07 SEC-CTX-03) or a loopback mock.
  if (isPinned) return { ok: true, url: pinned.origin };
  if (isLoopbackUrl(u)) return { ok: true, url: u.origin };
  return { ok: false, problem: "supabase_url_not_pinned" };
}

/** The publishable key must not be a secret key or a legacy service_role JWT (ADR-006). Shape only; the value is never logged. */
export function checkPublishableKey(raw: string | undefined): { ok: true; key: string } | { ok: false; problem: ConfigProblem } {
  if (!raw || !raw.trim()) return { ok: false, problem: "publishable_key_missing" };
  const key = raw.trim();
  if (/^sb_secret_/i.test(key)) return { ok: false, problem: "publishable_key_not_publishable" };
  const parts = key.split(".");
  if (parts.length === 3) { // legacy anon key is a JWT; refuse one whose role is not anon
    try {
      const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
      if (payload?.role !== "anon") return { ok: false, problem: "publishable_key_not_publishable" };
    } catch {
      return { ok: false, problem: "publishable_key_not_publishable" };
    }
  }
  return { ok: true, key };
}

export function parseJwtVerifyMode(raw: string | undefined): JwtVerifyMode | null {
  if (raw === undefined || raw === "") return "auto";
  return raw === "auto" || raw === "jwks" || raw === "getuser" ? raw : null;
}

/** REQUIRE_AAL2: on unless exactly "false" (unset, "False", "0", "no" keep it on). */
export function requireAal2(): boolean {
  return readEnv("REQUIRE_AAL2") !== "false";
}

let cache: { sig: string; result: ConfigResult } | null = null;

/**
 * Validated Supabase auth config. Cached per instance; the cache is keyed on the inputs, so a changed
 * env (tests, a redeploy) is re-validated. Never throws.
 */
export function loadAuthConfig(): ConfigResult {
  const context = deployContext();
  const production = context === "production";
  const rawUrl = readEnv("SUPABASE_URL");
  const rawKey = readEnv("SUPABASE_PUBLISHABLE_KEY");
  const rawMode = readEnv("SUPABASE_JWT_VERIFY");
  const forbidden = forbiddenEnvPresent();
  const aal2 = requireAal2();
  // In-memory cache key only (never logged or returned).
  const sig = JSON.stringify([context, rawUrl ?? null, rawKey ?? null, rawMode ?? null, forbidden, aal2]);
  if (cache && cache.sig === sig) return cache.result;

  let result: ConfigResult;
  const url = checkSupabaseUrl(rawUrl, production);
  const key = checkPublishableKey(rawKey);
  const mode = parseJwtVerifyMode(rawMode);
  if (forbidden.length > 0) result = { ok: false, problem: "forbidden_env_present" };
  else if (!url.ok) result = { ok: false, problem: url.problem };
  else if (!key.ok) result = { ok: false, problem: key.problem };
  else if (!mode) result = { ok: false, problem: "jwt_verify_mode_invalid" };
  else {
    result = {
      ok: true,
      config: Object.freeze({
        context,
        isProduction: production,
        supabaseUrl: url.url,
        issuer: `${url.url}/auth/v1`,
        jwksUrl: `${url.url}/auth/v1/.well-known/jwks.json`,
        publishableKey: key.key,
        jwtVerify: mode,
        requireAal2: aal2,
      }),
    };
  }
  cache = { sig, result };
  return result;
}

/**
 * SEC-ENV-03: base URL for an upstream that tests may override (ANTHROPIC_BASE_URL, GITHUB_API_URL).
 * - production: the override is ignored (ignoredOverride: true, so the caller audits `config_override_ignored` once).
 * - elsewhere: honoured only for a loopback http(s) URL; any other value -> ok:false (caller answers 503, no request leaves).
 */
export function resolveUpstreamBaseUrl(
  envName: "ANTHROPIC_BASE_URL" | "GITHUB_API_URL",
  defaultUrl: string,
): { ok: true; url: string; overridden: boolean; ignoredOverride: boolean } | { ok: false; problem: "override_not_loopback" } {
  const raw = readEnv(envName);
  if (!raw) return { ok: true, url: defaultUrl, overridden: false, ignoredOverride: false };
  if (isProductionContext()) return { ok: true, url: defaultUrl, overridden: false, ignoredOverride: true };
  let u: URL;
  try { u = new URL(raw); } catch { return { ok: false, problem: "override_not_loopback" }; }
  if (!isLoopbackUrl(u) || u.username || u.password) return { ok: false, problem: "override_not_loopback" };
  return { ok: true, url: raw.replace(/\/+$/, ""), overridden: true, ignoredOverride: false };
}

/** Test hook: forget the cached validation. */
export function __resetConfigCacheForTests(): void {
  cache = null;
}
