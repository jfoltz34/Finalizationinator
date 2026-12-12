---
name: label-claims-check
description: Check each label claim against one market's claim rules and give allowed / not allowed / needs-verification with a source. Use when reviewing supplement label claims for an export market.
---

# Label claims check

**Verdict per claim: `allowed`, `not-allowed` or `needs-verification`, each with a source. No source means `needs-verification`.**

1. List the claims exactly as printed. Don't reword them.
2. For each claim, find the matching rule in `data/rules/<country>.json` (`claims` section).
3. Known trap: US structure/function wording (21 CFR 101.93) is not valid abroad as written. EU claims must match the EU Register wording (Reg. (EC) 1924/2006). See [docs/01](../../../docs/01-regulations-supplement-export.md).
4. Output:

   | Claim | Verdict | Source | Note |
   |---|---|---|---|

5. End with "Regulatory research, not legal advice. QA lead sign-off required."
