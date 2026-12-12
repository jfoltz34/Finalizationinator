// Shared HTTP plumbing for /api/* functions (docs/13 v2 §2). Owner: agent-console-engineer.
// - requestId (§2.1) and the SEC-HDR-03 headers on every response: Cache-Control no-store,
//   X-Content-Type-Options nosniff, an explicit Content-Type, X-Request-Id. Never Access-Control-Allow-*.
// - consoleGate(): §2.3 steps 1-6 for console routes (method, POST checks, config, authfail, auth, rate limit)
// - a capped JSON body reader and SSE framing (§4.4)
// Error bodies come only from toResponse() in auth.mts (§2.4). Env reads go through config.mts (SEC-ENV-02).
import { HttpError, requireConsole, toResponse, type AuthUser, type Role } from "./auth.mts";
import { deployContext, loadAuthConfig, readEnv } from "./config.mts";
import { checkAuthFail, enforce, noteAuthFail, type Kind } from "./ratelimit.mts";
import { tryAudit } from "./audit.mts";

export const STD_HEADERS: Readonly<Record<string, string>> = Object.freeze({
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
});

export interface FnContext { requestId?: string; ip?: string; params?: Record<string, string> }

export function requestIdOf(context: FnContext | undefined): string {
  const id = context?.requestId;
  return typeof id === "string" && /^[A-Za-z0-9_-]{1,100}$/.test(id) ? id : crypto.randomUUID();
}

/** Adds the SEC-HDR-03 headers and X-Request-Id to any Response, keeping its own headers and body. */
export function withStdHeaders(res: Response, requestId: string): Response {
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(STD_HEADERS)) headers.set(k, v);
  headers.set("X-Request-Id", requestId);
  if (!headers.has("Content-Type")) headers.set("Content-Type", "application/json; charset=utf-8");
  for (const k of [...headers.keys()]) if (k.toLowerCase().startsWith("access-control-allow-")) headers.delete(k);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

export function json(body: unknown, requestId: string, status = 200): Response {
  return withStdHeaders(new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8" } }), requestId);
}

/** The §2.4 error body via auth.mts toResponse(), plus the standard headers. */
export function errorResponse(err: unknown, requestId: string): Response {
  return withStdHeaders(toResponse(err, requestId), requestId);
}

export function requireMethod(req: Request, ...allowed: string[]): void {
  if (!allowed.includes(req.method)) throw new HttpError(405, "method_not_allowed", { Allow: allowed.join(", ") });
}

/**
 * §2.5 (Rowan decision, C1): production → origin of SITE_URL, a fixed value the owner sets in the Netlify UI to the
 * primary URL (`URL` may be build-time only [verify]); missing or unparsable in production → null, and the caller
 * answers 503 config_error. Elsewhere → origin of DEPLOY_PRIME_URL, then URL; http://localhost:8888 only in "dev".
 */
export function expectedOrigin(): string | null {
  const origin = (u: string | undefined) => { if (!u) return null; try { return new URL(u).origin; } catch { return null; } };
  const ctx = deployContext(); // B2's reader: a missing CONTEXT on Netlify counts as production (R3 finding 5)
  if (ctx === "production") return origin(readEnv("SITE_URL"));
  return origin(readEnv("DEPLOY_PRIME_URL")) ?? origin(readEnv("URL")) ?? (ctx === "dev" ? "http://localhost:8888" : null);
}

/** §2.3 step 2 (SEC-WEB-02): Content-Type first (415), then Sec-Fetch-Site and Origin (403 forbidden_origin). */
export function requireJsonPost(req: Request): void {
  const ct = (req.headers.get("content-type") ?? "").toLowerCase();
  if (!ct.startsWith("application/json")) throw new HttpError(415, "unsupported_media_type");
  const sfs = req.headers.get("sec-fetch-site");
  if (sfs !== null && sfs !== "same-origin") throw new HttpError(403, "forbidden_origin");
  const origin = req.headers.get("origin");
  const expected = expectedOrigin();
  if (!expected && deployContext() === "production") throw new HttpError(503, "config_error"); // SITE_URL unset
  if (!origin || origin === "null" || !expected || origin !== expected) throw new HttpError(403, "forbidden_origin");
}

/** Reads at most capBytes (413 beyond), strict UTF-8, then JSON.parse (400 invalid_json). */
export async function readJson(req: Request, capBytes: number): Promise<unknown> {
  const declared = Number(req.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > capBytes) throw new HttpError(413, "payload_too_large");
  if (!req.body) throw new HttpError(400, "invalid_json");
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > capBytes) { await reader.cancel().catch(() => {}); throw new HttpError(413, "payload_too_large"); }
    chunks.push(value);
  }
  let text: string;
  try { text = new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)); }
  catch { throw new HttpError(400, "invalid_json"); }
  try { return JSON.parse(text); } catch { throw new HttpError(400, "invalid_json"); }
}

export interface ConsoleCaller {
  requestId: string;
  user: AuthUser;
  role: Role;
  breakGlass: boolean;
  actor: { userId: string; role: Role; aal: string };
}

/**
 * docs/13 v2 §2.3 steps 1-6 for a console route:
 *   method → POST checks → config (503 config_error) → per-IP authfail (429) → requireConsole (401/403, audited
 *   as auth_denied; a 401 also counts toward authfail) → per-user rate limit (429).
 * Throws HttpError; the caller turns it into errorResponse().
 */
export async function consoleGate(
  req: Request,
  context: FnContext | undefined,
  opts: { route: string; methods: string[]; kind: Kind },
): Promise<ConsoleCaller> {
  const requestId = requestIdOf(context);
  requireMethod(req, ...opts.methods);
  if (req.method === "POST") requireJsonPost(req);
  const cfg = loadAuthConfig();
  if (!cfg.ok) {
    await tryAudit({ type: cfg.problem === "forbidden_env_present" ? "forbidden_env_present" : "config_error", requestId, route: opts.route, outcome: "error", code: "config_error", data: { problem: cfg.problem } });
    throw new HttpError(503, "config_error");
  }
  const ip = context?.ip;
  await checkAuthFail(ip, requestId, opts.route);
  let auth: Awaited<ReturnType<typeof requireConsole>>;
  try {
    auth = await requireConsole(req);
  } catch (err) {
    if (err instanceof HttpError && (err.status === 401 || err.status === 403)) {
      await noteAuthFail(ip, err); // D25: 401s except reason "expired"
      await tryAudit({ type: "auth_denied", requestId, route: opts.route, outcome: "denied", code: err.code, ip });
    }
    throw err;
  }
  const actor = { userId: auth.user.userId, role: auth.role, aal: auth.user.aal };
  await enforce(opts.kind, actor, requestId, opts.route);
  return { requestId, user: auth.user, role: auth.role, breakGlass: auth.breakGlass, actor };
}

export const AGENT_NAME_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** One SSE event: "event: <type>\ndata: <one line of JSON>\n\n" (§4.4). JSON.stringify never emits raw newlines. */
export function sseEvent(type: string, data: unknown): string {
  return `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
}

export const SSE_HEADERS: Readonly<Record<string, string>> = Object.freeze({
  "Content-Type": "text/event-stream; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "X-Accel-Buffering": "no",
});

// ---------------------------------------------------------------------------------------------
// Overall request deadline (R4 finding 1, Rowan decision): one platform limit, read once per call.
// FUNCTION_TIME_LIMIT_MS defaults to 26000 [verify the Free-plan synchronous limit; @netlify/functions says 30 s,
// older notes 10 s or 26 s]. Each request takes t0 at handler entry and stops its upstream work at
// LIMIT − SAFETY − elapsed, never less than 1 s.
// ---------------------------------------------------------------------------------------------
export const DEFAULT_FUNCTION_TIME_LIMIT_MS = 26_000;
export const SAFETY_MS = 1_500;

export function functionTimeLimitMs(): number {
  const n = Number(readEnv("FUNCTION_TIME_LIMIT_MS"));
  return Number.isInteger(n) && n >= 2_000 && n <= 900_000 ? n : DEFAULT_FUNCTION_TIME_LIMIT_MS;
}

/** Milliseconds left for upstream work in a request that started at t0 (Date.now() at handler entry). */
export function remainingMs(t0: number, now = Date.now()): number {
  return Math.max(1_000, functionTimeLimitMs() - SAFETY_MS - (now - t0));
}

/** Q-6: milliseconds left before the platform's hard limit, minus 500 ms for the final writes; may be ≤ 0. Used
 *  only for the one recovery read after a PATCH timeout, which runs after the deadline signal may have fired. */
export const FINAL_WRITES_MS = 500;
export function hardRemainingMs(t0: number, now = Date.now()): number {
  return functionTimeLimitMs() - FINAL_WRITES_MS - (now - t0);
}

/** AbortSignal for the rest of the request; `cap` lowers it further (e.g. a job step's own budget). */
export function deadlineSignal(t0: number, cap = Infinity): AbortSignal {
  return AbortSignal.timeout(Math.min(cap, remainingMs(t0)));
}
