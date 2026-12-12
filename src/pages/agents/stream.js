// Chat stream: SSE events (docs/13 §4.4) and sentence buffering. DOM-free, so it unit-tests in Node.
// Events: text{delta} tool_use{name,summary,ok} proposal{proposalId,files,message} then done|error.
// Lines starting with ":" are keep-alive comments and are ignored.

export class SseParser {
  #buf = '';
  /** @param {string} chunk @returns {{event: string, data: any}[]} */
  push(chunk) {
    this.#buf += chunk.replace(/\r\n/g, '\n');
    const out = [];
    let i;
    while ((i = this.#buf.indexOf('\n\n')) !== -1) {
      const block = this.#buf.slice(0, i);
      this.#buf = this.#buf.slice(i + 2);
      let event = 'message';
      const data = [];
      for (const line of block.split('\n')) {
        if (!line || line.startsWith(':')) continue;
        if (line.startsWith('event:')) event = line.slice(6).trim();
        else if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
      }
      if (!data.length) continue;
      try { out.push({ event, data: JSON.parse(data.join('\n')) }); } catch { /* skip a malformed event */ }
    }
    return out;
  }
}

/** Accumulates text; returns only sentences whose terminator and following whitespace have arrived. */
export class SentenceBuffer {
  #buf = '';
  push(text) {
    this.#buf += text;
    const out = [];
    const re = /[.!?]["')\]]?\s+/g;
    let last = 0;
    let m;
    while ((m = re.exec(this.#buf))) {
      out.push(this.#buf.slice(last, m.index + m[0].length));
      last = m.index + m[0].length;
    }
    this.#buf = this.#buf.slice(last);
    return out;
  }
  get pending() { return this.#buf; }
  flush() { const r = this.#buf; this.#buf = ''; return r.trim() ? [r] : []; }
}

export const TIMEOUT_TEXT = 'The agent took too long. Try a shorter question or use Run as task.';

/**
 * Read a streaming Response. Calls on.<event>(data) per SSE event.
 * Resolves { aborted, terminal }: terminal is false when the stream ended without a `done` or `error`
 * event (the platform cut the function off): the caller must treat that as `upstream_timeout`.
 * @param {ReadableStream<Uint8Array>} body
 */
export async function readSse(body, on, signal) {
  const reader = body.pipeThrough(new TextDecoderStream()).getReader();
  const parser = new SseParser();
  let terminal = false;
  const onAbort = () => reader.cancel(signal.reason).catch(() => {});
  signal?.addEventListener('abort', onAbort, { once: true });
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      for (const ev of parser.push(value)) {
        if (ev.event === 'done' || ev.event === 'error') terminal = true;
        on[ev.event]?.(ev.data);
      }
    }
    return { aborted: Boolean(signal?.aborted), terminal };
  } catch (err) {
    if (signal?.aborted) return { aborted: true, terminal };
    return { aborted: false, terminal, broken: true }; // network cut mid-stream
  } finally {
    signal?.removeEventListener('abort', onAbort);
  }
}
