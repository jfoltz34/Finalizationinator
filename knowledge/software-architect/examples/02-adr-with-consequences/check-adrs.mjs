// Fitness function for the ADR log: every entry follows the project format
// "## ADR-NNN: title (YYYY-MM-DD)" -> **Decision:** -> **Consequences**,
// numbers are unique and increase by one. Usage: node check-adrs.mjs <file>...
import { readFileSync } from "node:fs";

export function checkAdrs(markdown, { startAt } = {}) {
  const problems = [];
  const heads = [...markdown.matchAll(/^## (ADR-(\d{3})): (.+?)(?: \((\d{4}-\d{2}-\d{2})\))?$/gm)];
  if (heads.length === 0) problems.push("no ADR headings found");
  heads.forEach((h, i) => {
    const [, id, num, title, date] = h;
    const body = markdown.slice(h.index + h[0].length, heads[i + 1]?.index ?? markdown.length);
    if (!date) problems.push(`${id}: heading needs a date "(YYYY-MM-DD)"`);
    else if (Number.isNaN(Date.parse(date))) problems.push(`${id}: bad date ${date}`);
    if (!/^\*\*Decision:?\*\*/m.test(body)) problems.push(`${id}: missing **Decision:**`);
    if (!/^\*\*Consequences/m.test(body)) problems.push(`${id}: missing **Consequences**`);
    if (/\b(sk-ant-|ghp_|github_pat_)[A-Za-z0-9_-]{8,}/.test(body)) problems.push(`${id}: looks like a secret`);
    const expected = (startAt ?? Number(heads[0][2])) + i;
    if (Number(num) !== expected) problems.push(`${id}: expected ADR-${String(expected).padStart(3, "0")}`);
    if (title.length > 100) problems.push(`${id}: title longer than 100 characters`);
  });
  return problems;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  let bad = 0;
  for (const f of process.argv.slice(2)) {
    const p = checkAdrs(readFileSync(f, "utf8"));
    console.log(p.length ? `FAIL ${f}\n  - ${p.join("\n  - ")}` : `ok   ${f}`);
    bad += p.length;
  }
  process.exit(bad ? 1 : 0);
}
