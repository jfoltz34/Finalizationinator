Source: https://code.claude.com/docs/en/memory
Read on: 2026-12-12

# CLAUDE.md and memory: how project instructions reach agents

## Answer first
- CLAUDE.md is **context, not enforced configuration**. It is delivered as a user message after the system prompt; there's "no guarantee of strict compliance, especially for vague or conflicting instructions". Anything that must always happen belongs in a hook or permission rule.
- Subagents load the full CLAUDE.md hierarchy unless they set `omitClaudeMd` (see [01](01-subagents.md)). That is how our team rules (ADRs, secrets, allow-list) reach every expert.
- Target **under 200 lines per CLAUDE.md**. Imports (`@path`) organize but don't reduce context cost.

## Load order (broad to specific; later appears later in context)
1. Managed policy (`/etc/claude-code/CLAUDE.md` on Linux)
2. User `~/.claude/CLAUDE.md`
3. Project `./CLAUDE.md` or `./.claude/CLAUDE.md` (AGENTS.md can load instead or alongside)
4. Local `./CLAUDE.local.md` (gitignored)

Files above the working directory load at launch; files in subdirectories load on demand when Claude touches a file there.

## Imports and rules
- `@path/to/file` imports, relative to the importing file, recursive to **four hops**. Imports inside code spans/fences are skipped (write `` `@README.md` `` to mention without importing). External imports need a one-time approval.
- `.claude/rules/*.md` split instructions by topic; a `paths:` front-matter list scopes a rule to matching files so it loads only then. Rules without `paths` load at launch.
- For task procedures that don't need to be in context all the time, use skills instead of rules.

## Writing effective instructions
- Be specific and verifiable: "Run `npm test` before committing", not "Test your changes".
- Group under headers and bullets; dense paragraphs are followed less well.
- Remove contradictions: "if two instructions contradict each other, Claude may pick one arbitrarily". `/doctor prompt-audit` reports outdated or conflicting instructions.
- Debug with `/context all` (Memory files list) and the `InstructionsLoaded` hook.

## Auto memory
- First 200 lines or 25KB of `MEMORY.md` load at session start; keep one line per entry, detail in topic files. Over the limit, content past it is dropped on next load.

## Implications for us
- Our CLAUDE.md (50 lines on 2026-12-12) is within budget. Don't duplicate CLAUDE.md rules into every agent body; agents already get it. Restate only what a role must not miss (the "How this team works" block is a deliberate exception: it is short and critical).
- Keep agent rules and CLAUDE.md consistent; a conflict makes behaviour arbitrary.
