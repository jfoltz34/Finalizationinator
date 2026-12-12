// R5 F1, F2, F4 (error text), F8, F10 at unit level. supabase-js is replaced by a fake client.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

function store() { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear() }; }

async function load(auth) {
  vi.resetModules();
  vi.doMock('../../src/app/supabase.js', () => ({ supabase: { auth }, supabaseConfigured: true }));
  return import('../../src/pages/auth/flows.js');
}
beforeEach(() => {
  vi.stubGlobal('sessionStorage', store());
  vi.stubGlobal('location', { search: '?mode=callback&code=abc', hash: '', origin: 'http://localhost:8888', pathname: '/auth/' });
  vi.stubGlobal('history', { replaceState: vi.fn() });
});
afterEach(() => { vi.doUnmock('../../src/app/supabase.js'); vi.unstubAllGlobals(); });

describe('F1: a recovery code must not become a plain sign-in', () => {
  test('exchange with redirectType "recovery" reports recovery and marks it pending', async () => {
    const f = await load({ exchangeCodeForSession: async () => ({ data: { redirectType: 'recovery' }, error: null }) });
    const r = await f.consumeLink();
    expect(r).toMatchObject({ ok: true, recovery: true });
    expect(f.recoveryPending()).toBe(true);
  });
  test('a normal sign-in code is not recovery', async () => {
    const f = await load({ exchangeCodeForSession: async () => ({ data: { redirectType: null }, error: null }) });
    expect((await f.consumeLink()).recovery).toBe(false);
    expect(f.recoveryPending()).toBe(false);
  });
  test('verifyOtp type=recovery is recovery', async () => {
    vi.stubGlobal('location', { search: '?mode=reset&token_hash=h&type=recovery', hash: '', origin: 'x', pathname: '/auth/' });
    const f = await load({ verifyOtp: async () => ({ data: {}, error: null }) });
    expect((await f.consumeLink()).recovery).toBe(true);
  });
  test('a code is exchanged only once', async () => {
    const ex = vi.fn(async () => ({ data: {}, error: null }));
    const f = await load({ exchangeCodeForSession: ex });
    await f.consumeLink(); await f.consumeLink();
    expect(ex).toHaveBeenCalledTimes(1);
  });
  test('a missing PKCE verifier is reported (link opened on another device)', async () => {
    const f = await load({ exchangeCodeForSession: async () => ({ data: {}, error: Object.assign(new Error('x'), { name: 'AuthPKCECodeVerifierMissingError' }) }) });
    expect(await f.consumeLink()).toMatchObject({ ok: false, verifierMissing: true });
  });
});

describe('F8 and error kinds', () => {
  test('email send rate limit looks like success', async () => {
    const f = await load({});
    expect(f.errorKind({ status: 429, code: 'over_email_send_rate_limit' })).toBe('neutral');
    expect(f.errorKind({ status: 429, code: 'over_request_rate_limit' })).toBe('retry');
    expect(f.errorKind({ code: 'weak_password', status: 422 })).toBe('weak_password');
    expect(f.MSG.signin).toBe('Email or password is incorrect.');
    expect(f.MIN_PASSWORD).toBe(12);
  });
});

describe('F10: the remembered next is used once', () => {
  test('recallNext removes the key', async () => {
    const f = await load({});
    f.rememberNext('/guide/');
    expect(f.recallNext()).toBe('/guide/');
    expect(f.recallNext()).toBeNull();
  });
});

describe('F2: sign-out falls back to local scope when the global call fails', () => {
  async function loadSupabaseModule(auth) {
    vi.resetModules();
    vi.stubEnv('VITE_SUPABASE_URL', 'http://127.0.0.1:54321');
    vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_TEST_ONLY');
    vi.doMock('@supabase/supabase-js', () => ({ createClient: () => ({ auth }) }));
    return import('../../src/app/supabase.js');
  }
  test('error result -> second signOut({scope:"local"})', async () => {
    const signOut = vi.fn(async (o) => (o ? { error: null } : { error: { status: 503 } }));
    const m = await loadSupabaseModule({ signOut });
    await m.signOutEverywhere();
    expect(signOut.mock.calls).toEqual([[], [{ scope: 'local' }]]);
  });
  test('thrown error -> local fallback too', async () => {
    const signOut = vi.fn(async (o) => { if (!o) throw new Error('network'); return { error: null }; });
    const m = await loadSupabaseModule({ signOut });
    await m.signOutEverywhere();
    expect(signOut).toHaveBeenLastCalledWith({ scope: 'local' });
  });
  test('success -> one global call only', async () => {
    const signOut = vi.fn(async () => ({ error: null }));
    const m = await loadSupabaseModule({ signOut });
    await m.signOutEverywhere();
    expect(signOut).toHaveBeenCalledTimes(1);
  });
});

describe('F4: describeError', () => {
  test('step_up_required text', async () => {
    vi.resetModules();
    vi.doMock('../../src/app/supabase.js', () => ({ supabase: null }));
    const { describeError, ApiError } = await import('../../src/app/api.js');
    expect(describeError(new ApiError(403, 'step_up_required'))).toBe('Enter a fresh code from your authenticator app to approve.');
    expect(describeError(new ApiError(403, 'forbidden_role'))).toBe("You're not allowed to do this.");
  });
});

describe('Sloane D7-3: ?code= is dropped after ANY exchange outcome', () => {
  test('a failed exchange still replaces the URL, keeping the mode', async () => {
    const f = await load({ exchangeCodeForSession: async () => ({ data: {}, error: { status: 400 } }) });
    await f.consumeLink();
    expect(history.replaceState).toHaveBeenCalledWith(null, '', '/auth/?mode=callback');
  });
  test.each([
    ['exchange throws', { exchangeCodeForSession: async () => { throw new Error('network'); } }, '?mode=callback&code=abc'],
    ['verifyOtp throws', { verifyOtp: async () => { throw new Error('boom'); } }, '?mode=reset&token_hash=h&type=recovery'],
  ])('%s: the URL is still cleaned and the result is a failure', async (_n, auth, search) => {
    vi.stubGlobal('location', { search, hash: '', origin: 'x', pathname: '/auth/' });
    const f = await load(auth);
    const r = await f.consumeLink();
    expect(r.ok).toBe(false);
    expect(r.recovery).toBe(false);
    expect(history.replaceState).toHaveBeenCalledTimes(1);
    expect(history.replaceState.mock.calls[0][2]).not.toMatch(/code=|token_hash=/);
    expect(f.recoveryPending()).toBe(false);
  });
});
