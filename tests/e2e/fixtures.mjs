// `test` with a guard: any request to a *.supabase.co host (the live project) is blocked and fails the test.
// All specs we own import { test, expect } from "./fixtures.mjs".
import { test as base, expect } from "@playwright/test";

export const test = base.extend({
  liveGuard: [async ({ context }, use) => {
    const hits = [];
    await context.route(/^https?:\/\/([^/]+\.)?supabase\.co(\/|:|$)/i, (route) => { hits.push(route.request().url()); return route.abort("blockedbyclient"); });
    await use();
    expect(hits, "requests to the live Supabase host").toEqual([]);
  }, { auto: true }],
});
export { expect };
