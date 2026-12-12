# Example 1: streaming chat reader with per-sentence live-region updates

**Goal.** Show the shape of the Agent Console chat reader: read a streamed `fetch` body, show partial text smoothly (rAF), and announce only finished sentences to a screen reader. Stop button aborts.

**Files**
- `sentence-stream.mjs`: `SentenceBuffer` + `readChatStream(body, {onPending, onSentence, signal})`. DOM-free, so it runs in Node and the browser.
- `index.html`, `chat.js`, `chat.css`: the page. `#log` is `role="log"` (initial markup, plus redundant `aria-live="polite"`); each finished sentence is appended as a `<p>` via `textContent`. The partial sentence goes in `#pending` (`aria-hidden`, rAF-throttled) so it is visible but not announced per token. `#state` is `role="status"`.
- `server.mjs`: local `node:http` mock that streams a reply in awkward chunks (splits mid-word, includes CJK). No outside network.
- `test-node.mjs`, `test-browser.mjs`: tests.

**Why it is good**
- Reads the body as a stream (docs/01) and decodes with `TextDecoderStream` so a multi-byte character split across chunks is not corrupted.
- Cancels through one `AbortController` shared by `fetch` and the reader (docs/01).
- `role="log"`, present in initial markup, appended in order, per sentence (docs/04).
- Model text only ever reaches the DOM through `textContent` (docs/03).
- Focus returns to the Ask button when the stream ends or is stopped (a disabled button would otherwise drop focus to `body`).

**Known limits (not hidden).** The boundary rule is `. ! ?` + whitespace, so "e.g. " and "No. 5" split early, and `。` (CJK full stop) is not a boundary. Fine for English agent replies; revisit with `Intl.Segmenter` for CJK **[verify: not read in docs]**.

Verified: `cd knowledge/frontend-engineer/examples/01-streaming-chat-reader && node --test test-node.mjs` gave `# pass 4 # fail 0` (Node v22.23.5; constructed ReadableStream, chunk-boundary buffering, split UTF-8, abort). `node test-browser.mjs` (Playwright, Chromium, local node:http server) printed `announced: ["Gelatin source must be declared.","Halal certificate is on file.","Review the 日本語 label next.","Done."]` and `browser checks passed` (live-region mutations are whole sentences only, partial text is not announced, Stop aborts mid-stream with fewer than 4 sentences, focus back on Ask).
