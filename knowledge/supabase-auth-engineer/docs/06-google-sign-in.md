Source: https://supabase.com/docs/guides/auth/social-sign-in/auth-google
Read from: https://raw.githubusercontent.com/supabase/supabase/master/apps/docs/content/guides/auth/social-sign-in/auth-google.mdx (repo commit 6cf74b7e); canonical URL from `mcp__Supabase__search_docs`
Source: docs redirect rule `apps/docs/lib/redirects/dynamic-redirects.js` (`/docs/guides/auth/social-login/:path*` → `/docs/guides/auth/social-sign-in/:path*`, permanent)
Read on: 2026-12-12

# Sign in with Google

Applies to: `/auth/?mode=signin` "Continue with Google", `/auth/?mode=callback`, owner checklist docs/11 §7.3.

## Answer first
1. The guide now lives at **`/docs/guides/auth/social-sign-in/auth-google`**. The URL in `docs/README.md` (`/social-login/auth-google`) still works through a permanent redirect.
2. Owner steps in Google Cloud (**Google Auth Platform** console):
   1. Create or choose a Google Cloud project.
   2. **Audience**: who may sign in (External for anyone with a Google account; while "Testing", only listed test users).
   3. **Data Access (Scopes)**: `openid` (**add manually**), `…/auth/userinfo.email` and `…/auth/userinfo.profile` (added by default). Don't add more: sensitive scopes trigger Google verification.
   4. **Branding** (optional): app name and logo instead of the Supabase project id on the consent screen; verification "may take a few business days".
   5. **Clients → Create OAuth client ID → Web application.**
      - **Authorized JavaScript origins**: the production site origin (for example `https://<site>`); `http://localhost:8888` only while developing, "Remember to remove this when your application goes into production."
      - **Authorized redirect URIs**: the **Supabase** callback, `https://hifazyjrnbhkchlrzyqq.supabase.co/auth/v1/callback` (shown on the Supabase Google provider page). Not our site's URL.
   6. Copy the **Client ID** and **Client Secret** into **Supabase → Authentication → Sign In / Providers → Google**. The client secret lives **only** in the Supabase dashboard: never in Netlify, the repo or chat.
3. App code: `signInWithOAuth({ provider: "google", options: { redirectTo: "<origin>/auth/?mode=callback" } })`. With PKCE the user comes back with `?code=` and the page exchanges it (note 04).
4. Flow: browser → `https://<ref>.supabase.co/auth/v1/authorize` → Google consent → `https://<ref>.supabase.co/auth/v1/callback` → Auth redirects to our `redirectTo` (if allowed, note 03) with `?code=`.
5. We don't need Google's own tokens (`provider_token`). Don't pass `access_type: "offline"` / `prompt: "consent"`.
6. Google's pre-built buttons and One Tap load a Google script (`accounts.google.com/gsi/client`). Our CSP (`script-src 'self'`, SEC-HDR-01) forbids that, so we use our own button and the redirect flow. **Skip nonce check** stays off (it's only for native/One Tap flows).
7. Local development with the Supabase CLI uses `http://127.0.0.1:54321/auth/v1/callback`. Our tests don't call Google: the mock (port 54321) simulates the round trip.
