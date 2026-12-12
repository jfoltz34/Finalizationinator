import { createClient } from "@supabase/supabase-js";

// Values come from env vars (.env.local locally, Netlify env vars in deploys); never hard-coded.
// Only the PUBLISHABLE key belongs in the browser. Never use the secret / service_role key here.
const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

if (!url || !key) {
  throw new Error("Missing VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY (see .env.example).");
}
if (/^sb_secret_/.test(key) || /service_role/.test(atobSafe(key))) {
  throw new Error("Refusing to start: a Supabase secret key was configured. Use the publishable key.");
}

function atobSafe(k) {
  try { return atob(k.split(".")[1] ?? ""); } catch { return ""; }
}

export const supabase = createClient(url, key, {
  auth: { flowType: "pkce", persistSession: true, detectSessionInUrl: true },
});
