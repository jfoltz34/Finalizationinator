// Mint test tokens from a running Supabase mock (works across processes, e.g. Playwright or netlify dev).
// const t = await mintToken({ user: 'admin', aal: 'aal2' });            // valid
// const t = await mintToken({ kind: 'expired', user: 'user' });         // also wrong-iss|wrong-aud|none|hs256|tampered|unknown-kid
import { TEST_ENV } from "./env.test.mjs";
export async function mintToken(opts = {}, base = TEST_ENV.SUPABASE_URL) {
  const r = await fetch(`${base}/__test/mint`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(opts) });
  if (!r.ok) throw new Error(`mint failed: ${r.status} ${await r.text()}`);
  return (await r.json()).token;
}
export const resetMocks = (env = process.env) => Promise.all([
  fetch(`${env.SUPABASE_URL ?? TEST_ENV.SUPABASE_URL}/__test/reset`, { method: "POST" }),
  fetch(`${env.ANTHROPIC_BASE_URL ?? TEST_ENV.ANTHROPIC_BASE_URL}/__test/reset`, { method: "POST" }),
  fetch(`${env.GITHUB_API_URL ?? TEST_ENV.GITHUB_API_URL}/__test/reset`, { method: "POST" }),
]);
