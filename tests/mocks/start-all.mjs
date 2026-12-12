// Start all three mocks: node tests/mocks/start-all.mjs  (Supabase 54321, Anthropic 54322, GitHub 54323).
// Also importable: `const { stop } = await startAll()` (used by tests/setup/global-mocks.mjs).
import { startSupabaseMock } from "./supabase-mock.mjs";
import { startAnthropicMock } from "./anthropic-mock.mjs";
import { startGitHubMock } from "./github-mock.mjs";
import { isMain } from "./http-util.mjs";

export async function startAll() {
  const supabase = await startSupabaseMock();
  const anthropic = await startAnthropicMock().catch(async (e) => { await supabase.close(); throw e; });
  const github = await startGitHubMock().catch(async (e) => { await supabase.close(); await anthropic.close(); throw e; });
  return { supabase, anthropic, github, stop: () => Promise.all([supabase.close(), anthropic.close(), github.close()]) };
}

if (isMain(import.meta.url)) {
  const m = await startAll();
  console.log(`[mocks] supabase  ${m.supabase.url}  (issuer ${m.supabase.issuer})`);
  console.log(`[mocks] anthropic ${m.anthropic.url}`);
  console.log(`[mocks] github    ${m.github.url}  (repo ${m.github.repo})`);
  console.log("[mocks] ready. Ctrl-C to stop.");
  for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => m.stop().then(() => process.exit(0)));
}
