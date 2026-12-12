// Server-side unified diff (docs/13 §4.8, docs/07 SEC-AI-04). Owner: C1.
// The diff a human approves is computed here from the base file at baseCommit and the stored new content,
// never by the model. Line-based Myers diff (E. Myers, "An O(ND) Difference Algorithm", 1986), 3 lines of
// context, hunks in `git diff` format. Output capped at 200 KB per file (truncated: true beyond that).
// The UI renders the text with textContent only (SEC-WEB-04).

export const DIFF_CAP_BYTES = 200 * 1024;
export const CONTEXT_LINES = 3;
/** Above this many edits the diff falls back to "replace everything" (bounded CPU inside a function). */
const MAX_EDIT_DISTANCE = 2_000; // trace memory ~ 4·D² bytes: ≤ 16 MB

export interface FileDiff { path: string; unified: string; added: number; removed: number; truncated: boolean }

type Op = { t: " " | "-" | "+"; line: string };

/** Splits into lines; a trailing newline does not create an empty last line. */
export function splitLines(s: string): string[] {
  if (s === "") return [];
  const lines = s.split("\n");
  if (lines[lines.length - 1] === "") lines.pop();
  return lines;
}

/** Myers shortest edit script with a trace, then backtracking. Falls back to delete-all/insert-all past MAX_EDIT_DISTANCE. */
export function diffLines(a: string[], b: string[]): Op[] {
  const n = a.length, m = b.length, max = n + m;
  if (max === 0) return [];
  const limit = Math.min(max, MAX_EDIT_DISTANCE);
  const off = limit + 1;
  const v = new Int32Array(2 * limit + 3);
  const trace: Int32Array[] = [];
  let found = -1;
  for (let d = 0; d <= limit; d++) {
    trace.push(v.slice(off - d, off + d + 1)); // state after round d-1, k ∈ [-d, d] at index k + d
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[off + k - 1] < v[off + k + 1]) ? v[off + k + 1] : v[off + k - 1] + 1;
      let y = x - k;
      while (x < n && y < m && a[x] === b[y]) { x++; y++; }
      v[off + k] = x;
      if (x >= n && y >= m) { found = d; break; }
    }
    if (found !== -1) break;
  }
  if (found === -1) return [...a.map((line) => ({ t: "-" as const, line })), ...b.map((line) => ({ t: "+" as const, line }))];

  const ops: Op[] = [];
  let x = n, y = m;
  for (let d = found; d > 0; d--) {
    const vPrev = trace[d];
    const k = x - y;
    const at = (kk: number) => vPrev[kk + d];
    const prevK = k === -d || (k !== d && at(k - 1) < at(k + 1)) ? k + 1 : k - 1;
    const prevX = at(prevK);
    const prevY = prevX - prevK;
    while (x > prevX && y > prevY) { ops.push({ t: " ", line: a[x - 1] }); x--; y--; }
    if (x === prevX) { ops.push({ t: "+", line: b[y - 1] }); y--; }
    else { ops.push({ t: "-", line: a[x - 1] }); x--; }
  }
  while (x > 0 && y > 0) { ops.push({ t: " ", line: a[x - 1] }); x--; y--; }
  return ops.reverse();
}

/** Unified diff for one file. `before` null = a new file (--- /dev/null). */
export function unifiedDiff(path: string, before: string | null, after: string, cap = DIFF_CAP_BYTES): FileDiff {
  const a = splitLines(before ?? "");
  const b = splitLines(after);
  const ops = diffLines(a, b);
  let added = 0, removed = 0;
  for (const o of ops) { if (o.t === "+") added++; else if (o.t === "-") removed++; }

  const header = `--- ${before === null ? "/dev/null" : `a/${path}`}\n+++ b/${path}\n`;
  const out: string[] = [header];
  // Group changes into hunks with CONTEXT_LINES of context.
  const changeIdx: number[] = [];
  ops.forEach((o, i) => { if (o.t !== " ") changeIdx.push(i); });
  let i = 0;
  while (i < changeIdx.length) {
    let start = Math.max(0, changeIdx[i] - CONTEXT_LINES);
    let end = Math.min(ops.length, changeIdx[i] + CONTEXT_LINES + 1);
    let j = i + 1;
    while (j < changeIdx.length && changeIdx[j] - CONTEXT_LINES <= end) { end = Math.min(ops.length, changeIdx[j] + CONTEXT_LINES + 1); j++; }
    // Line numbers at `start`.
    let aLine = 1, bLine = 1;
    for (let k = 0; k < start; k++) { if (ops[k].t !== "+") aLine++; if (ops[k].t !== "-") bLine++; }
    let aCount = 0, bCount = 0;
    const body: string[] = [];
    for (let k = start; k < end; k++) {
      const o = ops[k];
      if (o.t !== "+") aCount++;
      if (o.t !== "-") bCount++;
      body.push(`${o.t}${o.line}\n`);
    }
    const aStart = aCount === 0 ? aLine - 1 : aLine;
    const bStart = bCount === 0 ? bLine - 1 : bLine;
    out.push(`@@ -${aStart},${aCount} +${bStart},${bCount} @@\n`, ...body);
    i = j;
  }
  if (before !== null && before !== "" && !before.endsWith("\n") || after !== "" && !after.endsWith("\n")) {
    out.push("\\ No newline at end of file\n");
  }

  let unified = "";
  let bytes = 0;
  let truncated = false;
  for (const piece of out) {
    const len = Buffer.byteLength(piece, "utf8");
    if (bytes + len > cap) { truncated = true; break; }
    unified += piece;
    bytes += len;
  }
  return { path, unified, added, removed, truncated };
}
