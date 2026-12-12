// netlify/functions/job-step.mts  (modern function: default export (req, context) + config)
import type { Context, Config } from "@netlify/functions";

const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store", ...extra } });

export default async (req: Request, context: Context): Promise<Response> => {
  // Origin check on state-changing requests (same-origin only).
  const origin = req.headers.get("origin");
  if (origin !== null && origin !== context.url.origin) {
    return json({ error: "bad_origin", requestId: context.requestId }, 403);
  }
  if (!(req.headers.get("content-type") ?? "").startsWith("application/json")) {
    return json({ error: "json_required", requestId: context.requestId }, 415);
  }

  // Secret is read server-side only and is never echoed back.
  const hasKey = Netlify.env.has("ANTHROPIC_API_KEY");
  if (!hasKey) {
    return json({ error: "server_misconfigured", requestId: context.requestId }, 503);
  }

  const body = (await req.json().catch(() => null)) as { maxTokens?: number } | null;
  if (!body || typeof body.maxTokens !== "number" || body.maxTokens > 2000) {
    return json({ error: "bad_request", requestId: context.requestId }, 400);
  }

  return json({
    jobId: context.params.id,           // from config.path "/api/jobs/:id/step"
    deployContext: context.deploy.context,
    step: "accepted",
    requestId: context.requestId,
  });
};

export const config: Config = {
  path: "/api/jobs/:id/step",
  method: "POST",
};
