// In-memory stand-in for a Netlify Blobs store, limited to the calls the step
// handler uses. Mirrors the @netlify/blobs 11.x types: getWithMetadata() returns
// {data, etag, metadata} or null; setJSON() takes {onlyIfNew} or {onlyIfMatch}
// and returns {modified, etag?}.
import { randomUUID } from "node:crypto";

export function memoryStore() {
  const m = new Map();
  return {
    async getWithMetadata(key, { type } = {}) {
      const e = m.get(key);
      if (!e) return null;
      return { data: type === "json" ? JSON.parse(e.body) : e.body, etag: e.etag, metadata: {} };
    },
    async setJSON(key, value, { onlyIfNew, onlyIfMatch } = {}) {
      const cur = m.get(key);
      if (onlyIfNew && cur) return { modified: false };
      if (onlyIfMatch !== undefined && (!cur || cur.etag !== onlyIfMatch)) return { modified: false };
      const etag = `"${randomUUID()}"`;
      m.set(key, { body: JSON.stringify(value), etag });
      return { modified: true, etag };
    },
    async delete(key) { m.delete(key); },
  };
}
