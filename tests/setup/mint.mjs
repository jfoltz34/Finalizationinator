// Mint test tokens from a running Supabase mock (works across processes, e.g. Playwright or netlify dev).
// const t = await mintToken({ user: 'admin', aal: 'aal2' });            // valid
// const t = await mintToken({ kind: 'expired', user: 'user' });         // also wrong-iss|wrong-aud|none|hs256|tampered|unknown-kid
export async function mintToken(opts = {}, base = process.env.SUPABASE_URL ?? "http://127.0.0.1:54321") {
  const r = await fetch(`${base}/__test/mint`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(opts) });
  if (!r.ok) throw new Error(`mint failed: ${r.status} ${await r.text()}`);
  return (await r.json()).token;
}
export const resetMocks = (env = process.env) => Promise.all([
  fetch(`${env.SUPABASE_URL ?? "http://127.0.0.1:54321"}/__test/reset`, { method: "POST" }),
  fetch(`${env.ANTHROPIC_BASE_URL ?? "http://127.0.0.1:54322"}/__test/reset`, { method: "POST" }),
  fetch(`${env.GITHUB_API_URL ?? "http://127.0.0.1:54323"}/__test/reset`, { method: "POST" }),
]);
