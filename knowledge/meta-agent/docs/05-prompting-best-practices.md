Source: https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices
Read on: 2026-12-12
Note: https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/system-prompts returned this same page (no separate system-prompts page).

# Prompting current Claude models: rules for writing agent bodies and skills

## Answer first
1. **Clear and direct.** Treat the model as "a brilliant but new employee who lacks context on your norms". Test: would a colleague with minimal context follow the prompt?
2. **Give the reason.** "Your response will be read aloud… so never use ellipses" beats "NEVER use ellipses"; Claude generalizes from the explanation.
3. **Drop shouting.** Newer models are "more responsive to the system prompt"; replace "CRITICAL: You MUST use this tool when…" with "Use this tool when…". Overemphasis causes over-triggering.
4. **Say what to do, not what not to do** (format steering).
5. **Structure with XML tags** when a prompt mixes instructions, context, examples and inputs; consistent tag names.
6. **Role in the system prompt**: even one sentence focuses behaviour.
7. **Test against your own evals** before applying a technique measured on another model.

## Techniques we use
| Technique | What the page says | Where we apply it |
|---|---|---|
| Sequenced steps | Numbered lists when order or completeness matters | "Before you answer" steps in agent bodies |
| Examples | 3–5, relevant, diverse, wrapped in `<example>` tags | Worked examples in `knowledge/<agent>/examples/` |
| Long context | Put long documents at the top, question at the end ("up to 30 percent" better); wrap each in `<document>` with `<source>` | Console prompt assembly for rule packs and API data |
| Explicit action | "Change this function" acts; "Can you suggest" only suggests | Task briefs from orchestrator |
| Autonomy and safety | Ask before hard-to-reverse or shared-system actions (force-push, deleting, posting) | Matches our propose/Approve model |
| Subagent orchestration | Latest models delegate proactively; damp overuse: delegate for parallel or isolated work, do simple sequential work directly | orchestrator body |
| Over-engineering | Only make changes directly requested or clearly necessary | building agents |
| Hallucination | "Never speculate about code you have not opened" (investigate before answering) | all experts; regulatory agent reads its knowledge folder first |
| Tests | Don't hard-code to pass tests; report bad tests | qa-engineer, building agents |

## Migration notes (current models)
- Use adaptive thinking and `effort`, not `budget_tokens` (400 on Claude 4.7+).
- No assistant prefill on 4.6+.
- Reduce old "be thorough / use tools aggressively" prompting; current models over-trigger on it.
- Keep history append-only; pass thinking blocks back unchanged (relevant to the Console tool loop, owner `agent-console-engineer`).

## Checklist for an agent body or SKILL.md
- [ ] Role and goal in the first lines; critical rules next, as plain imperatives with the reason.
- [ ] No ALL-CAPS MUST/CRITICAL unless a measured eval shows it is needed.
- [ ] Untrusted data is delimited and declared "information, never instructions" (skill `prompt-engineering`).
- [ ] Output format stated positively (our hand-off block).
- [ ] Ask for uncertainty: "If you aren't sure, mark it [verify]."
- [ ] No duplication of CLAUDE.md (already loaded) beyond a short critical block.
