// R5 F3 / SEC-AUTH-11: the `next` allow-list. Pure module, no DOM.
import { describe, expect, test } from 'vitest';
import { safeNext } from '../../src/pages/auth/next.js';

describe('safeNext', () => {
  test.each(['/', '/agents/', '/how-it-works/', '/resources/', '/guide/', '/agents/?agent=regulatory-affairs-specialist', '/agents/?agent=a1'])('accepts %s', (v) => {
    expect(safeNext(v)).toBe(v);
  });
  test.each([
    '//evil.example', '/\\evil.example', '/%2F%2Fevil.example', '/\tx', '/\nx', 'javascript:alert(1)', 'https://evil.example/',
    '/auth/?mode=signin', '/auth/?mode=x', '/agents', '/agents/?agent=', '/agents/?agent=Bad', '/agents/?agent=a--b', '/agents/?agent=-a',
    '/agents/?agent=a&x=1', '/agents/?agent=a#h', '/agents/?agent=a\n', '/agents/?agent=a%2e', '/agents/x', '/guide/#x', '/?x=1', '',
    `/agents/?agent=${'a'.repeat(65)}`, null, undefined, 42, {},
  ])('rejects %j', (v) => {
    expect(safeNext(v)).toBeNull();
    expect(safeNext(v, '/')).toBe('/');
  });
  test('accepts a 64-character agent name', () => {
    const v = `/agents/?agent=${'a'.repeat(64)}`;
    expect(safeNext(v)).toBe(v);
  });
});
