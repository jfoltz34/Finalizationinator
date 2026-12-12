// WCAG 2.x contrast check of M3 on-color pairs from ../01-color-scheme-from-seed/scheme.json.
// Text pairs need >= 4.5:1; UI-part pairs (outline on surface) need >= 3:1.
import { readFileSync } from 'node:fs';

const scheme = JSON.parse(readFileSync(new URL('../01-color-scheme-from-seed/scheme.json', import.meta.url)));
const lin = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const lum = (hex) => { const n = parseInt(hex.slice(1), 16); return 0.2126 * lin(n >> 16 & 255) + 0.7152 * lin(n >> 8 & 255) + 0.0722 * lin(n & 255); };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

// [foreground, background, minimum]
const PAIRS = [
  ['on-primary', 'primary', 4.5], ['on-primary-container', 'primary-container', 4.5],
  ['on-secondary', 'secondary', 4.5], ['on-secondary-container', 'secondary-container', 4.5],
  ['on-tertiary', 'tertiary', 4.5], ['on-tertiary-container', 'tertiary-container', 4.5],
  ['on-error', 'error', 4.5], ['on-error-container', 'error-container', 4.5],
  ['on-background', 'background', 4.5],
  ['on-surface', 'surface', 4.5], ['on-surface-variant', 'surface', 4.5],
  ['on-surface', 'surface-container-lowest', 4.5], ['on-surface', 'surface-container-low', 4.5],
  ['on-surface', 'surface-container', 4.5], ['on-surface', 'surface-container-high', 4.5],
  ['on-surface', 'surface-container-highest', 4.5], ['on-surface-variant', 'surface-container-highest', 4.5],
  ['on-surface', 'surface-dim', 4.5], ['on-surface', 'surface-bright', 4.5],
  ['inverse-on-surface', 'inverse-surface', 4.5], ['inverse-primary', 'inverse-surface', 3],
  // Non-text UI parts (WCAG 1.4.11): outline must reach 3:1 on the surface it borders.
  ['outline', 'surface', 3], ['primary', 'surface', 3],
  // Text links / selected labels drawn in primary on surface.
  ['primary', 'surface', 4.5],
];

let fail = 0;
for (const mode of ['light', 'dark']) {
  for (const [fg, bg, min] of PAIRS) {
    const r = ratio(scheme[mode][fg], scheme[mode][bg]);
    const ok = r >= min;
    if (!ok) fail++;
    console.log(`${ok ? 'PASS' : 'FAIL'} ${mode.padEnd(5)} ${fg} on ${bg}: ${r.toFixed(2)}:1 (min ${min})`);
  }
}
console.log(fail ? `\n${fail} failing pair(s)` : '\nall pairs pass');
process.exit(fail ? 1 : 0);
