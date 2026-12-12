// Vitest globalSetup: start the three mocks in-process unless something already listens on their ports
// (e.g. `node tests/mocks/start-all.mjs` is running). Tests then use TEST_ENV URLs; for token minting call
// POST ${SUPABASE_URL}/__test/mint or import tests/mocks/tokens.mjs helpers.
import { startAll } from "../mocks/start-all.mjs";

let running;
export async function setup() {
  try { running = await startAll(); }
  catch (e) { if (e?.code !== "EADDRINUSE") throw e; console.warn("[global-mocks] ports busy: assuming mocks are already running"); }
}
export async function teardown() { await running?.stop(); }
