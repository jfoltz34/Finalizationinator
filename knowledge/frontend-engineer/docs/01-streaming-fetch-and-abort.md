Source: https://developer.mozilla.org/en-US/docs/Web/API/Streams_API/Using_readable_streams
Also: https://developer.mozilla.org/en-US/docs/Web/API/TextDecoderStream , https://developer.mozilla.org/en-US/docs/Web/API/AbortController
Read from: https://raw.githubusercontent.com/mdn/content/main/files/en-us/web/api/streams_api/using_readable_streams/index.md ; https://raw.githubusercontent.com/mdn/content/main/files/en-us/web/api/textdecoderstream/index.md ; https://raw.githubusercontent.com/mdn/content/main/files/en-us/web/api/abortcontroller/index.md
Read on: 2026-12-12

# Reading a streamed fetch body, and stopping it

**Use for:** the Agent Console chat (the reply streams from a Netlify Function) and job progress.

## What the docs say
- `response.body` is a `ReadableStream`. `body.getReader()` creates a reader and **locks** the stream; no other reader may read until `releaseLock()`.
- `reader.read()` resolves to `{ value, done }`. A chunk gives `{ value: chunk, done: false }`; a closed stream gives `{ value: undefined, done: true }`. The async/await loop is: `while (true) { const {done, value} = await reader.read(); if (done) return; ... }`.
- Simpler: `for await (const chunk of response.body)`, because `ReadableStream` is async iterable.
- To stop, pass an `AbortSignal` to `fetch(url, { signal })` and call `controller.abort()`. MDN: abort "is able to abort fetch requests, consumption of any response bodies, and streams". The page also notes the loop body only runs when new data arrives, so there can be a delay between `abort()` and the loop noticing; checking `signal.aborted` inside the loop and `break` is shown as a pattern.
- `TextDecoderStream` converts a stream of encoded bytes to a stream of strings. It has the shape of a `TransformStream`, so it works with `ReadableStream.pipeThrough()`. (The page gives only the interface, no usage sample.)

## For this project
- Decode with `response.body.pipeThrough(new TextDecoderStream())` so a multi-byte character split across two network chunks (Japanese, Chinese, Korean label text) is not corrupted. Example 1 tests this.
- One `AbortController` per request; the **Stop** button calls `abort()`. Create a new controller for each request.
- After `abort()` the `read()` may reject (fetch signal) or resolve `done: true` (if you cancelled the reader yourself). Check `signal.aborted` after the loop, not only `done`, so Stop is not reported as "Reply complete". Example 1 does this. Calling `reader.cancel()` from an abort listener is my addition, **[verify]**: not on the pages read; the documented route is the fetch signal.
- Handle non-OK status before reading (401 login, 429 retry-after, 5xx request id; see skill `frontend-engineering`).
- Model output from the stream is plain text: see docs/03.
