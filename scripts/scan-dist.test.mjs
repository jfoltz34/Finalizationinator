// Run: npm run test:scripts. Dummies are built at runtime and are obviously fake.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validatePublicValues, scan, MOCK_IMPORT } from './scan-dist.mjs';
import { supabaseOrigin, buildHeadersFile, buildCsp, forbiddenEnvNames } from './write-headers.mjs';

const fakeSecretKey = ['sb', 'secret', 'DUMMYDUMMYDUMMY'].join('_');
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const fakeJwt = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ role: 'dummy', note: 'fake' })}.${'x'.repeat(20)}`;
const goodKey = 'sb_publishable_' + 'DUMMY'.repeat(4);

test('publishable key must be sb_publishable_', () => {
  assert.deepEqual(validatePublicValues({ VITE_SUPABASE_PUBLISHABLE_KEY: goodKey }), []);
  assert.equal(validatePublicValues({ VITE_SUPABASE_PUBLISHABLE_KEY: fakeSecretKey }).length, 1);
  assert.equal(validatePublicValues({ VITE_SUPABASE_PUBLISHABLE_KEY: fakeJwt }).length, 1);
  assert.equal(validatePublicValues({ SUPABASE_PUBLISHABLE_KEY: fakeSecretKey }).length, 1);
});

test('a secret in the publishable variable is not whitelisted by the scan', () => {
  const env = { VITE_SUPABASE_PUBLISHABLE_KEY: fakeSecretKey };
  assert.ok(validatePublicValues(env).length > 0); // the CLI exits 1 here, before any value is allowed
});

test('URL rules: https origin; loopback http only outside production; pinned in production', () => {
  assert.deepEqual(validatePublicValues({ VITE_SUPABASE_URL: 'http://127.0.0.1:54321' }, 'dev'), []);
  assert.equal(validatePublicValues({ VITE_SUPABASE_URL: 'http://127.0.0.1:54321' }, 'production').length, 1);
  assert.equal(validatePublicValues({ VITE_SUPABASE_URL: 'http://example.com' }, 'dev').length, 1);
  assert.equal(validatePublicValues({ VITE_SUPABASE_URL: 'https://evil.example.com' }, 'production').length, 1);
  assert.equal(validatePublicValues({ VITE_SUPABASE_URL: 'https://hifazyjrnbhkchlrzyqq.supabase.co/x' }, 'production').length, 1);
  assert.deepEqual(validatePublicValues({ VITE_SUPABASE_URL: 'https://hifazyjrnbhkchlrzyqq.supabase.co' }, 'production'), []);
});

test('scan finds planted secrets and JWT shapes', () => {
  assert.ok(scan([['a.js', `x="${fakeSecretKey}"`]], {}).length > 0);
  assert.ok(scan([['a.js', `x="${fakeJwt}"`]], {}).length > 0);
  assert.ok(scan([['a.js', 'x="sk-ant-TEST"']], {}).length > 0);
  assert.deepEqual(scan([['a.js', 'if(e.startsWith(`sb_secret_`))return']], {}), []);
});

test('headers and forbidden env', () => {
  assert.throws(() => supabaseOrigin('http://localhost:54321', 'production'));
  const f = buildHeadersFile(buildCsp('https://x.supabase.co'));
  assert.match(f, /Permissions-Policy: camera=\(\), /);
  assert.match(f, /require-trusted-types-for 'script'/);
  assert.ok(!/preload/.test(f));
  assert.deepEqual(forbiddenEnvNames({ SESSION_SECRET: 'x', OK: 'y' }), ['SESSION_SECRET']);
});

test('mock import rule: imports fail, path strings do not', () => {
  assert.ok(MOCK_IMPORT.test("import { x } from '../../tests/mocks/tokens.mjs'"));
  assert.ok(MOCK_IMPORT.test('const m = await import("../tests/mocks/a.mjs")'));
  assert.ok(!MOCK_IMPORT.test('"tests/auth/**", "tests/mocks/**",'));
});
