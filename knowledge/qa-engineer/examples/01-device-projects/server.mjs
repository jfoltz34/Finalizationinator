// Tiny static server for the example (node:http only).
import http from 'node:http';
const page = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Export QA</title></head><body><main><h1>Export QA</h1>
<p id="vw"></p></main>
<script>document.getElementById('vw').textContent = innerWidth + 'x' + innerHeight;</script>
</body></html>`;
export function start(port = 4173) {
  return http.createServer((req, res) => {
    res.setHeader('content-type', 'text/html; charset=utf-8');
    res.end(page);
  }).listen(port, '127.0.0.1');
}
if (import.meta.url === `file://${process.argv[1]}`) start(Number(process.env.PORT) || 4173);
