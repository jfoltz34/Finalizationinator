// `next` allow-list (SEC-AUTH-11, docs/13 §1.2). Pure: no DOM, no Supabase, unit-testable.
// Exactly one of the five fixed pages, or /agents/?agent=<name> (name <= 64, ^[a-z0-9]+(-[a-z0-9]+)*$).
// The whole string is matched, never parsed and rebuilt, so encodings and tricks cannot slip through.
const FIXED = new Set(['/', '/agents/', '/how-it-works/', '/resources/', '/guide/']);
const AGENT_NEXT = /^\/agents\/\?agent=[a-z0-9]+(-[a-z0-9]+)*$/;
const AGENT_PREFIX = '/agents/?agent='.length;

export function safeNext(raw, fallback = null) {
  if (typeof raw !== 'string') return fallback;
  if (FIXED.has(raw)) return raw;
  if (raw.length > AGENT_PREFIX + 64) return fallback;
  return AGENT_NEXT.test(raw) ? raw : fallback;
}
