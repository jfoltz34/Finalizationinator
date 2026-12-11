---
name: auth-sessions
description: Implement the console password gate, signed session cookies, CSRF and Origin checks and login lockout. Use when building or reviewing login, logout or session checks.
---
# Authentication and sessions

- Password stored only as a hash in `APP_PASSWORD_HASH` (scrypt via `node:crypto`, or argon2id). Compare with `timingSafeEqual`.
- Session cookie: `base64url({sid, exp}).HMAC-SHA256(SESSION_SECRET)`; flags `HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=28800`.
- `requireSession(req)` runs first in every `/api/agents|jobs|proposals|audit` function. Expired or bad signature → 401, no detail.
- State-changing requests: POST + `Content-Type: application/json` + `Origin` equal to the site URL. Otherwise 403.
- Login lockout: 5 failures / 15 min per IP (Blobs `ratelimit`, strong), audit every failure.
- On the Netlify Free plan this gate is the only gate ([ADR-002](../../../docs/decisions.md)).
- Accessible login: labelled fields, `autocomplete="current-password"`, paste allowed (WCAG 3.3.8).
- Rotation: changing `SESSION_SECRET` logs everyone out; changing the hash changes the password.
