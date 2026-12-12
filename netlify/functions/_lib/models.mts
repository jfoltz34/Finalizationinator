// The ONE model map (baseline L-4, docs/13 §4.3, SEC-AI-06). Agent front matter names an alias;
// this table turns it into the Claude API model ID. Anything else is refused, at build time
// (scripts/build-agents.mjs imports this file) and at request time.
// IDs: knowledge/agent-console-engineer/docs/04-models.md (platform.claude.com models overview).

export const MODEL_IDS = Object.freeze({
  opus: "claude-opus-5-5",
  sonnet: "claude-sonnet-5-5",
  haiku: "claude-haiku-5-5",
});

export type ModelAlias = keyof typeof MODEL_IDS;

export function isModelAlias(value: unknown): value is ModelAlias {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(MODEL_IDS, value);
}

/** API model ID for an alias. Throws on anything outside the map (never falls back to a default). */
export function modelIdFor(alias: unknown): string {
  if (!isModelAlias(alias)) throw new Error(`unknown model alias: ${String(alias).slice(0, 40)}`);
  return MODEL_IDS[alias];
}
