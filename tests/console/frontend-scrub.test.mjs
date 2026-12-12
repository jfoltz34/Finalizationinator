// R3 K03: auth params are removed from the address bar on every page except /auth/.
import { describe, expect, test } from 'vitest';
import { scrubbedUrl } from '../../src/app/scrub.js';

const base = 'http://localhost:8888';
describe('scrubbedUrl', () => {
  test('removes code and error params from the query, keeps others', () => {
    expect(scrubbedUrl(`${base}/resources/?code=abc&x=1&error=a&error_description=b`)).toBe('/resources/?x=1');
  });
  test('removes tokens from the hash', () => {
    expect(scrubbedUrl(`${base}/guide/#access_token=a&refresh_token=b&token_type=bearer&expires_in=3600`)).toBe('/guide/');
  });
  test('keeps unrelated hash parts', () => {
    expect(scrubbedUrl(`${base}/guide/#access_token=a&section=2`)).toBe('/guide/#section=2');
  });
  test('removes token_hash together with its type', () => {
    expect(scrubbedUrl(`${base}/how-it-works/?token_hash=h&type=recovery`)).toBe('/how-it-works/');
  });
  test('nothing to remove -> null (no history write)', () => {
    expect(scrubbedUrl(`${base}/agents/?agent=a-b`)).toBeNull();
  });
  test('/auth/ keeps what it must read, but still drops tokens', () => {
    const keep = ['code', 'token_hash', 'type', 'error', 'error_description', 'error_code'];
    expect(scrubbedUrl(`${base}/auth/?mode=callback&code=abc#access_token=a&refresh_token=b`, keep)).toBe('/auth/?mode=callback&code=abc');
    expect(scrubbedUrl(`${base}/auth/?mode=callback&code=abc`, keep)).toBeNull();
  });
});
