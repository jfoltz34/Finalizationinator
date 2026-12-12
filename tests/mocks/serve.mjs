// Same three mocks as start-all.mjs, under another file name: used by playwright.config.mjs so that a stray
// `pkill -f start-all` from another session cannot kill the mocks of a running e2e suite.
import { startAll } from "./start-all.mjs";

const m = await startAll();
console.log(`[mocks] supabase ${m.supabase.url} anthropic ${m.anthropic.url} github ${m.github.url}`);
for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => m.stop().then(() => process.exit(0)));
