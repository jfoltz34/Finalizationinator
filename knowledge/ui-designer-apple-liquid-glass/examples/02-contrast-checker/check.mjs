// WCAG 2.x contrast checker for tokens used on Liquid Glass.
// Reads ../03-ios-tokens/tokens.css, composites each glass layer over the
// worst-case backdrops (all 8 corners of the sRGB cube), and fails the run
// if any pair is below its threshold. Usage: node check.mjs [--json] [--tokens path/to/tokens.css]
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const argPath = process.argv.find((a, i) => process.argv[i - 1] === '--tokens');
const css = readFileSync(argPath ?? fileURLToPath(new URL('../03-ios-tokens/tokens.css', import.meta.url)), 'utf8');

// ---- token extraction -------------------------------------------------
// Light = first [data-platform="ios"] { } block. Dark = the [data-theme="dark"] block.
function block(startMarker) {
  const i = css.indexOf(startMarker);
  if (i < 0) throw new Error('block not found: ' + startMarker);
  const open = css.indexOf('{', i), close = css.indexOf('}', open);
  return css.slice(open + 1, close);
}
function vars(body) {
  const out = {};
  for (const m of body.matchAll(/--([\w-]+):\s*([^;]+);/g)) out[m[1]] = m[2].replace(/\/\*.*?\*\//g, '').trim();
  return out;
}
const light = vars(block('[data-platform="ios"] {'));
const dark = { ...light, ...vars(block('[data-platform="ios"][data-theme="dark"] {')) };

// ---- colour maths (WCAG 2.2 relative luminance) -----------------------
const hex = (h) => { h = h.replace('#', ''); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)); };
const lin = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
// Source-over in sRGB gamma space, which is how CSS composites by default.
const over = (top, alpha, under) => top.map((c, i) => c * alpha + under[i] * (1 - alpha));
const tint = (s) => s.split(/\s+/).map(Number);

// Worst-case backdrops: the sRGB cube corners. Contrast is monotone along each
// channel, so the extreme is at a corner; backdrop-filter blur/saturate cannot leave this cube.
const corners = [];
for (const r of [0, 255]) for (const g of [0, 255]) for (const b of [0, 255]) corners.push([r, g, b]);

// ---- pairs ------------------------------------------------------------
// layers = glass layers painted bottom -> top over the backdrop (each [rgb, alpha]).
const pairs = (t) => {
  const bar = [tint(t['glass-tint']), +t['glass-alpha-bar']];
  const sheet = [tint(t['glass-tint']), +t['glass-alpha-sheet']];
  const sel = [hex(t['color-surface-raised']), +t['glass-alpha-selected']];
  const T = (k) => hex(t[k]);
  return [
    // name, foreground, layers, min ratio, rule
    ['tab label (inactive) muted on bar', T('color-text-muted'), [bar], 4.5, 'text'],
    ['toolbar title on bar', T('color-text'), [bar], 4.5, 'text'],
    ['tab label (selected) primary on capsule on bar', T('color-primary'), [bar, sel], 4.5, 'text'],
    ['body text on sheet', T('color-text'), [sheet], 4.5, 'text'],
    ['muted text on sheet', T('color-text-muted'), [sheet], 4.5, 'text'],
    ['danger text on sheet', T('color-danger'), [sheet], 4.5, 'text'],
    ['icon (inactive) on bar', T('color-text-muted'), [bar], 3, 'non-text'],
    ['focus ring vs bar', T('color-focus'), [bar], 3, 'non-text'],
    ['focus halo vs focus ring', T('color-focus-halo'), [[T('color-focus'), 1]], 3, 'non-text'],
  ];
};

function evaluate(label, t) {
  const rows = [];
  for (const [name, fg, layers, min, rule] of pairs(t)) {
    let worst = Infinity, at = null;
    for (const bd of corners) {
      let bg = bd;
      for (const [rgb, a] of layers) bg = over(rgb, a, bg);
      const r = ratio(fg, bg);
      if (r < worst) { worst = r; at = bd; }
    }
    rows.push({ mode: label, name, rule, min, worst: +worst.toFixed(2), backdrop: `rgb(${at})`, pass: worst >= min });
  }
  // Solid fallback surfaces (reduced transparency / increased contrast / no backdrop-filter).
  for (const [name, fgk, bgk, min] of [
    ['fallback: text on solid surface', 'color-text', 'color-surface', 4.5],
    ['fallback: muted on solid surface', 'color-text-muted', 'color-surface', 4.5],
    ['fallback: primary on solid surface', 'color-primary', 'color-surface-raised', 4.5],
    ['fallback: on-primary on primary', 'color-on-primary', 'color-primary', 4.5],
    ['fallback: success on surface', 'color-success', 'color-surface', 4.5],
    ['fallback: warning on surface', 'color-warning', 'color-surface', 4.5],
    ['fallback: danger on surface', 'color-danger', 'color-surface', 4.5],
  ]) {
    const r = ratio(hex(t[fgk]), hex(t[bgk]));
    rows.push({ mode: label, name, rule: 'text', min, worst: +r.toFixed(2), backdrop: 'n/a (solid)', pass: r >= min });
  }
  return rows;
}

const all = [...evaluate('light', light), ...evaluate('dark', dark)];
if (process.argv.includes('--json')) console.log(JSON.stringify(all, null, 1));
else {
  for (const r of all) console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.mode.padEnd(5)} ${r.name.padEnd(52)} ${String(r.worst).padStart(6)} >= ${r.min}  (worst backdrop ${r.backdrop})`);
}
const fails = all.filter((r) => !r.pass);
console.log(`\n${all.length - fails.length}/${all.length} pairs pass`);
process.exit(fails.length ? 1 : 0);
