// Test-only JWT + TOTP helpers shared by the Supabase mock and by function tests.
// Pure node:crypto, no dependencies. Nothing here is a real key: the ES256 key pair is generated
// in memory every time a mock starts, and the HS256 secret below is a throwaway dummy.
import crypto from "node:crypto";

export const TEST_PASSWORD = "Test-Password-1!"; // dummy, test-only
export const TEST_HS256_SECRET = "test-only-hs256-secret-not-a-real-key"; // dummy, test-only
export const TEST_TOTP_SECRET = "JBSWY3DPEHPK3PXP"; // base32, test-only (admin@test.local)
export const OCT_KID = "oct-test-kid";
export const OCT_SECRET = "test-only-oct-secret-not-a-real-key"; // dummy; planted in the JWKS by jwks-mode `oct`
export const TEST_USERS = {
  user: { id: "00000000-0000-4000-8000-0000000000a1", email: "user@test.local", role: "user" },
  admin: { id: "00000000-0000-4000-8000-0000000000b1", email: "admin@test.local", role: "super_admin", factorId: "00000000-0000-4000-8000-0000000000f1" },
};

const b64u = (buf) => Buffer.from(buf).toString("base64url");
const b64uJson = (o) => b64u(JSON.stringify(o));

export function createKeys(kid = `test-kid-${crypto.randomBytes(4).toString("hex")}`) {
  const { privateKey, publicKey } = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
  const jwk = { ...publicKey.export({ format: "jwk" }), kid, alg: "ES256", use: "sig", key_ops: ["verify"] };
  return { privateKey, publicKey, kid, jwk };
}

/** Sign `claims` as a compact JWS. alg: ES256 (default) | HS256 | none. */
export function signJwt(claims, { alg = "ES256", keys, kid, secret = TEST_HS256_SECRET, header: extra = {} } = {}) {
  const header = { alg, typ: "JWT", ...(alg === "none" ? {} : { kid: kid ?? keys?.kid }), ...extra };
  const signingInput = `${b64uJson(header)}.${b64uJson(claims)}`;
  if (alg === "none") return `${signingInput}.`;
  if (alg === "HS256") return `${signingInput}.${b64u(crypto.createHmac("sha256", secret).update(signingInput).digest())}`;
  if (alg === "ES256") return `${signingInput}.${b64u(crypto.sign("sha256", Buffer.from(signingInput), { key: keys.privateKey, dsaEncoding: "ieee-p1363" }))}`;
  throw new Error(`unsupported alg ${alg}`);
}

/** Verify an ES256 token from this mock. Returns claims or throws Error(reason). */
export function verifyJwt(token, { keys, issuer, audience = "authenticated", now = Date.now() }) {
  const parts = String(token ?? "").split(".");
  if (parts.length !== 3) throw new Error("malformed");
  const header = JSON.parse(Buffer.from(parts[0], "base64url").toString());
  if (header.alg !== "ES256") throw new Error("alg");
  if (header.kid !== keys.kid) throw new Error("kid");
  const ok = crypto.verify("sha256", Buffer.from(`${parts[0]}.${parts[1]}`), { key: keys.publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(parts[2], "base64url"));
  if (!ok) throw new Error("signature");
  const claims = JSON.parse(Buffer.from(parts[1], "base64url").toString());
  if (claims.iss !== issuer) throw new Error("iss");
  if (claims.aud !== audience) throw new Error("aud");
  if (typeof claims.exp !== "number" || claims.exp * 1000 <= now) throw new Error("exp");
  return claims;
}

export function decodeJwt(token) {
  const [h, p] = String(token).split(".");
  return { header: JSON.parse(Buffer.from(h, "base64url").toString()), claims: JSON.parse(Buffer.from(p, "base64url").toString()) };
}

/**
 * Build the claim set Supabase puts in an access token.
 * opts: { user: 'user'|'admin'|{id,email}, aal: 'aal1'|'aal2', ttl (s), iss, aud, sessionId, nowMs }
 */
export function buildClaims({ issuer, user = "user", aal = "aal1", ttl = 3600, iss, aud = "authenticated", sessionId, nowMs = Date.now(), amr } = {}) {
  const u = typeof user === "string" ? TEST_USERS[user] : user;
  if (!u) throw new Error(`unknown test user ${user}`);
  const iat = Math.floor(nowMs / 1000);
  return {
    iss: iss ?? issuer, aud, sub: u.id, email: u.email, role: "authenticated", aal,
    amr: amr ?? (aal === "aal2" ? [{ method: "totp", timestamp: iat }, { method: "password", timestamp: iat }] : [{ method: "password", timestamp: iat }]),
    session_id: sessionId ?? crypto.randomUUID(), iat, exp: iat + ttl,
    app_metadata: { provider: "email", providers: ["email"] }, user_metadata: {}, is_anonymous: false,
  };
}

/** Mint a token of a given kind. kind: valid|expired|wrong-iss|wrong-aud|none|hs256|hs256-oct|jku|tampered|unknown-kid */
export function mintToken({ kind = "valid", keys, issuer, ...opts } = {}) {
  const base = { issuer, ...opts };
  switch (kind) {
    case "valid": return signJwt(buildClaims(base), { keys });
    case "expired": return signJwt(buildClaims({ ...base, ttl: -60 }), { keys });
    case "wrong-iss": return signJwt(buildClaims({ ...base, iss: "https://evil.example/auth/v1" }), { keys });
    case "wrong-aud": return signJwt(buildClaims({ ...base, aud: "not-authenticated" }), { keys });
    case "none": return signJwt(buildClaims(base), { alg: "none" });
    case "hs256": return signJwt(buildClaims(base), { alg: "HS256", kid: keys?.kid });
    case "hs256-oct": return signJwt(buildClaims(base), { alg: "HS256", kid: OCT_KID, secret: OCT_SECRET }); // ABUSE-04: HS256 token naming the planted oct key
    case "jku": { // ABUSE-05: valid ES256 token from an attacker key, header points at an attacker JWKS URL (the mock counts fetches)
      const attacker = createKeys("attacker-kid");
      return signJwt(buildClaims(base), { keys: attacker, header: { jku: opts.jku ?? "http://127.0.0.1:54321/__test/attacker-jwks", jwk: attacker.jwk } });
    }
    case "unknown-kid": return signJwt(buildClaims(base), { keys, kid: "no-such-kid" });
    case "tampered": { // valid token whose payload was swapped (role-ish claims) after signing
      const [h, p, s] = signJwt(buildClaims(base), { keys }).split(".");
      const claims = JSON.parse(Buffer.from(p, "base64url").toString());
      claims.sub = TEST_USERS.admin.id; claims.aal = "aal2";
      return `${h}.${b64uJson(claims)}.${s}`;
    }
    default: throw new Error(`unknown token kind ${kind}`);
  }
}

// RFC 4648 base32 + RFC 6238 TOTP (SHA-1, 6 digits, 30 s), as authenticator apps do.
const ALPHA = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export function base32Decode(s) {
  let bits = ""; for (const ch of s.replace(/=+$/, "").toUpperCase()) bits += ALPHA.indexOf(ch).toString(2).padStart(5, "0");
  const out = []; for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(out);
}
export function base32Encode(buf) {
  let bits = ""; for (const b of buf) bits += b.toString(2).padStart(8, "0");
  let out = ""; for (let i = 0; i < bits.length; i += 5) out += ALPHA[parseInt(bits.slice(i, i + 5).padEnd(5, "0"), 2)];
  return out;
}
export function totp(secretBase32 = TEST_TOTP_SECRET, atMs = Date.now(), stepOffset = 0) {
  const counter = Math.floor(atMs / 1000 / 30) + stepOffset;
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(counter));
  const h = crypto.createHmac("sha1", base32Decode(secretBase32)).update(msg).digest();
  const o = h[h.length - 1] & 0xf;
  const n = ((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 1_000_000).padStart(6, "0");
}
