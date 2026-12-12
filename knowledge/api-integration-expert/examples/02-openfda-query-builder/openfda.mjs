// openFDA query builder + response handling. Rules from open.fda.gov source (see docs/01-03).
import { createClient } from '../01-resilient-upstream-client/upstream-client.mjs';

export const LIMITS = { limit: 1000, skip: 25000 }; // query-parameters.md

/** Escape one search term/phrase: spaces -> '+', strip quotes. */
export const phrase = (text) => `"${String(text).replace(/"/g, '').trim().replace(/\s+/g, '+')}"`;
export const field = (name, value) => `${name}:${value}`;
export const and = (...t) => t.join('+AND+');
export const or = (...t) => `(${t.join('+OR+')})`; // grouping with parentheses
export const range = (a, b) => `[${a}+TO+${b}]`;   // inclusive date/number range

// Keep openFDA syntax characters literal; percent-encode everything else.
const encodeSearch = (s) => encodeURIComponent(s)
  .replace(/%2B/g, '+').replace(/%3A/g, ':').replace(/%22/g, '"').replace(/%5B/g, '[').replace(/%5D/g, ']')
  .replace(/%28/g, '(').replace(/%29/g, ')').replace(/%2A/g, '*');

/**
 * Build https://api.fda.gov/<endpoint>.json?... ; api_key goes FIRST (authentication page).
 * `search` must already be in openFDA syntax (use phrase/field/and/or helpers).
 */
export function buildUrl({ base = 'https://api.fda.gov', endpoint, apiKey, search, sort, count, limit, skip }) {
  if (limit != null && !(Number.isInteger(limit) && limit >= 1 && limit <= LIMITS.limit)) throw new RangeError('limit must be 1..1000');
  if (skip != null && !(Number.isInteger(skip) && skip >= 0 && skip <= LIMITS.skip)) throw new RangeError('skip must be 0..25000 (use search_after beyond)');
  if (skip != null && count) throw new RangeError('skip is meaningless with count');
  const p = [];
  if (apiKey) p.push(`api_key=${encodeURIComponent(apiKey)}`);
  if (search) p.push(`search=${encodeSearch(search)}`);
  if (sort) p.push(`sort=${encodeSearch(sort)}`);
  if (count) p.push(`count=${encodeSearch(count)}`);
  if (limit != null) p.push(`limit=${limit}`);
  if (skip != null) p.push(`skip=${skip}`);
  return `${base}/${endpoint.replace(/^\/|\.json$/g, '')}.json${p.length ? '?' + p.join('&') : ''}`;
}

/** Normalize a response. 404 = no matches => empty (docs/02 [verify]); never trust upstream text. */
export function normalize(result, url) {
  const base = { fetchedAt: result.fetchedAt, source: url.replace(/api_key=[^&]*&?/, '') };
  if (result.status === 404) return { ...base, total: 0, results: [], empty: true };
  const d = result.data;
  if (!d || !Array.isArray(d.results)) throw new Error('source format changed');
  return { ...base, total: d.meta?.results?.total ?? d.results.length, results: d.results, empty: d.results.length === 0, lastUpdated: d.meta?.last_updated };
}

export async function query(opts, client = createClient()) {
  const url = buildUrl(opts);
  const r = await client.getJson(url, { acceptStatuses: [404], source: 'https://api.fda.gov' });
  return normalize(r, url);
}
