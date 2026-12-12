// GET /api/agents (console) — docs/13 v2 §4.3.
// Lists every agent from the build-time bundle. NEVER returns the prompt (agent body, skills, knowledge text).
import type { Config, Context } from "@netlify/functions";
import bundle from "./_generated/agents.json" with { type: "json" };
import { consoleGate, errorResponse, json, requestIdOf } from "./_lib/http.mts";

type BundleAgent = (typeof bundle.agents)[number];

/** The public view: an explicit allow-list of fields, so a new server-only field can't leak by accident. */
export function publicAgent(a: BundleAgent) {
  return {
    name: a.name,
    description: a.description,
    model: a.model,
    modelId: a.modelId,
    personality: a.personality,
    color: a.color ?? null,
    skills: [...a.skills],
    knowledge: {
      files: a.knowledge.files.map((f) => ({ path: f.path, bytes: f.bytes, status: f.status })),
      totalBytes: a.knowledge.totalBytes,
      capBytes: a.knowledge.capBytes,
      truncated: a.knowledge.truncated,
    },
  };
}

const AGENTS = Object.freeze(bundle.agents.map(publicAgent));

export default async (req: Request, context: Context): Promise<Response> => {
  const requestId = requestIdOf(context);
  try {
    await consoleGate(req, context, { route: "/api/agents", methods: ["GET"], kind: "read" });
    return json({ agents: AGENTS }, requestId);
  } catch (err) {
    return errorResponse(err, requestId);
  }
};

export const config: Config = { path: "/api/agents" };
