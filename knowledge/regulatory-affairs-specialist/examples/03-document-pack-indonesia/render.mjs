// Renders a document-pack checklist (JSON) to Markdown for QA review.
// Usage: node render.mjs id-document-pack.json > checklist.md
import { readFileSync } from 'node:fs';

const STATUS = { have: 'Have', missing: 'Missing', 'needs-verification': 'Needs verification' };
const cell = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');

export function render(pack) {
  const out = [
    `# Document pack: ${cell(pack.product)} → ${cell(pack.destination_name)}`, '',
    `Dosage form: ${pack.dosage_form} · Prepared: ${pack.prepared}`, '',
    `> ${pack.disclaimer}`, '',
  ];
  const groups = [...new Set(pack.items.map((i) => i.group))];
  for (const g of groups) {
    out.push(`## ${g}`, '', '| Document | Issuer | Status | Evidence | Source | Last verified |', '|---|---|---|---|---|---|');
    for (const i of pack.items.filter((x) => x.group === g)) {
      const stamp = i.confidence === 'verified' ? '' : ' **NEEDS VERIFICATION**';
      out.push(`| ${cell(i.document)}${stamp} | ${cell(i.issuer)} | ${STATUS[i.status] ?? '?'} | ${cell(i.evidence) || '-'} | ${cell(i.source)} | ${i.last_verified ?? 'not yet'} |`);
    }
    out.push('');
  }
  const open = pack.items.filter((i) => i.status !== 'have');
  out.push(`**Open items: ${open.length} of ${pack.items.length}.** Release is blocked until every item is "Have" and the QA lead has signed off each source.`);
  return out.join('\n') + '\n';
}

if (import.meta.url === `file://${process.argv[1]}`) {
  process.stdout.write(render(JSON.parse(readFileSync(process.argv[2], 'utf8'))));
}
