// Local mock: serves the page and a slow text stream at /api/chat. No network beyond localhost.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const dir = path.dirname(fileURLToPath(import.meta.url));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css' };
const CHUNKS = ['Gelatin source must be', ' declared. Halal certif', 'icate is on file. ', 'Review the 日本語 label', ' next. ', 'Done.'];

export function createServer({ chunkDelay = 40 } = {}) {
  return http.createServer(async (req, res) => {
    if (req.url === '/api/chat') {
      res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' });
      for (const c of CHUNKS) {
        if (res.destroyed) return;
        res.write(c);
        await new Promise(r => setTimeout(r, chunkDelay));
      }
      return res.end();
    }
    const f = req.url === '/' ? '/index.html' : req.url;
    try {
      const body = await readFile(path.join(dir, path.normalize(f).replace(/^(\.\.[/\\])+/, '')));
      res.writeHead(200, { 'content-type': (types[path.extname(f)] ?? 'text/plain') + '; charset=utf-8' });
      res.end(body);
    } catch { res.writeHead(404).end('not found'); }
  });
}
if (process.argv[1] === fileURLToPath(import.meta.url)) createServer().listen(8080, () => console.log('http://localhost:8080'));
