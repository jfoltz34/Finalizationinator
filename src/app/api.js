// Browser -> Functions (docs/13 §1.3). Same-origin /api/* only; Bearer token from the Supabase session.
//   401 -> refresh once and retry once, then go to sign-in.   403 mfa_required -> go to MFA.
//   403 other -> "not allowed".   429 -> retry time.   other non-2xx -> generic text + requestId.
// Never caches responses and never logs tokens.
import { supabase } from './supabase.js';

export class ApiError extends Error {
  /** @param {number} status @param {string} code @param {string|null} requestId @param {number|null} retryAfter */
  constructor(status, code, requestId = null, retryAfter = null) {
    super(code);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.requestId = requestId;
    this.retryAfter = retryAfter;
  }
}

/** Friendly text for an ApiError (or any error). Never shows server internals. */
export function describeError(err) {
  if (!(err instanceof ApiError)) return 'Something went wrong. Check your connection and try again.';
  if (err.status === 401) return 'Please sign in again.';
  if (err.status === 403) {
    return err.code === 'mfa_required'
      ? 'Two-step verification is required for this.'
      : "You're not allowed to do this.";
  }
  if (err.status === 429) {
    return err.retryAfter
      ? `Too many requests. Try again in ${err.retryAfter} seconds.`
      : 'Too many requests. Try again in a minute.';
  }
  return err.requestId
    ? `Something went wrong on our side. Quote this ID if you ask for help: ${err.requestId}`
    : 'Something went wrong on our side. Try again.';
}

function currentPath() {
  return location.pathname + location.search;
}

export function signInUrl(next = currentPath()) {
  return `/auth/?mode=signin&next=${encodeURIComponent(next)}`;
}

export function mfaUrl(next = currentPath()) {
  return `/auth/?mode=mfa&next=${encodeURIComponent(next)}`;
}

async function accessToken() {
  if (!supabase) return null;
  try {
    const { data } = await supabase.auth.getSession();
    return data?.session?.access_token ?? null;
  } catch {
    return null;
  }
}

async function send(path, { method, body, signal, headers }, token) {
  const h = { Accept: 'application/json', ...headers };
  if (token) h.Authorization = `Bearer ${token}`;
  const init = { method, headers: h, signal, credentials: 'same-origin', cache: 'no-store' };
  if (method !== 'GET' && method !== 'HEAD') {
    h['Content-Type'] = 'application/json';
    if (body !== undefined) init.body = JSON.stringify(body);
  }
  return fetch(path, init);
}

async function toApiError(res) {
  let code = 'error';
  let requestId = res.headers.get('X-Request-Id');
  try {
    const data = await res.clone().json();
    if (typeof data?.error === 'string') code = data.error;
    if (typeof data?.requestId === 'string') requestId = data.requestId;
  } catch {
    /* non-JSON error body */
  }
  const ra = Number.parseInt(res.headers.get('Retry-After') ?? '', 10);
  return new ApiError(res.status, code, requestId, Number.isFinite(ra) ? ra : null);
}

/**
 * Low-level call that returns the Response (use for SSE streaming). Throws ApiError for non-2xx.
 * @param {string} path must start with /api/
 * @param {{method?: string, body?: unknown, signal?: AbortSignal, headers?: Record<string,string>, redirect?: boolean}} [opts]
 *   redirect=false: do not navigate on 401/403 mfa_required (used on /auth/ itself).
 */
export async function apiFetch(path, opts = {}) {
  if (typeof path !== 'string' || !path.startsWith('/api/') || path.startsWith('//')) {
    throw new Error('apiFetch: path must start with /api/');
  }
  const { method = 'GET', body, signal, headers, redirect = true } = opts;
  const req = { method, body, signal, headers };
  let res = await send(path, req, await accessToken());

  if (res.status === 401 && supabase) {
    let refreshed = null;
    try {
      const { data } = await supabase.auth.refreshSession();
      refreshed = data?.session?.access_token ?? null;
    } catch {
      /* fall through to sign-in */
    }
    if (refreshed) res = await send(path, req, refreshed);
  }
  if (res.ok) return res;

  const err = await toApiError(res);
  if (redirect && !location.pathname.startsWith('/auth/')) {
    if (err.status === 401) location.assign(signInUrl());
    else if (err.status === 403 && err.code === 'mfa_required') location.assign(mfaUrl());
  }
  throw err;
}

/** JSON convenience wrapper around apiFetch. */
export async function api(path, opts = {}) {
  const res = await apiFetch(path, opts);
  return res.status === 204 ? null : res.json();
}
