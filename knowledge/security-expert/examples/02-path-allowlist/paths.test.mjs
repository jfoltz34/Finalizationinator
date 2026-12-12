import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkPath, checkProposal, contentHash, redFlags, LIMITS } from './paths.mjs';

const EVIL = [
  ['../x', 'dot-segment'],
  ['docs/../netlify.toml', 'dot-segment'],
  ['./docs/a.md', 'dot-segment'],
  ['%2e%2e/x', 'charset'],
  ['docs/%2e%2e/netlify.toml', 'charset'],
  ['docs%2f..%2fnetlify.toml', 'charset'],
  ['src/a\\..\\b', 'charset'],
  ['src\\..\\netlify.toml', 'charset'],
  ['/etc/passwd', 'absolute'],
  ['//docs/a.md', 'absolute'],
  ['docs//a.md', 'empty-segment'],
  ['docs/', 'empty-segment'],
  ['docs/a.md\u0000.json', 'charset'],
  ['docs/a.md\r\nX: y', 'charset'],
  ['C:/x', 'charset'],
  ['docs/file.txt::$DATA', 'charset'],
  ['docs/ａ.md', 'charset'],              // fullwidth letter
  ['docs/a.', 'trailing-dot'],
  ['-rf', 'leading-dash'],
  ['docs/-n.md', 'leading-dash'],
  ['.github/workflows/a.yml', 'denied'],
  ['.GitHub/workflows/a.yml', 'denied'],  // case variant
  ['.claude/agents/orchestrator.md', 'denied'],
  ['netlify.toml', 'denied'],
  ['NETLIFY.TOML', 'denied'],
  ['netlify/functions/approve.mts', 'denied'],
  ['scripts/build.sh', 'denied'],
  ['package.json', 'denied'],
  ['src/package.json', 'denied'],
  ['public/sw.js', 'denied'],
  ['public/SW.js', 'denied'],
  ['public/_headers', 'denied'],
  ['public/_redirects', 'denied'],
  ['src/.env', 'denied'],
  ['docs/.env.production', 'denied'],
  ['public/certs/server.pem', 'denied'],
  ['src/keys/id.key', 'denied'],
  ['src/.git/config', 'denied'],
  ['README.md', 'not-allowed'],
  ['index.html', 'not-allowed'],
  ['data/other.json', 'not-allowed'],
  ['', 'length'],
  ['a/'.repeat(120) + 'b', 'length'],
];

for (const [p, reason] of EVIL) {
  test(`rejects ${JSON.stringify(p).slice(0, 50)} (${reason})`, () => {
    const r = checkPath(p);
    assert.equal(r.ok, false);
    assert.equal(r.reason, reason);
  });
}

test('accepts ordinary allowed paths', () => {
  for (const p of ['data/rules/eu/de.json', 'src/ui/console.js', 'public/icons/icon-192.png.txt',
    'docs/02-data-apis.md', 'tests/paths.test.mjs', 'public/manifest.webmanifest', 'src/a/b/c/d.css']) {
    assert.deepEqual(checkPath(p), { ok: true, path: p }, p);
  }
});

test('non-string input is rejected', () => {
  for (const v of [undefined, null, 42, ['docs/a.md'], { toString: () => 'docs/a.md' }]) {
    assert.equal(checkPath(v).ok, false);
  }
});

test('proposal: symlink, submodule and executable modes are rejected', () => {
  for (const mode of ['120000', '160000', '100755', '040000']) {
    const r = checkProposal([{ path: 'docs/a.md', mode, content: 'x' }]);
    assert.equal(r.ok, false, mode);
    assert.match(r.errors[0], /mode/);
  }
});

test('proposal: limits on file count, file size, total size', () => {
  const many = Array.from({ length: LIMITS.maxFiles + 1 }, (_, i) => ({ path: `docs/${i}.md`, content: 'x' }));
  assert.deepEqual(checkProposal(many), { ok: false, errors: ['too-many-files'] });
  const big = 'a'.repeat(LIMITS.maxFileBytes + 1);
  assert.match(checkProposal([{ path: 'docs/a.md', content: big }]).errors[0], /file-too-large/);
  const chunk = 'a'.repeat(190 * 1024);
  const total = [0, 1, 2].map((i) => ({ path: `docs/${i}.md`, content: chunk }));
  assert.deepEqual(checkProposal(total).errors, ['total-too-large']);
});

test('proposal: invalid JSON, binary content, case-only duplicates rejected', () => {
  assert.match(checkProposal([{ path: 'data/rules/x.json', content: '{bad' }]).errors[0], /invalid-json/);
  assert.match(checkProposal([{ path: 'docs/a.md', content: 'a\u0000b' }]).errors[0], /binary/);
  const dup = checkProposal([{ path: 'docs/A.md', content: '1' }, { path: 'docs/a.md', content: '2' }]);
  assert.match(dup.errors[0], /duplicate/);
});

test('proposal: deleting a denied path is rejected too', () => {
  assert.equal(checkProposal([{ path: 'netlify.toml', content: null }]).ok, false);
  assert.equal(checkProposal([{ path: 'docs/old.md', content: null }]).ok, true);
});

test('proposal: one bad file fails the whole proposal', () => {
  const r = checkProposal([{ path: 'docs/a.md', content: 'ok' }, { path: '.github/workflows/x.yml', content: 'on: push' }]);
  assert.equal(r.ok, false);
});

test('contentHash is order-independent and changes with any byte', () => {
  const a = [{ path: 'docs/a.md', content: 'A' }, { path: 'docs/b.md', content: 'B' }];
  assert.equal(contentHash(a), contentHash([...a].reverse()));
  assert.notEqual(contentHash(a), contentHash([{ path: 'docs/a.md', content: 'A ' }, a[1]]));
  assert.notEqual(contentHash(a), contentHash([{ path: 'docs/c.md', content: 'A' }, a[1]]));
});

test('red flags catch SW registration (sw.js deny bypass), external script, secrets', () => {
  const flags = redFlags([
    { path: 'src/main.js', content: "navigator.serviceWorker.register('/sw2.js')" },
    { path: 'public/index.html', content: '<script src="https://cdn.evil.test/x.js"></script>' },
    { path: 'docs/a.md', content: 'token github_pat_' + 'A'.repeat(30) },
    { path: 'docs/b.md', content: 'plain text' },
  ]);
  assert.deepEqual(flags, ['src/main.js: service-worker', 'public/index.html: external-script', 'docs/a.md: secret-pattern']);
});
