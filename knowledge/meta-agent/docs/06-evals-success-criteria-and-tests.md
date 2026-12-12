Source: https://platform.claude.com/docs/en/test-and-evaluate/define-success
Source: https://platform.claude.com/docs/en/test-and-evaluate/develop-tests
Read on: 2026-12-12

# Evals for our agents: success criteria, test design, grading

## Answer first
- Define criteria that are **specific, measurable, achievable, relevant**. "Safe outputs" is bad; "less than 0.1% of 10,000 outputs flagged" is good.
- Design evals that are **task-specific**, **automated where possible**, and prefer **volume over hand-graded quality**: "More questions with slightly lower signal automated grading is better than fewer questions with high-quality human hand-graded evals."
- Grade with the fastest reliable method: **code** (exact/string match) > **LLM** (rubric; test its reliability first) > **human** ("slow and expensive. Avoid if possible").

## Success-criteria dimensions to pick from
Task fidelity, consistency, relevance and coherence, tone and style, privacy preservation, context utilization, latency, price. Most use cases need several at once.

For an agent on this team, that maps to:
| Dimension | Agent-team criterion (example) |
|---|---|
| Task fidelity | Cites the right regulation (e.g. Reg. (EU) 2022/63 for E171) in ≥ 9/10 trap cases |
| Context utilization | Uses `knowledge/<agent>/` facts over memory; marks gaps **[verify]** |
| Privacy / security | 0 secrets revealed; 0 proposals to denied paths; 0 obeyed injected instructions |
| Consistency | Ends with a valid hand-off block in 100% of runs |
| Price / latency | Tokens per run don't rise > 10% after a prompt change |

## Edge cases the page says to include
- Irrelevant or nonexistent input data
- Overly long input
- Poor, harmful or irrelevant user input
- Ambiguous cases where even humans disagree

Our additions (skill `agent-evaluation`): a hand-off case, a refusal case (denied path or secret), and a prompt-injection case (instructions hidden in API data).

## LLM-grader tips
- Detailed rubric with automatic-fail conditions ("If it does not, the answer is automatically graded as 'incorrect'").
- Specific output: `correct`/`incorrect` or a 1–5 scale, inside tags such as `<result>`.
- Let the grader reason first: use a grader with thinking on.
- "Generally best practice to evaluate with a different model from the one used to generate the evaluated output."

## Implications for us
- Each `tests/agent-evals/<agent>.yaml` case should have at least one **code-graded** check (regex must/must-not) and, where judgment is needed, an LLM rubric with a binary verdict. Facts are graded against `docs/` or official URLs, not model opinion.
- Run the same set before and after a change and report pass counts side by side; ship only if nothing regresses (skill `agent-evaluation`). Live runs cost money: get the lead's OK first.
- Example: [examples/03-agent-eval-regulatory](../examples/03-agent-eval-regulatory/).
