// Streaming chat reader: bytes -> text -> sentences. DOM-free core, so it runs in Node and browsers.

/** Accumulates text; returns only sentences whose terminator AND following whitespace have arrived. */
export class SentenceBuffer {
  #buf = '';
  push(text) {
    this.#buf += text;
    const out = [];
    // Boundary = . ! ? (optionally followed by a closing quote/bracket) then whitespace.
    const re = /[.!?]["')\]]?\s+/g;
    let last = 0, m;
    while ((m = re.exec(this.#buf))) {
      out.push(this.#buf.slice(last, m.index + m[0].length).trim());
      last = m.index + m[0].length;
    }
    this.#buf = this.#buf.slice(last);
    return out;
  }
  /** Text not yet at a sentence boundary (shown visually, not yet announced). */
  get pending() { return this.#buf; }
  /** Call once at end of stream. */
  flush() { const r = this.#buf.trim(); this.#buf = ''; return r ? [r] : []; }
}

/**
 * Read a fetch Response body (or any ReadableStream<Uint8Array>) and report progress.
 * onPending(text): partial text, call it cheaply (the UI throttles to rAF).
 * onSentence(text): a complete sentence, safe to announce.
 */
export async function readChatStream(body, { onPending = () => {}, onSentence = () => {}, signal } = {}) {
  const reader = body.pipeThrough(new TextDecoderStream()).getReader();
  const sb = new SentenceBuffer();
  const onAbort = () => reader.cancel(signal.reason).catch(() => {});
  signal?.addEventListener('abort', onAbort, { once: true });
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      for (const s of sb.push(value)) onSentence(s);
      onPending(sb.pending);
    }
    // cancel() makes read() resolve done:true, so check the signal, not just `done`.
    if (signal?.aborted) return { aborted: true };
    for (const s of sb.flush()) onSentence(s);
    onPending('');
    return { aborted: false };
  } catch (err) {
    if (signal?.aborted) return { aborted: true };
    throw err;
  } finally {
    signal?.removeEventListener('abort', onAbort);
    reader.releaseLock?.();
  }
}
