// Browser -> Functions (docs/13 §1.3). Same-origin /api/* only; Bearer token from the Supabase session.
//   401 -> refresh once and retry once, then go to sign-in.   403 mfa_required -> go to MFA.
//   403 other -> "not allowed".   429 -> retry time.   other non-2xx -> generic text + requestId.
// Never caches responses and never logs tokens.
import { supabase } from './supabase.js';
import { safeNext } from '../pages/auth/next.js';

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

const BY_CODE = {
  step_up_required: 'Enter a fresh code from your authenticator app to approve.',
  mfa_required: 'Two-step verification is required for this.',
  confirm_required: 'This change has security flags. Confirm that you reviewed them.',
  hash_mismatch: 'The proposal changed after you opened it. Reload it and review again.',
  not_pending: 'This proposal was already decided or is being approved.',
  expired: 'This proposal expired. Ask the agent to propose it again.',
  stale: 'The live code changed since this proposal was made. Ask the agent to propose it again.',
  invalid: 'This proposal no longer passes the safety checks.',
  diff_truncated: 'This change is too large to show in full, so it can\'t be approved here. Ask the agent to split it.',
  commit_busy: 'Another approval is running. Try again in a few seconds.',
  approve_disabled_in_context: 'Approve is switched off in this environment.',
  github_auth_failed: 'GitHub token expired or invalid; ask the owner to rotate it.',
  audit_unavailable: 'The audit log is unavailable, so nothing was committed. Try again shortly.',
  auth_unavailable: 'Sign-in checks are unavailable. Try again shortly.',
  job_busy: 'This task is busy. Retrying...',
  job_finished: 'This task has finished.',
  step_mismatch: 'This task moved on in another tab. Reloading it.',
};

/** Friendly text for an ApiError (or any error). Never shows server internals. */
export function describeError(err) {
  if (!(err instanceof ApiError)) return 'Something went wrong. Check your connection and try again.';
  if (BY_CODE[err.code]) return BY_CODE[err.code];
  if (err.status === 401) return 'Please sign in again.';
  if (err.status === 403) return "You're not allowed to do this.";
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

// `next` must be on the allow-list (SEC-AUTH-11); anything else is dropped.
const withNext = (base, next) => {
  const ok = safeNext(next);
  return ok ? `${base}&next=${encodeURIComponent(ok)}` : base;
};
export function signInUrl(next = currentPath()) {
  return withNext('/auth/?mode=signin', next);
}

export function mfaUrl(next = currentPath()) {
  return withNext('/auth/?mode=mfa', next);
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
    if (err.status === 401) location.replace(signInUrl());
    else if (err.status === 403 && err.code === 'mfa_required') location.replace(mfaUrl());
  }
  throw err;
}

/** JSON convenience wrapper around apiFetch. */
export async function api(path, opts = {}) {
  const res = await apiFetch(path, opts);
  return res.status === 204 ? null : res.json();
}
