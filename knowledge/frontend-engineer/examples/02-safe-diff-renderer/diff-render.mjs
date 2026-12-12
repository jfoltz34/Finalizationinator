// Safe unified-diff renderer. Every piece of server/model-provided text goes in via textContent.
// There is deliberately no innerHTML, insertAdjacentHTML or DOMParser in this file.

/** Parse unified diff text into typed lines. Pure function: unit-testable without a DOM. */
export function parseUnifiedDiff(text) {
  const lines = String(text).replace(/\r\n/g, '\n').split('\n');
  if (lines.at(-1) === '') lines.pop();
  let inHunk = false;
  return lines.map((raw) => {
    if (raw.startsWith('@@')) { inHunk = true; return { kind: 'hunk', text: raw }; }
    if (!inHunk) return { kind: 'meta', text: raw };               // ---/+++/diff/index headers
    if (raw.startsWith('+')) return { kind: 'add', text: raw.slice(1) };
    if (raw.startsWith('-')) return { kind: 'del', text: raw.slice(1) };
    if (raw.startsWith('\\')) return { kind: 'meta', text: raw };   // "\ No newline at end of file"
    return { kind: 'ctx', text: raw.startsWith(' ') ? raw.slice(1) : raw };
  });
}

const MARK = { add: '+', del: '\u2212', ctx: '\u00a0', hunk: '', meta: '' };   // U+2212 real minus sign
const LABEL = { add: 'Added: ', del: 'Removed: ', ctx: '', hunk: 'Section: ', meta: 'File: ' };

function el(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;   // text node, never parsed as HTML
  return e;
}

/** Render into `container` (replaces children). Returns the number of changed lines. */
export function renderDiff(container, diffText) {
  const rows = parseUnifiedDiff(diffText);
  const root = el('div', 'diff');
  root.setAttribute('role', 'group');
  root.setAttribute('aria-label', 'Proposed changes');
  let changed = 0;
  for (const r of rows) {
    const line = el('div', `diff-line diff-${r.kind}`);
    if (r.kind === 'add' || r.kind === 'del') changed++;
    if (MARK[r.kind]) { const m = el('span', 'diff-marker', MARK[r.kind]); m.setAttribute('aria-hidden', 'true'); line.append(m); }
    if (LABEL[r.kind]) line.append(el('span', 'sr-only', LABEL[r.kind]));
    line.append(el('span', 'diff-text', r.text === '' ? '\u00a0' : r.text));
    root.append(line);
  }
  container.replaceChildren(root);
  return changed;
}
