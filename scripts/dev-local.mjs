// Local runner: a stand-in for `netlify dev` that works without network access (the Netlify CLI
// downloads a Deno runtime for edge functions, which fails in locked-down sandboxes).
//
//   npm run build && npm start        -> http://localhost:8888
//
// It does three things, and nothing else:
//  1. serves dist/ and applies dist/_headers plus the [[headers]] rules of netlify.toml
//  2. routes /api/* to netlify/functions/*.mts using each function's `config.path` / `config.method`
//     (Web Request -> Response, with a Netlify-like context)
//  3. provides Netlify Blobs through the official local BlobsServer (a temp directory, not production)
//
// LOCAL USE ONLY. It is not part of the deploy (netlify.toml never runs it). It refuses to start
// when CONTEXT=production, and it binds to 127.0.0.1.
//
// Env: PORT (default 8888), ENV_FILE (optional dotenv file to load; already-set variables win),
//      CONTEXT (default "dev"). Values are never printed.
// Function files must use explicit file extensions in relative imports (e.g. "./_lib/auth.mts").
import http from 'node:http';
import { createReadStream, existsSync, readFileSync, readdirSync, statSync, mkdtempSync } from 'node:fs';
import { Readable } from 'node:stream';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { parse as parseToml } from 'smol-toml';
import { BlobsServer } from '@netlify/blobs/server';

const root = resolve(import.meta.dirname, '..');
const dist = join(root, 'dist');
const functionsDir = join(root, 'netlify', 'functions');
const PORT = Number(process.env.PORT || 8888);

if (process.env.CONTEXT === 'production') {
  console.error('[dev-local] refusing to run with CONTEXT=production');
  process.exit(1);
}
if (process.env.ENV_FILE) process.loadEnvFile(resolve(process.env.ENV_FILE)); // does not override set vars
if (process.env.CONTEXT === 'production') { // checked again: ENV_FILE may have set it
  console.error('[dev-local] refusing to run with CONTEXT=production');
  process.exit(1);
}
process.env.CONTEXT ||= 'dev';
if (!existsSync(join(dist, 'index.html'))) {
  console.error('[dev-local] dist/ is empty. Run `npm run build` first.');
  process.exit(1);
}

// ---- Netlify global (Netlify.env) ---------------------------------------------------------
globalThis.Netlify = {
  env: {
    get: (k) => process.env[k],
    set: (k, v) => { process.env[k] = String(v); },
    delete: (k) => { delete process.env[k]; },
    has: (k) => k in process.env,
    toObject: () => ({ ...process.env }),
  },
};

// ---- Blobs: official local server, not production ----------------------------------------
const blobsToken = randomUUID();
const blobsServer = new BlobsServer({ directory: mkdtempSync(join(tmpdir(), 'dev-local-blobs-')), token: blobsToken });
const { port: blobsPort } = await blobsServer.start();
process.env.NETLIFY_BLOBS_CONTEXT = Buffer.from(JSON.stringify({
  edgeURL: `http://127.0.0.1:${blobsPort}`,
  uncachedEdgeURL: `http://127.0.0.1:${blobsPort}`,
  token: blobsToken,
  siteID: 'dev-local-site',
})).toString('base64');

// ---- Functions registry ---------------------------------------------------------------------
function compilePath(p) {
  const names = [];
  const src = p.replace(/[.+?^${}()|[\]\\]/g, '\\$&')
    .replace(/:([A-Za-z_]\w*)/g, (_, n) => { names.push(n); return '([^/]+)'; })
    .replace(/\*/g, '(.*)');
  return { re: new RegExp(`^${src}/?$`), names };
}

const routes = [];
if (existsSync(functionsDir)) {
  for (const f of readdirSync(functionsDir).sort()) {
    if (f.startsWith('_') || !/\.(mts|ts|mjs|js)$/.test(f)) continue;
    const mod = await import(pathToFileURL(join(functionsDir, f)).href);
    if (typeof mod.default !== 'function') continue;
    const name = f.replace(/\.\w+$/, '');
    const cfgPaths = [].concat(mod.config?.path ?? `/.netlify/functions/${name}`);
    const methods = mod.config?.method ? [].concat(mod.config.method).map((m) => m.toUpperCase()) : null;
    for (const p of cfgPaths) routes.push({ name, handler: mod.default, methods, ...compilePath(p), pattern: p });
  }
}
// Static paths before parameterised ones, longer before shorter.
routes.sort((a, b) => (a.names.length - b.names.length) || (b.pattern.length - a.pattern.length));

// ---- Headers (netlify.toml [[headers]] + dist/_headers) --------------------------------------
function globToRe(p) {
  const s = p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/:\w+/g, '[^/]+').replace(/\*/g, '.*');
  return new RegExp(`^${s}/?$`, 'i');
}
const headerRules = [];
const tomlPath = join(root, 'netlify.toml');
if (existsSync(tomlPath)) {
  for (const r of parseToml(readFileSync(tomlPath, 'utf8')).headers ?? []) {
    headerRules.push({ re: globToRe(r.for), values: r.values ?? {} });
  }
}
const headersFile = join(dist, '_headers');
if (existsSync(headersFile)) {
  let cur = null;
  for (const line of readFileSync(headersFile, 'utf8').split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    if (!/^\s/.test(line)) { cur = { re: globToRe(line.trim()), values: {} }; headerRules.push(cur); continue; }
    const i = line.indexOf(':');
    if (cur && i > 0) cur.values[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
}
const headersFor = (pathname) => {
  const out = {};
  for (const r of headerRules) {
    if (!r.re.test(pathname)) continue;
    for (const [k, v] of Object.entries(r.values)) out[k.toLowerCase()] = v; // one key per header name
  }
  return out;
};

// ---- Static files -----------------------------------------------------------------------------
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.map': 'application/json',
};
function resolveStatic(pathname) {
  let rel;
  try { rel = normalize(decodeURIComponent(pathname)); } catch { return null; }
  const abs = join(dist, rel);
  if (abs !== dist && !abs.startsWith(dist + sep)) return null; // no traversal out of dist/
  if (existsSync(abs) && statSync(abs).isFile()) return abs;
  const idx = join(abs, 'index.html');
  if (existsSync(idx) && statSync(idx).isFile()) return idx;
  return null;
}

// ---- Server ------------------------------------------------------------------------------------
function toRequest(req, url) {
  const init = { method: req.method, headers: req.headers };
  if (!['GET', 'HEAD'].includes(req.method)) { init.body = Readable.toWeb(req); init.duplex = 'half'; }
  return new Request(url, init);
}
async function sendWeb(res, response, extra = {}) {
  const headers = {};
  response.headers.forEach((v, k) => { headers[k] = v; });
  const cookies = response.headers.getSetCookie?.() ?? [];
  if (cookies.length) headers['set-cookie'] = cookies;
  res.writeHead(response.status, { ...headers, ...extra });
  if (!response.body) return res.end();
  Readable.fromWeb(response.body).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  try {
    if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/.netlify/functions/')) {
      const route = routes.find((r) => r.re.test(url.pathname));
      if (!route) return sendWeb(res, Response.json({ error: 'not found' }, { status: 404 }));
      if (route.methods && !route.methods.includes(req.method)) {
        return sendWeb(res, Response.json({ error: 'method not allowed' }, { status: 405 }));
      }
      const m = route.re.exec(url.pathname);
      const params = Object.fromEntries(route.names.map((n, i) => [n, decodeURIComponent(m[i + 1])]));
      const context = {
        requestId: randomUUID(), params, ip: req.socket.remoteAddress, geo: {}, cookies: {},
        site: { id: 'dev-local-site', name: 'dev-local', url: `http://localhost:${PORT}` },
        deploy: { id: 'dev-local', context: process.env.CONTEXT, published: false },
        account: { id: 'dev-local' }, server: { region: 'local' },
        waitUntil: (p) => { Promise.resolve(p).catch(() => {}); },
        next: () => Promise.resolve(new Response('not found', { status: 404 })),
        json: (b, i) => Response.json(b, i),
        log: console.log,
      };
      const out = await route.handler(toRequest(req, url), context);
      return sendWeb(res, out ?? new Response(null, { status: 204 }));
    }
    if (!['GET', 'HEAD'].includes(req.method)) { res.writeHead(405).end(); return; }
    const file = resolveStatic(url.pathname);
    if (!file) {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8', ...headersFor(url.pathname) });
      return res.end('Not found');
    }
    res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream', ...headersFor(url.pathname) });
    if (req.method === 'HEAD') return res.end();
    createReadStream(file).pipe(res);
  } catch (err) {
    console.error(`[dev-local] ${req.method} ${url.pathname} failed: ${err?.message ?? 'error'}`); // no bodies, no env values
    if (!res.headersSent) res.writeHead(500, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: 'internal error' }));
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[dev-local] http://localhost:${PORT}  (CONTEXT=${process.env.CONTEXT})`);
  console.log(`[dev-local] ${routes.length} function route(s):`);
  for (const r of routes) console.log(`  ${r.methods?.join(',') ?? 'ANY'} ${r.pattern} -> ${r.name}`);
});
const stop = async () => { server.close(); await blobsServer.stop(); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
