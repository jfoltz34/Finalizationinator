// A small stand-in for Supabase Auth (GoTrue) on 127.0.0.1, enough to drive supabase-js 2.120.0
// through the flows in docs/11. Each behaviour cites where it was confirmed (docs/ notes in this folder).
// It is a test double, not a security boundary.
import { createServer } from 'node:http';
import { createHash, randomUUID, randomBytes } from 'node:crypto';
import { generateKeyPair, SignJWT } from 'jose';

export const TOTP_OK = '123456';

export async function startMockAuth({ siteUrl, redirectAllowList, publishableKey }) {
  const { privateKey } = await generateKeyPair('ES256');
  const users = new Map(); // email -> user
  const sessions = new Map(); // session_id -> { userId, amr: Map(method -> ts) }
  const codes = new Map(); // auth code -> { challenge, userId, issuedAt, method, used }
  const pendingEmail = new Map(); // email -> { challenge, redirect, type }
  const challenges = new Map();
  const requests = [];
  let clock = () => Math.floor(Date.now() / 1000);

  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    let body = {};
    if (req.method === 'POST') {
      const raw = await new Promise((r) => {
        let s = '';
        req.on('data', (c) => (s += c));
        req.on('end', () => r(s));
      });
      body = raw ? JSON.parse(raw) : {};
    }
    requests.push({ method: req.method, path: url.pathname, query: Object.fromEntries(url.searchParams), headers: req.headers, body });
    const send = (status, obj, headers = {}) => {
      res.writeHead(status, { 'content-type': 'application/json', ...headers });
      res.end(JSON.stringify(obj));
    };
    if (req.headers.apikey !== publishableKey) return send(401, { message: 'Invalid API key' });

    const p = url.pathname.replace(/^\/auth\/v1/, '');
    const bearerUser = () => {
      const tok = (req.headers.authorization ?? '').replace(/^Bearer /, '');
      const payload = JSON.parse(Buffer.from(tok.split('.')[1] ?? '', 'base64url').toString() || '{}');
      const s = sessions.get(payload.session_id);
      // Same order as the real server: unknown session -> 403 session_not_found (docs/05-jwts...).
      if (!s) return { error: [403, { code: 403, error_code: 'session_not_found', msg: 'Session from session_id claim in JWT does not exist' }] };
      return { user: [...users.values()].find((u) => u.id === s.userId), session: s, sid: payload.session_id };
    };

    if (p === '/signup') {
      const redirect = effectiveRedirect(url.searchParams.get('redirect_to'));
      // Obfuscated response either way: no session, same shape (docs/02-passwords...).
      if (!users.has(body.email)) users.set(body.email, newUser(body.email, body.password));
      pendingEmail.set(body.email, { challenge: body.code_challenge, redirect, type: 'signup' });
      return send(200, { id: randomUUID(), aud: 'authenticated', role: '', email: body.email, identities: [] });
    }
    if (p === '/recover') {
      const redirect = effectiveRedirect(url.searchParams.get('redirect_to'));
      if (users.has(body.email)) pendingEmail.set(body.email, { challenge: body.code_challenge, redirect, type: 'recovery' });
      return send(200, {}); // same answer whether or not the user exists
    }
    if (p === '/token' && url.searchParams.get('grant_type') === 'password') {
      const u = users.get(body.email);
      if (!u || u.password !== body.password || !u.email_confirmed_at)
        return send(400, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' });
      return send(200, await issue(u, null, 'password'));
    }
    if (p === '/token' && url.searchParams.get('grant_type') === 'pkce') {
      const c = codes.get(body.auth_code);
      const s256 = createHash('sha256').update(body.code_verifier ?? '').digest('base64url');
      // Single use, 5 minutes, verifier must match the challenge (docs/04-pkce...).
      if (!c || c.used || clock() - c.issuedAt > 300 || c.challenge !== s256)
        return send(400, { code: 400, error_code: 'flow_state_not_found', msg: 'invalid flow state' });
      c.used = true;
      const u = [...users.values()].find((x) => x.id === c.userId);
      return send(200, await issue(u, null, c.method));
    }
    if (p === '/user' && req.method === 'GET') {
      const r = bearerUser();
      return r.error ? send(...r.error) : send(200, publicUser(r.user));
    }
    if (p === '/logout') {
      const r = bearerUser();
      if (r.error) return send(...r.error);
      const scope = url.searchParams.get('scope') ?? 'global';
      for (const [sid, s] of sessions)
        if (s.userId === r.user.id && (scope === 'global' || (scope === 'local' ? sid === r.sid : sid !== r.sid))) sessions.delete(sid);
      res.writeHead(204).end();
      return;
    }
    if (p === '/factors' && req.method === 'POST') {
      const r = bearerUser();
      if (r.error) return send(...r.error);
      const f = { id: randomUUID(), factor_type: 'totp', status: 'unverified', friendly_name: body.friendly_name };
      r.user.factors.push(f);
      const secret = randomBytes(10).toString('hex').toUpperCase();
      const uri = `otpauth://totp/test:${encodeURIComponent(r.user.email)}?secret=${secret}&issuer=test`;
      // The server returns raw SVG; supabase-js prefixes the data: URL (docs/09-mfa...).
      return send(200, { id: f.id, type: 'totp', totp: { qr_code: `<svg xmlns="http://www.w3.org/2000/svg"><!-- ${uri} --></svg>`, secret, uri } });
    }
    const m = /^\/factors\/([^/]+)\/(challenge|verify)$/.exec(p);
    if (m) {
      const r = bearerUser();
      if (r.error) return send(...r.error);
      const f = r.user.factors.find((x) => x.id === m[1]);
      if (!f) return send(404, { error_code: 'mfa_factor_not_found' });
      if (m[2] === 'challenge') {
        const id = randomUUID();
        challenges.set(id, f.id);
        return send(200, { id, type: 'totp', expires_at: clock() + 300 });
      }
      if (challenges.get(body.challenge_id) !== f.id || body.code !== TOTP_OK)
        return send(422, { code: 422, error_code: 'mfa_verification_failed', msg: 'Invalid TOTP code entered' });
      challenges.delete(body.challenge_id);
      f.status = 'verified';
      // Upsert the totp AMR row with a fresh timestamp, re-issue the token for the SAME session,
      // and delete this user's other sessions below aal2 (docs/09-mfa..., auth source).
      return send(200, await issue(r.user, r.sid, 'totp'));
    }
    send(404, { msg: `mock: no route ${req.method} ${p}` });
  });

  function effectiveRedirect(requested) {
    if (!requested) return siteUrl;
    const site = new URL(siteUrl);
    const r = new URL(requested);
    if (r.protocol === site.protocol && r.host === site.host) return requested; // same origin as Site URL
    if (redirectAllowList.includes(requested.split('#')[0])) return requested; // exact entries only here
    return siteUrl; // not allowed -> fall back to the Site URL (docs/03-redirect-urls)
  }
  function newUser(email, password) {
    return { id: randomUUID(), email, password, email_confirmed_at: null, factors: [] };
  }
  function publicUser(u) {
    return { id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, email_confirmed_at: u.email_confirmed_at, factors: u.factors, app_metadata: {}, user_metadata: {}, created_at: new Date(0).toISOString() };
  }
  async function issue(u, existingSid, method) {
    const sid = existingSid ?? randomUUID();
    const s = sessions.get(sid) ?? { userId: u.id, amr: new Map() };
    s.amr.set(method, clock());
    sessions.set(sid, s);
    const aal = s.amr.has('totp') ? 'aal2' : 'aal1';
    if (aal === 'aal2')
      for (const [other, o] of sessions) if (other !== sid && o.userId === u.id && !o.amr.has('totp')) sessions.delete(other);
    const amr = [...s.amr].map(([m, t]) => ({ method: m, timestamp: t })).sort((a, b) => b.timestamp - a.timestamp);
    const access_token = await new SignJWT({ role: 'authenticated', aal, amr, session_id: sid, email: u.email, is_anonymous: false })
      .setProtectedHeader({ alg: 'ES256', kid: 'mock-1', typ: 'JWT' })
      .setIssuer(`${base()}/auth/v1`).setAudience('authenticated').setSubject(u.id)
      .setIssuedAt(clock()).setExpirationTime(clock() + 3600).sign(privateKey);
    return { access_token, token_type: 'bearer', expires_in: 3600, expires_at: clock() + 3600, refresh_token: randomBytes(12).toString('hex'), user: publicUser(u) };
  }

  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = () => `http://127.0.0.1:${server.address().port}`;

  return {
    url: base(),
    requests,
    close: () => new Promise((r) => server.close(r)),
    setClock: (fn) => (clock = fn),
    /** Simulates Google consent: follow /authorize and come back to redirect_to with ?code=. */
    completeOAuth(authorizeUrl, email) {
      const a = new URL(authorizeUrl);
      if (!users.has(email)) users.set(email, { ...newUser(email, null), email_confirmed_at: new Date().toISOString() });
      const code = randomUUID();
      codes.set(code, { challenge: a.searchParams.get('code_challenge'), userId: users.get(email).id, issuedAt: clock(), method: 'oauth' });
      return withCode(effectiveRedirect(a.searchParams.get('redirect_to')), code);
    },
    /** Simulates clicking the confirmation or reset link: /verify confirms first, then redirects with ?code=. */
    clickEmailLink(email) {
      const pend = pendingEmail.get(email);
      const u = users.get(email);
      u.email_confirmed_at ??= new Date().toISOString();
      const code = randomUUID();
      codes.set(code, { challenge: pend.challenge, userId: u.id, issuedAt: clock(), method: pend.type === 'recovery' ? 'otp' : 'email/signup' });
      return withCode(pend.redirect, code);
    },
  };
}

function withCode(redirect, code) {
  const u = new URL(redirect);
  u.searchParams.set('code', code);
  return u.toString();
}
