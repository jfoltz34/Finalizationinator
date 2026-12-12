// GET /api/audit?limit=50&before=<cursor> (console) — docs/13 v2 §4.12, docs/07 SEC-AUD-04. Owner: C1.
// Keys are ${ctx}:audit/<13-digit inverted ms>-<requestId>, so ascending key order is newest first. The cursor is
// the last returned event id; the next page holds the keys after it. Only this deploy context's prefix is read.
import type { Config, Context } from "@netlify/functions";
import { HttpError } from "./_lib/auth.mts";
import { consoleGate, errorResponse, json, requestIdOf } from "./_lib/http.mts";
import { ctxKey, stateStore } from "./_lib/blobs.mts";

const ROUTE = "/api/audit";
const CURSOR_RE = /^audit\/\d{13}-[A-Za-z0-9_-]{1,140}$/;

export default async (req: Request, context: Context): Promise<Response> => {
  const requestId = requestIdOf(context);
  try {
    await consoleGate(req, context, { route: ROUTE, methods: ["GET"], kind: "read" });
    const q = new URL(req.url).searchParams;
    const rawLimit = q.get("limit");
    const limit = rawLimit === null ? 50 : /^\d{1,3}$/.test(rawLimit) ? Number(rawLimit) : NaN;
    if (!Number.isInteger(limit) || limit < 1 || limit > 200) throw new HttpError(400, "invalid_request");
    const before = q.get("before");
    if (before !== null && !CURSOR_RE.test(before)) throw new HttpError(400, "invalid_request");

    const store = stateStore("audit");
    const prefix = ctxKey("audit/");
    const ctxPrefix = prefix.slice(0, prefix.length - "audit/".length);
    const { blobs } = await store.list({ prefix });
    const keys = blobs.map((b) => b.key).sort(); // [verify] list order; sorting makes it explicit
    const from = before === null ? 0 : keys.findIndex((k) => k > ctxPrefix + before);
    const page = from < 0 ? [] : keys.slice(from, from + limit);
    const events = [];
    for (const k of page) {
      const e = await store.get(k, { type: "json" });
      if (e) events.push(e);
    }
    const more = from >= 0 && from + limit < keys.length;
    const nextCursor = more && page.length ? page[page.length - 1].slice(ctxPrefix.length) : null;
    return json({ events, nextCursor }, requestId);
  } catch (err) {
    return errorResponse(err, requestId);
  }
};

export const config: Config = { path: "/api/audit" };
