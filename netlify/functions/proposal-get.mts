// GET /api/proposals/:id (console) — docs/13 v2 §4.8. Owner: C1.
// Returns the server-made diff, never the full new contents (SEC-AI-04). `allowed` is checkPath recomputed on every
// GET, `executable` is isExecutablePath, `redFlags` are allowlist.mts codes, `stepUpRequired` is always true (D8).
import type { Config, Context } from "@netlify/functions";
import { HttpError } from "./_lib/auth.mts";
import { consoleGate, errorResponse, json, requestIdOf } from "./_lib/http.mts";
import { checkPath, isExecutablePath } from "./_lib/allowlist.mts";
import { isDiffTruncated, loadProposal, PRP_ID_RE, type Proposal } from "./_lib/proposals.mts";
import { commitUrl } from "./_lib/github.mts";

const ROUTE = "/api/proposals/:id";

export function proposalView(p: Proposal) {
  const diffs = new Map(p.diff.map((d) => [d.path, d]));
  return {
    id: p.id, agent: p.agent, source: p.source, jobId: p.jobId, repo: p.repo, branch: p.branch, baseCommit: p.baseCommit,
    message: p.message, rationale: p.rationale, status: p.status, contentHash: p.contentHash,
    createdAt: p.createdAt, expiresAt: p.expiresAt, createdBy: p.createdBy,
    executable: p.changes.some((c) => isExecutablePath(c.path)),
    stepUpRequired: true,
    truncated: isDiffTruncated(p), // D27: true → Approve answers 422 diff_truncated; the UI disables Approve
    redFlags: p.redFlags,
    files: p.changes.map((c) => {
      const d = diffs.get(c.path);
      return {
        path: c.path, action: c.action, bytes: c.bytes, allowed: checkPath(c.path).ok, executable: isExecutablePath(c.path),
        diff: { unified: d?.unified ?? "", added: d?.added ?? 0, removed: d?.removed ?? 0, truncated: d?.truncated ?? false },
      };
    }),
    approvedBy: p.approvedBy, commitSha: p.commitSha, commitUrl: p.commitSha ? commitUrl(p.repo, p.commitSha) : null,
    rejectedBy: p.rejectedBy, rejectReason: p.rejectReason,
  };
}

export default async (req: Request, context: Context): Promise<Response> => {
  const requestId = requestIdOf(context);
  try {
    await consoleGate(req, context, { route: ROUTE, methods: ["GET"], kind: "read" });
    const id = context?.params?.id ?? "";
    if (!PRP_ID_RE.test(id)) throw new HttpError(404, "proposal_not_found");
    const loaded = await loadProposal(id);
    if (!loaded) throw new HttpError(404, "proposal_not_found");
    return json({ proposal: proposalView(loaded.p) }, requestId);
  } catch (err) {
    return errorResponse(err, requestId);
  }
};

export const config: Config = { path: "/api/proposals/:id" };
