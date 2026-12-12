// C1: expectedOrigin / requireJsonPost (docs/13 §2.5 as amended by Rowan for C1): production reads SITE_URL only
// (503 config_error when it is missing); elsewhere DEPLOY_PRIME_URL, then URL; localhost:8888 only in "dev".
import { describe, it, expect, vi } from "vitest";
import { expectedOrigin, requireJsonPost, remainingMs, functionTimeLimitMs } from "../../netlify/functions/_lib/http.mts";

const req = (origin, extra = {}) => new Request("https://x/api/x", { method: "POST", headers: { "content-type": "application/json", ...(origin ? { origin } : {}), ...extra } });
const codeOf = (fn) => { try { fn(); return null; } catch (e) { return `${e.status} ${e.code}`; } };

describe("expectedOrigin", () => {
  it("production: SITE_URL only, never URL or DEPLOY_PRIME_URL", () => {
    vi.stubEnv("CONTEXT", "production");
    vi.stubEnv("SITE_URL", "https://qa.example.com/some/path");
    vi.stubEnv("URL", "https://other.netlify.app");
    vi.stubEnv("DEPLOY_PRIME_URL", "https://preview.netlify.app");
    expect(expectedOrigin()).toBe("https://qa.example.com");
    expect(codeOf(() => requireJsonPost(req("https://qa.example.com")))).toBeNull();
    expect(codeOf(() => requireJsonPost(req("https://other.netlify.app")))).toBe("403 forbidden_origin");
    expect(codeOf(() => requireJsonPost(req("http://localhost:8888")))).toBe("403 forbidden_origin");
  });
  it("production without SITE_URL → 503 config_error", () => {
    vi.stubEnv("CONTEXT", "production");
    vi.stubEnv("SITE_URL", "");
    vi.stubEnv("URL", "https://other.netlify.app");
    expect(expectedOrigin()).toBeNull();
    expect(codeOf(() => requireJsonPost(req("https://other.netlify.app")))).toBe("503 config_error");
  });
  it("deploy-preview: DEPLOY_PRIME_URL, then URL; never localhost", () => {
    vi.stubEnv("CONTEXT", "deploy-preview");
    vi.stubEnv("DEPLOY_PRIME_URL", "https://deploy-preview-1--site.netlify.app");
    expect(expectedOrigin()).toBe("https://deploy-preview-1--site.netlify.app");
    vi.stubEnv("DEPLOY_PRIME_URL", "");
    vi.stubEnv("URL", "https://site.netlify.app");
    expect(expectedOrigin()).toBe("https://site.netlify.app");
    vi.stubEnv("URL", "");
    expect(expectedOrigin()).toBeNull();
    expect(codeOf(() => requireJsonPost(req("http://localhost:8888")))).toBe("403 forbidden_origin");
  });
  it("dev: localhost:8888 as the last fallback", () => {
    vi.stubEnv("CONTEXT", "dev");
    vi.stubEnv("DEPLOY_PRIME_URL", "");
    vi.stubEnv("URL", "");
    expect(expectedOrigin()).toBe("http://localhost:8888");
  });
  it("Sec-Fetch-Site cross-site, Origin null and missing are refused; content type first", () => {
    vi.stubEnv("CONTEXT", "dev");
    vi.stubEnv("URL", "http://localhost:8888");
    expect(codeOf(() => requireJsonPost(req("http://localhost:8888", { "sec-fetch-site": "cross-site" })))).toBe("403 forbidden_origin");
    expect(codeOf(() => requireJsonPost(req("null")))).toBe("403 forbidden_origin");
    expect(codeOf(() => requireJsonPost(req(null)))).toBe("403 forbidden_origin");
    expect(codeOf(() => requireJsonPost(req("https://evil.example", { "content-type": "text/plain" })))).toBe("415 unsupported_media_type");
  });
});

describe("request deadline (R4 finding 1)", () => {
  it("FUNCTION_TIME_LIMIT_MS defaults to 26000; deadline = limit - 1500 - elapsed, at least 1 s", () => {
    vi.stubEnv("FUNCTION_TIME_LIMIT_MS", "");
    expect(functionTimeLimitMs()).toBe(26000);
    const t0 = 1_000_000;
    expect(remainingMs(t0, t0)).toBe(24500);
    expect(remainingMs(t0, t0 + 4000)).toBe(20500);
    expect(remainingMs(t0, t0 + 60000)).toBe(1000);
    vi.stubEnv("FUNCTION_TIME_LIMIT_MS", "10000");
    expect(remainingMs(t0, t0)).toBe(8500);
    vi.stubEnv("FUNCTION_TIME_LIMIT_MS", "abc");
    expect(functionTimeLimitMs()).toBe(26000);
  });
});
