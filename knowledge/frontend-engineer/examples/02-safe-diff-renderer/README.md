# Example 2: safe unified-diff renderer

**Goal.** Render a server-supplied unified diff for the Approve flow without ever interpreting it as HTML, with +/− markers and visually hidden "Added:" / "Removed:" labels so meaning does not depend on colour.

**Files**
- `diff-render.mjs`: `parseUnifiedDiff(text)` (pure) and `renderDiff(container, text)`. Uses `createElement` + `textContent` only.
- `diff.css`: `.sr-only` pattern, add/remove tints (a second signal only), forced-colors rule.
- `index.html`: host page. `test.mjs`: tests.

**Why it is good**
- `textContent` sets a text node, so markup is shown literally (docs/03).
- A static test fails the build if the renderer source mentions `innerHTML`, `insertAdjacentHTML`, `DOMParser` or `outerHTML`.
- Header lines (`---`/`+++`) are only treated as headers before the first hunk; inside a hunk a deleted line that begins `--` is still a deletion.
- Marker is `aria-hidden` (screen readers would say "plus"/"hyphen"); the hidden label says "Added:"/"Removed:" instead (docs/04, docs/05).

**Limit.** The hidden labels use a clipped absolutely positioned span, which is read by screen readers and also appears in `innerText`/copied text.

Verified: `cd knowledge/frontend-engineer/examples/02-safe-diff-renderer && node --test test.mjs` gave `# pass 3 # fail 0`. The browser test injects `<img src=x onerror=...>` and `<script>` in a header line and a changed line, then asserts: zero `img`/`script` elements in the output, `window.__pwned` undefined after 300 ms, no dialogs, and the payload visible as literal text. Negative check (not kept): swapping `textContent` for `innerHTML` in a copy made the suite fail (`no HTML sinks in renderer`).
