// One command for local test mode: forces the dummy test environment (tests/setup/env.test.mjs: loopback
// mock URLs, fake keys, CONTEXT=dev), builds against it, then starts the local runner on 8888.
// Start the mocks first (`npm run mocks`). Local only; no real key is read or needed.
import { spawnSync } from 'node:child_process';
import { applyTestEnv } from '../tests/setup/env.test.mjs';

applyTestEnv(process.env);
const r = spawnSync('npm', ['run', 'build'], { stdio: 'inherit', env: process.env, cwd: new URL('..', import.meta.url).pathname });
if (r.status !== 0) process.exit(r.status ?? 1);
await import('./dev-local.mjs');
