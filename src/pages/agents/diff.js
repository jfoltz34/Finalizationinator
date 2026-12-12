// Server-provided unified diff, rendered as text with real +/- markers. textContent only; there is no
// innerHTML, insertAdjacentHTML or DOMParser in this file (frontend-engineering skill, SEC-WEB).
import { h } from '../../app/dom.js';

export function parseUnifiedDiff(text) {
  const lines = String(text).replace(/\r\n/g, '\n').split('\n');
  if (lines.at(-1) === '') lines.pop();
  let inHunk = false;
  return lines.map((raw) => {
    if (raw.startsWith('@@')) { inHunk = true; return { kind: 'hunk', text: raw }; }
    if (!inHunk) return { kind: 'meta', text: raw };
    if (raw.startsWith('+')) return { kind: 'add', text: raw.slice(1) };
    if (raw.startsWith('-')) return { kind: 'del', text: raw.slice(1) };
    if (raw.startsWith('\\')) return { kind: 'meta', text: raw };
    return { kind: 'ctx', text: raw.startsWith(' ') ? raw.slice(1) : raw };
  });
}

const MARK = { add: '+', del: '−', ctx: ' ', hunk: '', meta: '' };
const LABEL = { add: 'Added: ', del: 'Removed: ', ctx: '', hunk: 'Section: ', meta: 'File: ' };

export function renderDiff(unified) {
  const rows = parseUnifiedDiff(unified).map((r) => h('div', { class: `diff-line diff-${r.kind}` },
    MARK[r.kind] ? h('span', { class: 'diff-marker', 'aria-hidden': 'true' }, MARK[r.kind]) : null,
    LABEL[r.kind] ? h('span', { class: 'sr-only' }, LABEL[r.kind]) : null,
    h('span', { class: 'diff-text' }, r.text === '' ? ' ' : r.text)));
  return h('div', { class: 'diff', role: 'group', 'aria-label': 'Proposed changes', tabindex: '0' }, rows);
}
