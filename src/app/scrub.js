// Supabase can land a code or token on any page of our origin (a redirect that missed the allow-list,
// an old link). Nothing but /auth/ may ever parse them, so every page removes them from the address
// bar at load (R3 K03). Pure function plus a small DOM wrapper.
const SECRET_PARAMS = ['code', 'access_token', 'refresh_token', 'provider_token', 'provider_refresh_token', 'token_hash', 'error', 'error_description', 'error_code', 'expires_in', 'expires_at', 'token_type'];

/** @returns {string|null} the cleaned path+search+hash, or null when nothing had to change. */
export function scrubbedUrl(href, keep = []) {
  const u = new URL(href);
  const drop = SECRET_PARAMS.filter((k) => !keep.includes(k));
  let changed = false;
  for (const k of drop) if (u.searchParams.has(k)) { u.searchParams.delete(k); changed = true; }
  if (u.searchParams.has('type') && !u.searchParams.has('token_hash') && !keep.includes('token_hash') && changed) u.searchParams.delete('type');
  if (u.hash.length > 1) {
    const hp = new URLSearchParams(u.hash.slice(1));
    let hashChanged = false;
    for (const k of drop) if (hp.has(k)) { hp.delete(k); hashChanged = true; }
    if (hp.has('type') && !hp.has('token_hash') && hashChanged) hp.delete('type');
    if (hashChanged) { const s = hp.toString(); u.hash = s ? `#${s}` : ''; changed = true; }
  }
  return changed ? u.pathname + u.search + u.hash : null;
}

export function scrubAuthParams(keep = []) {
  try {
    const next = scrubbedUrl(location.href, keep);
    if (next) history.replaceState(null, '', next);
  } catch { /* never block the page */ }
}
