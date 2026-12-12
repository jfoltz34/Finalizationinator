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

/**
 * End the session. Global scope revokes every session of the user; if that request fails
 * (network, 5xx), supabase-js keeps the local session, so retry with scope 'local' to be sure this
 * browser is signed out (R5 F2). Never throws.
 */
export async function signOutEverywhere() {
  if (!supabase) return;
  let failed = false;
  try {
    const { error } = await supabase.auth.signOut();
    failed = Boolean(error);
  } catch {
    failed = true;
  }
  if (failed) {
    try { await supabase.auth.signOut({ scope: 'local' }); } catch { /* storage cleared below */ }
  }
}

/** Sign out, drop console chat history, go home. */
export async function signOutAndGoHome() {
  await signOutEverywhere();
  try {
    sessionStorage.clear(); // chat history lives only in sessionStorage
  } catch {
    /* ignore */
  }
  location.replace('/');
}
