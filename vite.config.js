// Vite 8 multi-page app (L-1). Output: dist/. Only VITE_* variables reach the browser bundle.
// Never name a secret with a VITE_ prefix.
import { defineConfig } from 'vite';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const root = import.meta.dirname;

// One entry per page. A page that does not exist yet is skipped with a warning,
// so the build keeps working while the pages are written in parallel.
const PAGES = {
  home: 'index.html',
  auth: 'auth/index.html',
  agents: 'agents/index.html',
  'how-it-works': 'how-it-works/index.html',
  resources: 'resources/index.html',
  guide: 'guide/index.html',
};

const input = {};
for (const [name, file] of Object.entries(PAGES)) {
  if (existsSync(resolve(root, file))) input[name] = resolve(root, file);
  else console.warn(`[vite.config] page not found, skipped: ${file}`);
}

export default defineConfig({
  envPrefix: 'VITE_',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: { input },
  },
  server: {
    port: 5173,
    strictPort: true,
    // `npm run dev` + `npm start` (port 8888) in a second terminal: /api/* goes to the local runner.
    proxy: { '/api': 'http://localhost:8888' },
  },
  preview: { port: 5173, strictPort: true },
});
