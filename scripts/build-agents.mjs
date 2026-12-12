#!/usr/bin/env node
// Builds netlify/functions/_generated/agents.json (gitignored) from .claude/agents/*.md.
// Baseline L-3, docs/06 §1, docs/13 §4.3. For each agent:
//   - front matter: name, description, model, personality, color, skills (YAML)
//   - prompt = agent body + the body of every listed .claude/skills/<s>/SKILL.md (as Claude Code preloads them)
//     + the agent's knowledge folder knowledge/<name>/ as text (.md always, .json <= 50 KB; no code, lockfiles,
//       images or binaries), capped at 200 KB of knowledge per agent (truncated with a notice).
// The prompt stays server-side: agents-list.mts never returns it. Fails the build on an unknown model alias,
// a bad name, a missing skill or a duplicate agent. Logs per-agent sizes (bytes, ~tokens). No secrets are read.
import { readdirSync, readFileSync, statSync, lstatSync, existsSync, mkdirSync, writeFileSync, renameSync } from "node:fs";
import { join, relative, resolve, extname, basename, sep } from "node:path";
import { parse as parseYaml } from "yaml";
import { MODEL_IDS, isModelAlias } from "../netlify/functions/_lib/models.mts";

const root = resolve(import.meta.dirname, "..");
export const KNOWLEDGE_CAP_BYTES = 200 * 1024;   // per agent (L-3)
export const JSON_MAX_BYTES = 50 * 1024;          // per .json knowledge file (L-3)
const NAME_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;       // docs/13 §2.7
const SKIP_DIRS = new Set(["node_modules", ".git", ".netlify", "dist"]);
const SKIP_FILES = new Set(["package.json", "package-lock.json", "npm-shrinkwrap.json", "yarn.lock", "pnpm-lock.yaml"]);

const fail = (msg) => { throw new Error(`[build-agents] ${msg}`); };
const bytes = (s) => Buffer.byteLength(s, "utf8");

/** Splits "---\n<yaml>\n---\n<body>". Returns { data, body }. */
export function splitFrontMatter(text, file) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
  if (!m) fail(`${file}: missing YAML front matter`);
  let data;
  try { data = parseYaml(m[1]) ?? {}; } catch (e) { fail(`${file}: front matter is not valid YAML (${e.message.split("\n")[0]})`); }
  if (typeof data !== "object" || Array.isArray(data)) fail(`${file}: front matter must be a mapping`);
  return { data, body: m[2].replace(/^\s+/, "").replace(/\s+$/, "") + "\n" };
}

const str = (v) => (typeof v === "string" && v.trim() ? v.trim() : null);

function* walk(dir) {
  for (const e of readdirSync(dir).sort()) {
    const p = join(dir, e);
    const st = lstatSync(p); // R3 finding 7: never follow a symlink out of the knowledge folder
    if (st.isSymbolicLink()) continue;
    if (st.isDirectory()) { if (!SKIP_DIRS.has(e)) yield* walk(p); }
    else if (st.isFile()) yield p;
  }
}

/** Knowledge files that L-3 allows, README.md first, then by path. */
export function knowledgeCandidates(dir) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const p of walk(dir)) {
    const name = basename(p);
    const ext = extname(p).toLowerCase();
    if (SKIP_FILES.has(name)) continue;
    const size = lstatSync(p).size;
    if (ext === ".md") out.push({ p, size });
    else if (ext === ".json" && size <= JSON_MAX_BYTES) out.push({ p, size });
    // everything else (.mjs/.js code, .sse fixtures, images, binaries) is excluded
  }
  const isRootReadme = (p) => relative(dir, p).toLowerCase() === "readme.md";
  return out.sort((a, b) => (isRootReadme(b.p) - isRootReadme(a.p)) || (a.p < b.p ? -1 : a.p > b.p ? 1 : 0));
}

/** Cuts a UTF-8 string to at most n bytes without splitting a character. */
function cutUtf8(s, n) {
  const buf = Buffer.from(s, "utf8");
  if (buf.length <= n) return s;
  let end = n;
  while (end > 0 && (buf[end] & 0xc0) === 0x80) end--; // back off continuation bytes
  return buf.subarray(0, end).toString("utf8");
}

/** Reads the knowledge folder under the cap. Returns { text, files, totalBytes, truncated }. */
export function buildKnowledge(dir, cap = KNOWLEDGE_CAP_BYTES) {
  const files = [];
  const parts = [];
  let used = 0;
  let truncated = false;
  for (const { p } of knowledgeCandidates(dir)) {
    const rel = relative(root, p).split(sep).join("/");
    const raw = readFileSync(p, "utf8");
    if (raw.includes("\u0000")) continue; // not text
    const size = bytes(raw);
    if (!truncated && used + size <= cap) {
      parts.push(`<knowledge-file path="${rel}">\n${raw.replace(/\s+$/, "")}\n</knowledge-file>`);
      files.push({ path: rel, bytes: size, status: "included" });
      used += size;
      continue;
    }
    if (!truncated) {
      const room = cap - used;
      const kept = cutUtf8(raw, room);
      if (kept.length) {
        parts.push(`<knowledge-file path="${rel}">\n${kept}\n[Truncated at the 200 KB knowledge cap: ${bytes(kept)} of ${size} bytes included. Read the rest with read_repo_file.]\n</knowledge-file>`);
        used += bytes(kept);
      }
      truncated = true;
    }
    files.push({ path: rel, bytes: size, status: "truncated" });
  }
  const notice = truncated ? "\n[Some knowledge files were cut or left out at the 200 KB cap; the list above shows which.]" : "";
  return { text: parts.join("\n\n") + notice, files, totalBytes: used, truncated };
}

export function buildAgent(file, { rootDir = root } = {}) {
  const rel = relative(rootDir, file);
  const { data, body } = splitFrontMatter(readFileSync(file, "utf8"), rel);
  const name = str(data.name);
  if (!name || !NAME_RE.test(name) || name.length > 64) fail(`${rel}: name must match ${NAME_RE} (<= 64 chars)`);
  if (name !== basename(file, ".md")) fail(`${rel}: name "${name}" must equal the file name`);
  const description = str(data.description);
  if (!description) fail(`${rel}: description is required`);
  if (!isModelAlias(data.model)) fail(`${rel}: model "${data.model}" is not one of ${Object.keys(MODEL_IDS).join(", ")} (L-4)`);
  const skills = data.skills == null ? [] : data.skills;
  if (!Array.isArray(skills) || skills.some((s) => typeof s !== "string" || !NAME_RE.test(s))) fail(`${rel}: skills must be a list of skill names`);

  const skillParts = [];
  let skillBytes = 0;
  for (const s of skills) {
    const sp = join(rootDir, ".claude", "skills", s, "SKILL.md");
    if (!existsSync(sp)) fail(`${rel}: skill "${s}" has no .claude/skills/${s}/SKILL.md`);
    const { body: sBody } = splitFrontMatter(readFileSync(sp, "utf8"), relative(rootDir, sp));
    skillParts.push(`<skill name="${s}">\n${sBody.trimEnd()}\n</skill>`);
    skillBytes += bytes(sBody);
  }
  const knowledge = buildKnowledge(join(rootDir, "knowledge", name));

  const prompt = [
    body.trimEnd(),
    skills.length ? `# Preloaded skills (your playbooks)\n\n${skillParts.join("\n\n")}` : "",
    knowledge.files.length
      ? `# Your knowledge folder (knowledge/${name}/)\nReference notes from the official documentation; prefer them over memory.\n\n${knowledge.text}`
      : `# Your knowledge folder\nThere is no knowledge/${name}/ folder yet. Rely on the project docs and mark unconfirmed facts [verify].`,
  ].filter(Boolean).join("\n\n") + "\n";

  return {
    name,
    description,
    model: data.model,
    modelId: MODEL_IDS[data.model],
    personality: str(data.personality) ?? description,
    color: str(data.color),
    skills,
    knowledge: { files: knowledge.files, totalBytes: knowledge.totalBytes, capBytes: KNOWLEDGE_CAP_BYTES, truncated: knowledge.truncated },
    prompt,
    sizes: { bodyBytes: bytes(body), skillBytes, knowledgeBytes: knowledge.totalBytes, promptBytes: bytes(prompt) },
  };
}

export function buildAll({ rootDir = root } = {}) {
  const dir = join(rootDir, ".claude", "agents");
  if (!existsSync(dir)) fail(".claude/agents/ not found");
  const files = readdirSync(dir).filter((f) => f.endsWith(".md")).sort().map((f) => join(dir, f));
  if (!files.length) fail("no agent files in .claude/agents/");
  const agents = files.map((f) => buildAgent(f, { rootDir })).sort((a, b) => (a.name < b.name ? -1 : 1));
  const seen = new Set();
  for (const a of agents) { if (seen.has(a.name)) fail(`duplicate agent name ${a.name}`); seen.add(a.name); }
  return { schemaVersion: 1, agents };
}

function main() {
  const out = resolve(root, process.env.AGENTS_JSON_OUT ?? "netlify/functions/_generated/agents.json");
  if (!out.startsWith(root + sep)) fail("AGENTS_JSON_OUT must stay inside the repo");
  const bundle = buildAll();
  mkdirSync(resolve(out, ".."), { recursive: true });
  const tmp = `${out}.tmp`;
  writeFileSync(tmp, JSON.stringify(bundle) + "\n");
  renameSync(tmp, out);
  const kb = (n) => (n / 1024).toFixed(1).padStart(6);
  console.log(`[build-agents] ${bundle.agents.length} agents -> ${relative(root, out)} (${kb(statSync(out).size)} KB)`);
  console.log("[build-agents]   agent                            model   body KB skills KB know KB prompt KB ~tokens knowledge");
  for (const a of bundle.agents) {
    const s = a.sizes;
    const k = a.knowledge;
    console.log(`[build-agents]   ${a.name.padEnd(32)} ${a.model.padEnd(6)} ${kb(s.bodyBytes)}  ${kb(s.skillBytes)}  ${kb(s.knowledgeBytes)}  ${kb(s.promptBytes)} ${String(Math.ceil(s.promptBytes / 4)).padStart(7)} ${k.files.length} files${k.truncated ? " TRUNCATED" : ""}`);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try { main(); } catch (e) { console.error(e.message); process.exit(1); }
}
