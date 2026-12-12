Source: https://code.claude.com/docs/en/skills
Read on: 2026-12-12 (first ~100k of ~112k characters read; the detailed subagent-preloading section at the end was not read)

Source: https://agentskills.io/specification
Read from: https://raw.githubusercontent.com/agentskills/agentskills/main/docs/specification.mdx
Read on: 2026-12-12

# Skills: Claude Code behaviour and the open Agent Skills spec

## Answer first
- A skill is a folder with `SKILL.md`. Front matter is read **only if the opening `---` is on line 1**. Unknown fields are ignored silently.
- `description` decides when Claude loads the skill. Put the key use case first: **`description` + `when_to_use` are cut at 1,536 characters** in the listing (Claude Code). The open spec caps `description` at **1,024** characters; staying ≤ 1,024 keeps a skill portable.
- In a normal session only descriptions are always in context; the body loads when invoked. **For subagents with `skills:`, the full body is injected at startup**, so every line costs tokens on every run of that agent.
- Keep `SKILL.md` **under 500 lines**; move detail to sibling files linked one level deep.

## Claude Code front matter (all optional; `description` recommended)
| Field | Effect |
|---|---|
| `name` | Command name; defaults to the folder name. The folder name also invokes it. |
| `description`, `when_to_use` | Matching text; combined cap 1,536 chars |
| `disable-model-invocation: true` | Claude won't load it automatically, its description leaves context, **and it can't be preloaded into subagents** |
| `user-invocable: false` | Hidden from `/` menu; Claude can still load it |
| `allowed-tools` / `disallowed-tools` | Tools pre-approved / removed while active |
| `model`, `effort` | Per-turn overrides when run via `/name` |
| `context: fork` + `agent` | Run the skill as a forked subagent task (needs an explicit task, not just guidelines) |
| `paths` | Globs that activate the skill |
| `hooks`, `shell`, `arguments`, `argument-hint` | Hooks, `!` command shell, `$name` arguments |
| `metadata`, `license`, `compatibility` | Spec fields; accepted, not acted on |

Outside Claude Code (claude.ai upload, Skills API) only `name`, `description`, `license`, `compatibility`, `metadata`, `allowed-tools` are allowed; other keys are a **hard error**. Our skills are Claude Code only, but a Console that sends skills to the API would hit this.

## Agent Skills spec (portable rules)
- `name`: 1–64 chars, lowercase `a-z0-9` and hyphens, no leading/trailing or double hyphen, **must match the folder name**.
- `description`: 1–1024 chars; say what it does *and* when to use it, with keywords. Good: "Extracts text and tables from PDF files… Use when working with PDF documents…". Poor: "Helps with PDFs."
- Optional folders: `scripts/`, `references/`, `assets/`.
- Progressive disclosure: metadata (~100 tokens) at startup; instructions (< 5,000 tokens recommended) on activation; resources on demand.
- Validate with `skills-ref validate ./my-skill` (reference library in the spec repo). [verify: not installed or run here]

## Writing guidance (Claude Code page)
- Create a skill when you keep pasting the same instructions, or a CLAUDE.md section has become a procedure.
- "State what to do rather than narrating how or why." Invoked content stays in context across turns.
- After auto-compaction, invoked skills are re-attached keeping the first 5,000 tokens each (25,000 total), so put critical rules at the top.
- Evaluate with a baseline: run realistic prompts in fresh sessions with and without the skill.

## Implications for us
- Our 49 skills are preloaded via `skills:` lists, so **none may set `disable-model-invocation: true`**; the validator warns if one does.
- Keep folder name = `name` (or omit `name`). Validator enforces it.
- Target: short imperative bullets, critical rules first, links to `docs/NN-*.md` for detail (see [example 02](../examples/02-model-agent-and-skill/)).
