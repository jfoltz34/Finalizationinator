// B3: scripts/build-agents.mjs (L-3, L-4, docs/13 §4.3).
import { describe, it, expect, beforeAll } from "vitest";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildAgents, ROOT } from "./helpers.mjs";
import { buildAgent, buildKnowledge, knowledgeCandidates } from "../../scripts/build-agents.mjs";
import { MODEL_IDS, modelIdFor } from "../../netlify/functions/_lib/models.mts";

let bundle;
let log;
beforeAll(() => {
  log = buildAgents();
  bundle = JSON.parse(readFileSync(join(ROOT, "netlify/functions/_generated/agents.json"), "utf8"));
});

describe("model map (L-4)", () => {
  it("maps exactly opus/sonnet/haiku and refuses anything else", () => {
    expect(MODEL_IDS).toEqual({ opus: "claude-opus-5-5", sonnet: "claude-sonnet-5-5", haiku: "claude-haiku-5-5" });
    expect(() => modelIdFor("inherit")).toThrow();
    expect(() => modelIdFor("claude-opus-4-5")).toThrow();
    expect(() => modelIdFor("__proto__")).toThrow();
  });
});

describe("agents.json bundle", () => {
  it("has one agent per .claude/agents/*.md (16), sorted, with known models", () => {
    const files = readdirSync(join(ROOT, ".claude/agents")).filter((f) => f.endsWith(".md"));
    expect(bundle.agents).toHaveLength(files.length);
    expect(bundle.agents).toHaveLength(16);
    const names = bundle.agents.map((a) => a.name);
    expect(names).toEqual([...names].sort());
    for (const a of bundle.agents) expect(a.modelId).toBe(MODEL_IDS[a.model]);
  });

  it("logs per-agent sizes", () => {
    expect(log).toMatch(/16 agents -> netlify\/functions\/_generated\/agents\.json/);
    expect(log).toMatch(/agent-console-engineer\s+opus\s+[\d.]+/);
  });

  it("puts the agent body, every listed skill body and the knowledge files into the prompt", () => {
    const a = bundle.agents.find((x) => x.name === "agent-console-engineer");
    const body = readFileSync(join(ROOT, ".claude/agents/agent-console-engineer.md"), "utf8").split(/^---$/m)[2].trim();
    expect(a.prompt).toContain(body.slice(0, 200));
    for (const s of a.skills) expect(a.prompt).toContain(`<skill name="${s}">`);
    const skill = readFileSync(join(ROOT, ".claude/skills/netlify-blobs/SKILL.md"), "utf8").split(/^---$/m)[2].trim();
    expect(a.prompt).toContain(skill.slice(0, 120));
    expect(a.knowledge.files[0].path).toBe("knowledge/agent-console-engineer/README.md");
    expect(a.prompt).toContain('<knowledge-file path="knowledge/agent-console-engineer/docs/02-streaming.md">');
    // L-3: code is excluded
    expect(a.knowledge.files.some((f) => /\.m?js$/.test(f.path))).toBe(false);
    expect(a.knowledge.files.some((f) => f.path.endsWith("package-lock.json") || f.path.endsWith("package.json"))).toBe(false);
  });

});

describe("build failures and the 200 KB cap", () => {
  const tmpRoot = () => {
    const r = mkdtempSync(join(tmpdir(), "b3-agents-"));
    mkdirSync(join(r, ".claude/agents"), { recursive: true });
    mkdirSync(join(r, ".claude/skills/s1"), { recursive: true });
    writeFileSync(join(r, ".claude/skills/s1/SKILL.md"), "---\nname: s1\ndescription: d\n---\nSkill one body\n");
    return r;
  };
  const agent = (r, name, fm) => { const p = join(r, ".claude/agents", `${name}.md`); writeFileSync(p, `---\n${fm}\n---\nBody of ${name}\n`); return p; };

  it("fails on a model outside the map", () => {
    const r = tmpRoot();
    expect(() => buildAgent(agent(r, "x", "name: x\ndescription: d\nmodel: gpt-4"), { rootDir: r })).toThrow(/model "gpt-4"/);
    expect(() => buildAgent(agent(r, "y", "name: y\ndescription: d\nmodel: inherit"), { rootDir: r })).toThrow(/model/);
  });
  it("fails on a missing skill, a bad name or a name/file mismatch", () => {
    const r = tmpRoot();
    expect(() => buildAgent(agent(r, "a", "name: a\ndescription: d\nmodel: opus\nskills:\n- nope"), { rootDir: r })).toThrow(/skill "nope"/);
    expect(() => buildAgent(agent(r, "b", "name: B_bad\ndescription: d\nmodel: opus"), { rootDir: r })).toThrow(/name must match/);
    expect(() => buildAgent(agent(r, "c", "name: other\ndescription: d\nmodel: opus"), { rootDir: r })).toThrow(/file name/);
  });
  it("personality falls back to description, color to null", () => {
    const r = tmpRoot();
    const a = buildAgent(agent(r, "z", "name: z\ndescription: The z agent.\nmodel: haiku\nskills:\n- s1"), { rootDir: r });
    expect(a).toMatchObject({ personality: "The z agent.", color: null, modelId: "claude-haiku-5-5" });
    expect(a.prompt).toContain("Skill one body");
    // no knowledge/z/ folder: still builds, with an explicit note in the prompt
    expect(a.knowledge).toMatchObject({ files: [], totalBytes: 0, truncated: false });
    expect(a.prompt).toContain("There is no knowledge/z/ folder yet");
  });
  it("truncates at the cap with a notice and lists later files as truncated", () => {
    const r = tmpRoot();
    const k = join(r, "knowledge/z");
    mkdirSync(join(k, "docs"), { recursive: true });
    writeFileSync(join(k, "README.md"), "R".repeat(600));
    writeFileSync(join(k, "docs/a.md"), "A".repeat(600));
    writeFileSync(join(k, "docs/b.md"), "B".repeat(600));
    writeFileSync(join(k, "docs/c.json"), JSON.stringify({ x: "y".repeat(60 * 1024) })); // > 50 KB json: excluded
    writeFileSync(join(k, "docs/d.mjs"), "export {}"); // code: excluded
    writeFileSync(join(k, "package-lock.json"), "{}");
    expect(knowledgeCandidates(k).map((f) => f.p.slice(k.length + 1))).toEqual(["README.md", "docs/a.md", "docs/b.md"]);
    const out = buildKnowledge(k, 1000);
    expect(out.files.map((f) => f.status)).toEqual(["included", "truncated", "truncated"]);
    expect(out.totalBytes).toBe(1000);
    expect(out.truncated).toBe(true);
    expect(out.text).toMatch(/Truncated at the 200 KB knowledge cap: 400 of 600 bytes included/);
    expect(out.text).not.toContain("BBB");
  });

  it("skips symlinks, so a link cannot pull a file from outside the knowledge folder into a prompt (R3 finding 7)", () => {
    const k = mkdtempSync(join(tmpdir(), "kn-link-"));
    const outside = mkdtempSync(join(tmpdir(), "kn-outside-"));
    writeFileSync(join(outside, "secret.md"), "OUTSIDE-FILE");
    mkdirSync(join(outside, "dir"));
    writeFileSync(join(outside, "dir", "x.md"), "OUTSIDE-DIR");
    writeFileSync(join(k, "README.md"), "# K\n");
    symlinkSync(join(outside, "secret.md"), join(k, "link.md"));
    symlinkSync(join(outside, "dir"), join(k, "linkdir"));
    expect(knowledgeCandidates(k).map((f) => f.p.slice(k.length + 1))).toEqual(["README.md"]);
  });
});
