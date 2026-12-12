// The one browser Supabase client (supabase-auth-flows skill). PKCE, publishable key only.
// URL and key come ONLY from import.meta.env; no value is written in the repo.
// The browser proves who you are; Functions decide what you may do (docs/13).
import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

/** False when the build has no VITE_SUPABASE_* values: pages then behave as signed out. */
export const supabaseConfigured = Boolean(url && key);

// detectSessionInUrl is OFF: /auth/ exchanges the ?code= exactly once itself (the code is single-use,
// valid 5 minutes, and a second exchange fails). No other page ever sees a code.
export const supabase = supabaseConfigured
  ? createClient(url, key, { auth: { flowType: 'pkce', detectSessionInUrl: false } })
  : null;

/** The current session or null. Never throws. */
export async function getSession() {
  if (!supabase) return null;
  try {
    const { data } = await supabase.auth.getSession();
    return data?.session ?? null;
  } catch {
    return null;
  }
}

/** Sign out locally and on the server, drop console chat history, go home. */
export async function signOutAndGoHome() {
  try {
    if (supabase) await supabase.auth.signOut();
  } catch {
    /* the local session is cleared by supabase-js even when the request fails */
  }
  try {
    sessionStorage.clear(); // chat history lives only in sessionStorage
  } catch {
    /* ignore */
  }
  location.assign('/');
}
