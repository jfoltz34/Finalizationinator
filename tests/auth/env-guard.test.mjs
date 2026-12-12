// Guard: unit and function tests must never be able to reach the live Supabase project.
import { describe, it, expect } from "vitest";

describe("test environment points only at loopback", () => {
  it("import.meta.env has no supabase.co URL and a dummy publishable key", () => {
    expect(import.meta.env.VITE_SUPABASE_URL).not.toMatch(/supabase\.co/i);
    expect(import.meta.env.VITE_SUPABASE_URL).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
    expect(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY).toBe("sb_publishable_TEST_ONLY");
  });
  it("process.env upstream URLs are loopback and keys are the dummies", () => {
    for (const k of ["SUPABASE_URL", "VITE_SUPABASE_URL", "ANTHROPIC_BASE_URL", "GITHUB_API_URL"]) {
      expect(process.env[k], k).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
    }
    expect(process.env.GITHUB_TOKEN).toBe("test-github-token");
    expect(process.env.ANTHROPIC_API_KEY).toBe("test-anthropic-key");
    expect(process.env.CONTEXT).not.toBe("production");
  });
});
