# Finalizationinator
## Run the app locally (Google sign-in via Supabase Auth)
1. `cp .env.example .env.local` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (publishable key only, never the secret key). `.env.local` is git-ignored.
2. `npm install`, then `npm run dev`, then open http://localhost:5173
3. In the Supabase dashboard: **Authentication → Sign In / Providers → Google** must be enabled (Google OAuth client ID and secret are set there, never here), and **Authentication → URL Configuration → Redirect URLs** must include `http://localhost:5173/**` and the Netlify site URL.
4. On Netlify, set the same two `VITE_` variables in Site configuration → Environment variables (they are build-time and public).
