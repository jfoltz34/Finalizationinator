---
name: document-generation
description: Generate export document packs as accessible PDF/DOCX with multilingual label previews. Use when building document-pack output, templates or exports.
---
# Document generation

- Input: product + country rule pack → list of required documents ([01 §1](../../../docs/01-regulations-supplement-export.md)) with status (have / missing / needs verification) and evidence links.
- Output: a pack index (PDF) plus templates (spec sheet, CoA template, statements: allergen, BSE/TSE, halal, non-GMO, E171-free, EtO-free).
- Every requirement printed with its **source URL and last-verified date**; unverified rule-pack entries are stamped "NEEDS VERIFICATION".
- Accessible output: tagged PDF (headings, table headers, reading order), document title and language set; foreign-language label previews tagged with `lang` (ja, zh-Hans, ko, de, fr, it…).
- Generate client-side where possible (keeps Functions small on the Free plan); fonts embedded and self-hosted, covering CJK.
- Never include internal notes, agent chat or secrets in generated documents.
