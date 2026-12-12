// eCFR URL builders + tiny XML heading extraction. Endpoint list: docs/02-data-apis.md (read by lead 2026-12-11).

const BASE = 'https://www.ecfr.gov';
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TITLE = /^\d{1,2}$/;
const SAFE = /^[A-Za-z0-9.\-]+$/; // part / section ids like 111 or 101.36

function check(re, v, name) { if (!re.test(String(v))) throw new TypeError(`bad ${name}`); return String(v); }

export const ecfrUrls = {
  titles: (base = BASE) => `${base}/api/versioner/v1/titles.json`,
  structure: (date, title, base = BASE) => `${base}/api/versioner/v1/structure/${check(DATE, date, 'date')}/title-${check(TITLE, title, 'title')}.json`,
  versions: (title, { part, section } = {}, base = BASE) => withQ(`${base}/api/versioner/v1/versions/title-${check(TITLE, title, 'title')}.json`, { part, section }),
  fullXml: (date, title, { part, section } = {}, base = BASE) => withQ(`${base}/api/versioner/v1/full/${check(DATE, date, 'date')}/title-${check(TITLE, title, 'title')}.xml`, { part, section }),
};
function withQ(url, q) {
  const p = Object.entries(q).filter(([, v]) => v != null).map(([k, v]) => `${k}=${check(SAFE, v, k)}`);
  return p.length ? `${url}?${p.join('&')}` : url;
}

/** Latest issue date for a title from titles.json (shape per lead's notes: summary per title incl. latest issue date [verify field names]). */
export function latestIssueDate(titlesJson, number) {
  const t = titlesJson?.titles?.find((x) => x.number === number);
  return t?.latest_issue_date ?? null;
}

/** Fetch XML. We ask for gzip explicitly (eCFR requires a compression-capable Accept-Encoding). */
export async function fetchXml(url, fetchImpl = fetch) {
  const res = await fetchImpl(url, { headers: { 'Accept-Encoding': 'gzip' }, signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`source unavailable (${res.status})`);
  return { xml: await res.text(), fetchedAt: new Date().toISOString(), source: url };
}

const decode = (s) => s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');

/** Heading of one section (N attribute like "§ 111.1"). Text only; markup stripped; treat as untrusted. */
export function sectionHeading(xml, sectionNumber) {
  const re = /<DIV8\b([^>]*)>\s*<HEAD>([\s\S]*?)<\/HEAD>/g;
  for (let m; (m = re.exec(xml));) {
    const n = /\bN="([^"]*)"/.exec(m[1]);
    if (n && decode(n[1]).replace(/^§\s*/, '') === sectionNumber) return decode(m[2].replace(/<[^>]+>/g, '')).trim();
  }
  return null;
}
