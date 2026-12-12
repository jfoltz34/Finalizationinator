// toResponse (docs/13 §2.4, SEC-ENV-06) and the config reader (SEC-ENV-02..05, SEC-AUTH-05/08; ABUSE-29, -31, -32).
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { HttpError, requireUser, toResponse, __resetAuthCachesForTests } from "../../netlify/functions/_lib/auth.mts";
import {
  FORBIDDEN_ENV_NAMES, PINNED_SUPABASE_URL, deployContext, isProductionContext, loadAuthConfig, requireAal2, resolveUpstreamBaseUrl, __resetConfigCacheForTests,
} from "../../netlify/functions/_lib/config.mts";
import { expectHttpError, req } from "./helpers.mjs";

describe("toResponse", () => {
  it("HttpError -> status, flat body, no-store, X-Request-Id, extra headers", async () => {
    const r = toResponse(new HttpError(429, "rate_limited", { "Retry-After": "30" }), "req-1");
    expect(r.status).toBe(429);
    expect(await r.json()).toEqual({ error: "rate_limited", requestId: "req-1" });
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(r.headers.get("x-request-id")).toBe("req-1");
    expect(r.headers.get("retry-after")).toBe("30");
    expect(r.headers.get("content-type")).toMatch(/^application\/json/);
  });

  it("only currentStep and path (<= 80 chars) are allowed as extra fields", async () => {
    const r = toResponse(new HttpError(409, "step_mismatch", {}, { currentStep: 3 }), "r");
    expect(await r.json()).toEqual({ error: "step_mismatch", requestId: "r", currentStep: 3 });
    const p = toResponse(new HttpError(422, "invalid", {}, { path: "x".repeat(200), secret: "nope" }), "r");
    const body = await p.json();
    expect(body.path).toHaveLength(80);
    expect(body).not.toHaveProperty("secret");
  });

  it("anything else -> 500 internal without message or stack", async () => {
    for (const e of [new Error("db password is hunter2"), "string thrown", null, { status: 401, code: "unauthorized" }]) {
      const r = toResponse(e, "r");
      expect(r.status).toBe(500);
      const text = await r.text();
      expect(JSON.parse(text)).toEqual({ error: "internal", requestId: "r" });
      expect(text).not.toMatch(/hunter2|stack|at /);
    }
  });

  it("refuses header injection, overriding no-store, and a free-text code", async () => {
    const r = toResponse(new HttpError(401, "unauthorized", { "Cache-Control": "public", "X-Bad": "a\r\nSet-Cookie: x=1", "Set-Cookie": "a=b" }), "r");
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(r.headers.get("x-bad")).toBeNull();
    expect(r.headers.get("set-cookie")).toBeNull();
    const free = toResponse(new HttpError(400, "Something went wrong: details"), "r");
    expect(free.status).toBe(500);
  });

  it("generates a requestId when none is given", async () => {
    const body = await toResponse(new HttpError(404, "not_found"), "").json();
    expect(body.requestId).toMatch(/^[0-9a-f-]{36}$/);
  });
});

describe("config reader", () => {
  beforeEach(() => {
    __resetConfigCacheForTests();
    __resetAuthCachesForTests();
    vi.stubEnv("CONTEXT", "dev");
    vi.stubEnv("SUPABASE_URL", "http://127.0.0.1:54321");
    vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "sb_publishable_TEST_ONLY");
    vi.stubEnv("SUPABASE_JWT_VERIFY", "");
  });

  it("test config is valid; issuer and JWKS URL derive from SUPABASE_URL; empty mode = auto", () => {
    const r = loadAuthConfig();
    expect(r.ok).toBe(true);
    expect(r.config.issuer).toBe("http://127.0.0.1:54321/auth/v1");
    expect(r.config.jwksUrl).toBe("http://127.0.0.1:54321/auth/v1/.well-known/jwks.json");
    expect(r.config.jwtVerify).toBe("auto");
  });

  it("ABUSE-31 production pins SUPABASE_URL to the project host", () => {
    vi.stubEnv("CONTEXT", "production");
    expect(loadAuthConfig()).toEqual({ ok: false, problem: "supabase_url_not_pinned" }); // the mock is refused in production
    for (const bad of ["http://hifazyjrnbhkchlrzyqq.supabase.co", "https://evil.supabase.co", "https://hifazyjrnbhkchlrzyqq.supabase.co.evil.example", "https://hifazyjrnbhkchlrzyqq.supabase.co/x", "https://u:p@hifazyjrnbhkchlrzyqq.supabase.co"]) {
      vi.stubEnv("SUPABASE_URL", bad);
      expect(loadAuthConfig().ok, bad).toBe(false);
    }
    vi.stubEnv("SUPABASE_URL", `${PINNED_SUPABASE_URL}/`);
    expect(loadAuthConfig().ok).toBe(true);
  });

  it("outside production: the project URL or a loopback URL only", () => {
    vi.stubEnv("CONTEXT", "deploy-preview");
    vi.stubEnv("SUPABASE_URL", PINNED_SUPABASE_URL);
    expect(loadAuthConfig().ok).toBe(true);
    vi.stubEnv("SUPABASE_URL", "https://attacker.example");
    expect(loadAuthConfig()).toEqual({ ok: false, problem: "supabase_url_not_pinned" });
  });

  it.each(FORBIDDEN_ENV_NAMES)("ABUSE-32 forbidden env %s set -> config_error and gated requests 503 with no network", async (name) => {
    vi.stubEnv(name, "dummy-not-a-real-value");
    expect(loadAuthConfig()).toEqual({ ok: false, problem: "forbidden_env_present" });
    await expectHttpError(requireUser(req("a.b.c")), 503, "config_error");
  });

  it("a secret key or a non-anon legacy JWT in SUPABASE_PUBLISHABLE_KEY is refused; missing -> config_error", () => {
    vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "sb_secret_dummy");
    expect(loadAuthConfig().ok).toBe(false);
    const legacy = (role) => `${Buffer.from('{"alg":"HS256"}').toString("base64url")}.${Buffer.from(JSON.stringify({ role })).toString("base64url")}.sig`;
    vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", legacy("service_role"));
    expect(loadAuthConfig().ok).toBe(false);
    vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", legacy("anon"));
    expect(loadAuthConfig().ok).toBe(true);
    vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "");
    expect(loadAuthConfig()).toEqual({ ok: false, problem: "publishable_key_missing" });
  });

  it("SUPABASE_JWT_VERIFY accepts only auto|jwks|getuser", () => {
    for (const ok of ["auto", "jwks", "getuser"]) { vi.stubEnv("SUPABASE_JWT_VERIFY", ok); expect(loadAuthConfig().ok).toBe(true); }
    for (const bad of ["AUTO", "hs256", "none", " jwks"]) { vi.stubEnv("SUPABASE_JWT_VERIFY", bad); expect(loadAuthConfig()).toEqual({ ok: false, problem: "jwt_verify_mode_invalid" }); }
  });

  it("R3-5 a missing CONTEXT is production on Netlify (NETLIFY=true or SITE_ID), dev elsewhere", () => {
    vi.stubEnv("CONTEXT", "");
    vi.stubEnv("NETLIFY", "");
    vi.stubEnv("SITE_ID", "");
    expect(deployContext()).toBe("dev");
    vi.stubEnv("GITHUB_API_URL", "http://127.0.0.1:54323");
    expect(resolveUpstreamBaseUrl("GITHUB_API_URL", "https://api.github.com")).toMatchObject({ url: "http://127.0.0.1:54323", overridden: true });
    for (const [k, v] of [["NETLIFY", "true"], ["SITE_ID", "dummy-site-id"]]) {
      vi.stubEnv("NETLIFY", ""); vi.stubEnv("SITE_ID", "");
      vi.stubEnv(k, v);
      expect(deployContext(), k).toBe("production");
      expect(isProductionContext()).toBe(true);
      expect(resolveUpstreamBaseUrl("GITHUB_API_URL", "https://api.github.com")).toEqual({ ok: true, url: "https://api.github.com", overridden: false, ignoredOverride: true });
      vi.stubEnv("SUPABASE_URL", "http://127.0.0.1:54321");
      expect(loadAuthConfig()).toEqual({ ok: false, problem: "supabase_url_not_pinned" }); // mock refused
    }
    vi.stubEnv("CONTEXT", "deploy-preview"); // an explicit CONTEXT always wins
    expect(deployContext()).toBe("deploy-preview");
  });

  it("REQUIRE_AAL2 is off only for the exact string false", () => {
    vi.stubEnv("REQUIRE_AAL2", "false"); expect(requireAal2()).toBe(false);
    for (const v of ["true", "False", "0", "no", ""]) { vi.stubEnv("REQUIRE_AAL2", v); expect(requireAal2()).toBe(true); }
  });

  it("SEC-ENV-03 / ABUSE-28/29 overrides: ignored in production, loopback-only elsewhere", () => {
    vi.stubEnv("GITHUB_API_URL", "http://127.0.0.1:54323");
    expect(resolveUpstreamBaseUrl("GITHUB_API_URL", "https://api.github.com")).toEqual({ ok: true, url: "http://127.0.0.1:54323", overridden: true, ignoredOverride: false });
    vi.stubEnv("CONTEXT", "production");
    expect(resolveUpstreamBaseUrl("GITHUB_API_URL", "https://api.github.com")).toEqual({ ok: true, url: "https://api.github.com", overridden: false, ignoredOverride: true });
    vi.stubEnv("CONTEXT", "deploy-preview");
    vi.stubEnv("GITHUB_API_URL", "https://evil.example");
    expect(resolveUpstreamBaseUrl("GITHUB_API_URL", "https://api.github.com").ok).toBe(false);
    vi.stubEnv("ANTHROPIC_BASE_URL", "http://localhost.evil.example:54322");
    expect(resolveUpstreamBaseUrl("ANTHROPIC_BASE_URL", "https://api.anthropic.com").ok).toBe(false);
    vi.stubEnv("ANTHROPIC_BASE_URL", "");
    expect(resolveUpstreamBaseUrl("ANTHROPIC_BASE_URL", "https://api.anthropic.com")).toMatchObject({ ok: true, url: "https://api.anthropic.com" });
  });
});

describe("no secret-key paths in the auth code (ADR-006, SEC-ENV-05)", () => {
  it.each(["netlify/functions/_lib/auth.mts", "netlify/functions/me.mts", "supabase/migrations/20261212000000_profiles.sql"])("%s", (f) => {
    const src = readFileSync(new URL(`../../${f}`, import.meta.url), "utf8");
    expect(src).not.toMatch(/service_role_key|SERVICE_ROLE|sb_secret_|JWT_SECRET|SUPABASE_SECRET|APP_PASSWORD_HASH|SESSION_SECRET/);
    expect(src).not.toMatch(/process\.env|Netlify\.env/); // SEC-ENV-02: env reads only in _lib/config.mts
  });
});
