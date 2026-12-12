// Local mock: static files + fake /api routes (no real upstreams). sw.js gets its VERSION stamped per request.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript' };
export function start(root, port = 0) {
  const state = { version: 'v1', hits: {} };
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    state.hits[url.pathname] = (state.hits[url.pathname] ?? 0) + 1;
    if (url.pathname.startsWith('/api/')) {
      const h = { 'content-type': 'application/json' };
      if (url.pathname.startsWith('/api/ecfr/nostore')) h['cache-control'] = 'no-store';
      res.writeHead(200, h).end(JSON.stringify({ path: url.pathname, n: state.hits[url.pathname], secret: url.pathname.includes('/auth') ? 'session-info' : null }));
      return;
    }
    const rel = normalize(url.pathname === '/' ? '/index.html' : url.pathname);
    try {
      let body = await readFile(join(root, rel));
      const headers = { 'content-type': types[extname(rel)] ?? 'text/plain' };
      if (rel === '/sw.js') { body = body.toString().replace('__VERSION__', state.version); headers['cache-control'] = 'no-cache'; }
      res.writeHead(200, headers).end(body);
    } catch { res.writeHead(404).end('nf'); }
  });
  return new Promise((r) => server.listen(port, '127.0.0.1', () => r({ server, state })));
}
