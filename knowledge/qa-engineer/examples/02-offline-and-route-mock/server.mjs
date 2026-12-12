// Serves the page. /api/limits is deliberately NOT implemented: tests must mock it.
import http from 'node:http';
const page = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Limits</title></head>
<body><main><h1>Additive limits</h1>
<div id="banner" role="status"></div><ul id="rows"></ul>
<button id="reload">Refresh</button></main>
<script>
const banner = document.getElementById('banner'), rows = document.getElementById('rows');
const render = (items, note) => { rows.innerHTML = items.map(i => '<li>' + i.name + ': ' + i.status + '</li>').join(''); banner.textContent = note || ''; };
async function load() {
  try {
    const r = await fetch('/api/limits');
    if (r.status === 503) { banner.textContent = 'Data source token expired. Contact QA lead.'; return; }
    const items = await r.json();
    localStorage.setItem('limits', JSON.stringify(items));
    render(items, '');
  } catch {
    const cached = JSON.parse(localStorage.getItem('limits') || '[]');
    render(cached, 'You are offline. Showing saved data.');
  }
}
document.getElementById('reload').onclick = load; load();
</script></body></html>`;
export const hits = { api: 0 };
http.createServer((req, res) => {
  if (req.url.startsWith('/api/')) { hits.api++; res.statusCode = 500; return res.end('real API must not be called'); }
  res.setHeader('content-type', 'text/html; charset=utf-8'); res.end(page);
}).listen(4174, '127.0.0.1');
