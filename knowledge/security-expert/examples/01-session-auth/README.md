# Example 01: password gate and signed session cookie

**Goal:** the Agent Console's only gate on the Netlify Free plan ([ADR-002](../../../../docs/decisions.md)). The password is stored only as a scrypt hash; sessions are HMAC-signed, HttpOnly cookies with an expiry.

**Files:** `auth.mjs` (`hashPassword`, `verifyPassword`, `issueSession`, `verifySession`, `requireSession`, `readCookie`, `clearSessionCookie`), `auth.test.mjs`.

**Why it's good** (see [docs/01](../../docs/01-sessions-and-password-storage.md)):
- scrypt at the OWASP Password Storage minimum (N=2^17, r=8, p=1), with `maxmem` raised because Node's default (32 MiB) would throw.
- Stored hash is one self-describing string (`scrypt$N$r$p$salt$hash`), so parameters can be raised later.
- Comparison with `timingSafeEqual`; signature checked before the payload is trusted; expiry enforced server-side, not only through `Max-Age`.
- Cookie flags `HttpOnly; Secure; SameSite=Strict; Path=/`, per the OWASP Session Management cheat sheet.
- Tests cover a wrong password, a random salt, a malformed stored hash (fails closed), tampered payload or signature, a wrong secret, expiry, logout revocation, a missing or weak `SESSION_SECRET` (fails closed), and a 401 with no detail and `no-store`.

**Verified:** `node --test auth.test.mjs` on Node 22.23.5 gave `# pass 10`, `# fail 0` (re-run by the orchestrator 2026-12-12).
