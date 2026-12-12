// Manual agentic loop for the Agent Console (Messages API + tools), Free-plan friendly.
// Read-only tools run freely; propose_change only WRITES A PROPOSAL to a store (Blobs in prod).
// Nothing here can touch GitHub: Approve is a separate, human-gated function.
import Anthropic from "@anthropic-ai/sdk";

export const MODEL = "claude-opus-5-5"; // one alias->ID map lives in scripts/build-agents.mjs in the real repo

export function makeTools({ files, proposals }) {
  const defs = [
    {
      name: "read_file",
      description:
        "Reads one UTF-8 text file from the repository snapshot and returns its content. Use it to look at rule packs or docs before proposing a change. " +
        "Only paths on the read allow-list work; returns an error for anything else. Does not list directories and never returns more than 200 KB.",
      input_schema: { type: "object", properties: { path: { type: "string", description: "Repo-relative path, e.g. data/rules/jp.json" } }, required: ["path"], additionalProperties: false },
    },
    {
      name: "propose_change",
      description:
        "Records a PROPOSED change for a human to review. It does not modify the repository. Use it once you have the final file content. " +
        "Provide a one-paragraph rationale and at most 10 files, each with a repo-relative path and the full new content.",
      input_schema: {
        type: "object",
        properties: {
          rationale: { type: "string", description: "Why this change, in one paragraph." },
          files: { type: "array", maxItems: 10, items: { type: "object", properties: { path: { type: "string" }, content: { type: "string" } }, required: ["path", "content"], additionalProperties: false } },
        },
        required: ["rationale", "files"],
        additionalProperties: false,
      },
    },
  ];
  const handlers = {
    async read_file({ path }) {
      if (typeof path !== "string" || !/^[A-Za-z0-9._/-]+$/.test(path) || path.includes("..")) throw new ToolError(`Invalid path: ${JSON.stringify(path)}. Use a repo-relative path like data/rules/jp.json.`);
      if (!(path in files)) throw new ToolError(`File not found: ${path}. Check the path; directories cannot be read.`);
      return files[path];
    },
    async propose_change({ rationale, files: changes }) {
      if (typeof rationale !== "string" || !Array.isArray(changes) || changes.length === 0 || changes.length > 10) throw new ToolError("propose_change needs a rationale and 1-10 files.");
      const id = `prop-${proposals.size + 1}`;
      proposals.set(id, { id, rationale, files: changes, status: "pending" }); // status stays pending until a human approves
      return `Proposal ${id} recorded. A human must approve it; nothing has been committed.`;
    },
  };
  return { defs, handlers };
}

export class ToolError extends Error {}

/**
 * Runs the loop until end_turn (or a guard trips). Returns { stop, messages, usage, steps }.
 * Guards: maxSteps, refusal, truncated tool_use (max_tokens), pause_turn (continue as documented).
 */
export async function runAgent({ client, system, userText, tools, maxSteps = 8, maxTokens = 2048 }) {
  const messages = [{ role: "user", content: userText }];
  const usage = { input_tokens: 0, output_tokens: 0 };
  for (let step = 1; step <= maxSteps; step++) {
    const res = await client.messages.create({
      model: MODEL, max_tokens: maxTokens, system, tools: tools.defs, messages,
      tool_choice: { type: "auto" }, // forced any/tool is a 400 on newer models
    });
    usage.input_tokens += res.usage.input_tokens;
    usage.output_tokens += res.usage.output_tokens;
    // Append assistant content UNCHANGED (required for tool_use ids; also preserves thinking blocks).
    messages.push({ role: "assistant", content: res.content });

    switch (res.stop_reason) {
      case "end_turn":
      case "stop_sequence":
        return { stop: res.stop_reason, messages, usage, steps: step };
      case "refusal":
        return { stop: "refusal", details: res.stop_details ?? null, messages, usage, steps: step };
      case "max_tokens":
        // A cut-off tool_use block has incomplete input: do not run it.
        return { stop: "max_tokens", truncatedToolUse: res.content.at(-1)?.type === "tool_use", messages, usage, steps: step };
      case "pause_turn":
        continue; // server-tool loop paused: resend with no new user message
      case "tool_use": {
        const calls = res.content.filter((b) => b.type === "tool_use");
        // Parallel calls: run concurrently, return ALL results in ONE user message, tool_result blocks first.
        const results = await Promise.all(calls.map((c) => runOne(tools.handlers, c)));
        messages.push({ role: "user", content: results });
        continue;
      }
      default:
        return { stop: `unexpected:${res.stop_reason}`, messages, usage, steps: step };
    }
  }
  return { stop: "max_steps", messages, usage, steps: maxSteps };
}

async function runOne(handlers, call) {
  const h = handlers[call.name];
  if (!h) return { type: "tool_result", tool_use_id: call.id, content: `Unknown tool: ${call.name}`, is_error: true };
  try {
    const out = await h(call.input);
    return { type: "tool_result", tool_use_id: call.id, content: String(out) };
  } catch (e) {
    // Instructive message for the model; never leak stack traces or secrets.
    const content = e instanceof ToolError ? e.message : "Tool failed internally. Try a different approach or tell the user.";
    return { type: "tool_result", tool_use_id: call.id, content, is_error: true };
  }
}

export function makeClient(baseURL, opts = {}) {
  return new Anthropic({ apiKey: "sk-ant-DUMMY-not-a-real-key", baseURL, ...opts });
}
