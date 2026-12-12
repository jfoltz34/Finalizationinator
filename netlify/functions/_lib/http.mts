// Shared HTTP plumbing for /api/* functions (docs/13 §2). Owner: agent-console-engineer.
// - requestId (§2.1), standard headers on every response (SEC-HDR-03: Cache-Control no-store,
//   X-Content-Type-Options nosniff, explicit Content-Type, X-Request-Id)
// - method / Origin / Content-Type checks (§2.3, §2.5)
// - capped JSON body reader (§2.3 step 5)
// - SSE framing for the chat stream (§4.4)
// Error bodies come only from toResponse() in auth.mts (§2.4); this file never builds its own.
import { HttpError, toResponse } from "./auth.mts";

export const STD_HEADERS = Object.freeze({
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
});

type Ctx = { requestId?: string; ip?: string; params?: Record<string, string> } | undefined;

export function requestIdOf(context: Ctx): string {
  const id = context?.requestId;
  return typeof id === "string" && /^[A-Za-z0-9_-]{1,100}$/.test(id) ? id : crypto.randomUUID();
}

/** Adds the SEC-HDR-03 headers (and X-Request-Id) to any Response without dropping its own. */
export function withStdHeaders(res: Response, requestId: string): Response {
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(STD_HEADERS)) headers.set(k, v);
  headers.set("X-Request-Id", requestId);
  if (!headers.has("Content-Type")) headers.set("Content-Type", "application/json; charset=utf-8");
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

export function json(body: unknown, requestId: string, status = 200, extra: Record<string, string> = {}): Response {
  return withStdHeaders(
    new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8", ...extra } }),
    requestId,
  );
}

/** The §2.4 error body via auth.mts toResponse, plus our standard headers. */
export function errorResponse(err: unknown, requestId: string): Response {
  return withStdHeaders(toResponse(err, requestId), requestId);
}

export function requireMethod(req: Request, ...allowed: string[]): void {
  if (!allowed.includes(req.method)) throw new HttpError(405, "method_not_allowed", { Allow: allowed.join(", ") });
}

/** §2.5: URL always; outside production also DEPLOY_PRIME_URL and http://localhost:8888. */
export function allowedOrigins(env: Record<string, string | undefined> = process.env): Set<string> {
  const out = new Set<string>();
  const add = (u: string | undefined) => { if (!u) return; try { out.add(new URL(u).origin); } catch { /* ignore malformed */ } };
  add(env.URL);
  if (env.CONTEXT !== "production") {
    add(env.DEPLOY_PRIME_URL);
    out.add("http://localhost:8888");
  }
  return out;
}

/** §2.3 step 2 for POST: Origin (403 forbidden_origin) then Content-Type (415). */
export function requireJsonPost(req: Request): void {
  const origin = req.headers.get("origin");
  if (!origin || !allowedOrigins().has(origin)) throw new HttpError(403, "forbidden_origin");
  const ct = (req.headers.get("content-type") ?? "").toLowerCase();
  if (!ct.startsWith("application/json")) throw new HttpError(415, "unsupported_media_type");
}

/** Reads at most capBytes (413 beyond), then JSON.parse (400 invalid_json). Never trusts Content-Length alone. */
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

export const AGENT_NAME_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** One SSE event: "event: <type>\ndata: <one line of JSON>\n\n" (docs/13 §4.4). JSON.stringify never emits raw newlines. */
export function sseEvent(type: string, data: unknown): string {
  return `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
}

export const SSE_HEADERS = Object.freeze({
  "Content-Type": "text/event-stream; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "X-Accel-Buffering": "no",
});
