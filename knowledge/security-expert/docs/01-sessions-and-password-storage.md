Source: https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html
Read from: https://raw.githubusercontent.com/OWASP/CheatSheetSeries/master/cheatsheets/Session_Management_Cheat_Sheet.md
Source: https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html
Read from: https://raw.githubusercontent.com/OWASP/CheatSheetSeries/master/cheatsheets/Password_Storage_Cheat_Sheet.md
Source: https://nodejs.org/docs/latest-v22.x/api/crypto.html (scrypt, timingSafeEqual)
Read from: https://raw.githubusercontent.com/nodejs/node/v22.x/doc/api/crypto.md
Read on: 2026-12-12

# Console password gate and session cookie

Applies to: `APP_PASSWORD_HASH`, `SESSION_SECRET`, `requireSession(req)` ([docs/07](../../../docs/07-agent-console-security.md) section 1). Worked code: [examples/01-session-auth](../examples/01-session-auth/).

## Answer first
1. Hash the shared password with **scrypt N=2^17, r=8, p=1** (OWASP minimum when Argon2id isn't available). Node's default `maxmem` is 32 MiB and its default `N` is 16384, so both must be set explicitly or scrypt throws / is too weak.
2. Compare the derived key with `crypto.timingSafeEqual` (equal-length buffers only; it throws on length mismatch).
3. Cookie: name it **`__Host-...`**, flags `HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=28800`, no `Domain`.
4. The signed stateless cookie **cannot be revoked by deleting it**. Logout must also write `revoked:<sid>` (Blobs) until `exp`, or the stolen copy stays valid for up to 8 h.
5. Enforce expiry on the server (the `exp` inside the signed payload), never by trusting the cookie's `Max-Age`.

## Password storage (OWASP Password Storage CS)
- Order of preference: Argon2id (m=19 MiB, t=2, p=1 minimum) → **scrypt (N=2^17, r=8, p=1)**, or N=2^16 r=8 p=2, or N=2^15 r=8 p=3 → bcrypt (legacy) → PBKDF2-HMAC-SHA256 600,000 iterations (FIPS only).
- Unique random salt per hash. Node docs: salt "random and at least 16 bytes long".
- Pepper is optional defence in depth; it must be stored apart from the hash. For us the hash is already only in an env var, so a pepper adds little. Not adopted.
- Memory: N=2^17, r=8 needs ~128 MiB (`128 * N * r`). Netlify Functions memory limit **[verify]** (docs.netlify.com not reachable). If it is too tight, use the OWASP-listed N=2^16, r=8, p=2 (64 MiB).
- Rotation: per Secrets Management CS (NIST 800-63B-4), do **not** force periodic password changes; change it on evidence of compromise or staff change.

## Node `crypto` facts used (Node 22 docs)
- `scrypt(password, salt, keylen, {N, r, p, maxmem})`: error when approx. `128 * N * r > maxmem`; default `maxmem` 32 MiB; `N` must be a power of two.
- `timingSafeEqual(a, b)` is constant-time for the bytes but "does not guarantee that the surrounding code is timing-safe". Keep early returns limited to public facts (format, length).

## Session ID / cookie (OWASP Session Management CS)
| Rule | Our design |
|------|-----------|
| ≥ 64 bits entropy; if you make your own ID use a CSPRNG of ≥ 128 bits | `sid = randomBytes(16)` |
| ID value carries no meaning or PII | payload is `{sid, iat, exp}` only |
| `Secure`, `HttpOnly` mandatory | yes |
| `SameSite=Strict` preferred; set explicitly | yes |
| `__Host-` prefix recommended for session IDs (forces Secure, Path=/, no Domain) | **add** (docs/07 does not name the cookie) |
| Don't set `Domain` | yes |
| Renew ID on privilege change (login) | login always issues a fresh `sid`; never accept a client-chosen one |
| Idle + absolute timeout enforced **server-side**; office-day absolute 4–8 h | absolute 8 h via signed `exp`; **no idle timeout yet** (gap, see below) |
| Logout invalidates on the **server**; deleting the cookie alone does not invalidate a stolen copy | needs `revoked:<sid>` in Blobs |
| `Cache-Control: no-store` on responses with session data; `Clear-Site-Data: "cache", "cookies", "storage"` on logout | add to logout and all `/api/*` private responses |
| Log session lifecycle (create, use, destroy); alert on invalid IDs | audit login success/failure and 401 bursts |

OWASP Top 10:2025 A01 adds: "Stateless JWT tokens should be short-lived". Our HMAC cookie is the same class of token, so the 8 h lifetime plus server-side revocation is the right pair.

NIST bounds quoted by the cheat sheet: AAL2 → reauth ≤ 24 h, inactivity ≤ 1 h. An 8 h absolute timeout fits; an idle timeout of ≤ 1 h is the open gap. Option: re-issue the cookie on activity with a `last` field and reject when `now - last > 3600`.

## Reauthentication before production change
OWASP AI Agent Security CS ("High-Impact Action Integrity Controls") lists **production deployment** among actions needing step-up authentication. Approve deploys production ([ADR-001](../../../docs/decisions.md)). Recommendation: Approve dialog asks for the password again (or the session must be < 15 min old). This is a proposal for orchestrator / the lead, not yet a decision.

## Tests that prove it (see example 01)
Valid cookie verifies; tampered payload, flipped MAC bit, wrong secret, junk, over-long, expired, revoked → `null` → 401 with body `Unauthorized` and `Cache-Control: no-store`. Missing or short `SESSION_SECRET` throws (fail closed).
