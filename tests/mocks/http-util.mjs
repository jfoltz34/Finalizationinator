// Tiny helpers shared by the mock servers. Mocks bind to 127.0.0.1 only.
import http from "node:http";

export async function readBody(req) {
  let raw = ""; for await (const c of req) raw += c;
  if (!raw) return { raw, json: undefined };
  const ct = String(req.headers["content-type"] ?? "");
  if (ct.includes("application/x-www-form-urlencoded")) return { raw, json: Object.fromEntries(new URLSearchParams(raw)) };
  try { return { raw, json: JSON.parse(raw) }; } catch { return { raw, json: undefined, invalid: true }; }
}

export function sendJson(res, status, body, headers = {}) {
  res.writeHead(status, { "content-type": "application/json", ...headers });
  res.end(body === undefined ? "" : JSON.stringify(body));
}

/** Start `handler` on 127.0.0.1:port (0 = random). Resolves with { server, port, url, close }. */
export async function listen(handler, port = 0) {
  const server = http.createServer((req, res) => {
    Promise.resolve(handler(req, res)).catch((err) => {
      if (!res.headersSent) sendJson(res, 500, { message: "mock internal error", detail: String(err?.message ?? err) });
      else res.end();
    });
  });
  await new Promise((resolve, reject) => { server.once("error", reject); server.listen(port, "127.0.0.1", resolve); });
  const actual = server.address().port;
  return { server, port: actual, url: `http://127.0.0.1:${actual}`, close: () => new Promise((r) => { server.closeAllConnections?.(); server.close(r); }) };
}

/** Run a mock file directly: `node tests/mocks/x-mock.mjs`. */
export const isMain = (metaUrl) => process.argv[1] && new URL(metaUrl).pathname === new URL(`file://${process.argv[1]}`).pathname;
