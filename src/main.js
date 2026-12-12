import { supabase } from "./supabase.js";

const $ = (id) => document.getElementById(id);
const signedOut = $("signed-out");
const signedIn = $("signed-in");
const errorBox = $("error");

function showError(message) {
  errorBox.textContent = message; // textContent only: never inject HTML
  errorBox.hidden = !message;
}

// Only allow https images (Google avatars are https); anything else is ignored.
function safeImageUrl(value) {
  try {
    const u = new URL(value);
    return u.protocol === "https:" ? u.href : null;
  } catch {
    return null;
  }
}

function render(session) {
  const user = session?.user;
  signedOut.hidden = !!user;
  signedIn.hidden = !user;
  if (!user) return;

  const meta = user.user_metadata ?? {};
  $("user-name").textContent = meta.full_name || meta.name || user.email || "Signed-in user";

  const avatar = $("avatar");
  const src = safeImageUrl(meta.avatar_url || meta.picture);
  avatar.hidden = !src;
  if (src) avatar.src = src;
  else avatar.removeAttribute("src");
}

$("google-btn").addEventListener("click", async () => {
  showError("");
  const { error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: window.location.href },
  });
  if (error) showError(`Could not start Google sign-in: ${error.message}`);
});

$("logout-btn").addEventListener("click", async () => {
  showError("");
  const { error } = await supabase.auth.signOut();
  if (error) showError(`Could not log out: ${error.message}`);
});

// Errors returned by the OAuth redirect (e.g. user cancelled) arrive in the URL.
const params = new URLSearchParams(window.location.search + "&" + window.location.hash.slice(1));
if (params.get("error_description")) showError(params.get("error_description"));

supabase.auth.onAuthStateChange((_event, session) => render(session));
const { data } = await supabase.auth.getSession();
render(data.session);
