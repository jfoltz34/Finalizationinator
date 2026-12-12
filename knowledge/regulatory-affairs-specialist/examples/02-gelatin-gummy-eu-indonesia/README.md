# Example 02: worked assessment of a bovine-gelatin gummy (TiO₂-free) for the EU and Indonesia

**Goal:** the assessment the specialist hands the QA lead: issue → markets → document or reformulation → source, with every point that hasn't been checked against an official source marked **[verify]**.

> **Status of evidence (2026-12-12):** no EU, Indonesian or FDA page could be loaded in this session (see the folder README "Gaps"). **Every regulatory point below is [verify].** The points come from the lead's research summary `docs/01` and the team skills `eu-supplement-law` and `dosage-form-compliance`. The links are the canonical pages the QA lead should open. Research, not legal advice.

Product: [`product.json`](product.json). Vitamin C 80 mg + zinc 5 mg per 2 gummies; bovine hide gelatin (not halal-certified); colours black carrot concentrate + E160a; no E171; glazing E903.

## Issues
| # | Issue | Markets | Action / document | Source to check |
|---|-------|---------|-------------------|-----------------|
| 1 | **Bovine gelatin, not halal-certified.** Indonesia is phasing in mandatory halal certification. Animal-derived gelatin without a halal certificate is the main blocker. **[verify scope and deadline for supplements]** | ID | Either a halal certificate covering gelatin + finished product from a body recognised in Indonesia, **or reformulate with pectin**. Pectin also removes issues 2 and 3. | https://bpjph.halal.go.id/ · docs/01 §5 |
| 2 | **Animal-origin controls on gelatin** in a food supplement entering the EU (composite-product / official-certificate rules) **[verify whether a supplement with gelatin needs a health certificate or private attestation, and at which border control post]** | EU | Confirm with the EU importer; prepare supplier documents for gelatin origin and the approved source establishment. | Regs (EU) 2019/625, 2021/630, 2022/2292 on https://eur-lex.europa.eu/ · skill `eu-supplement-law` §9 |
| 3 | **BSE/TSE**: bovine raw material | EU, ID | BSE/TSE statement from the gelatin supplier (species, tissue, country of origin). | docs/01 §1 #10 **[verify each market's wording]** |
| 4 | **Colours.** No E171 (good: the EU no longer permits it **[verify, Reg. (EU) 2022/63]**). E160a is an additive with conditions of use in category 17 **[verify]**. Black carrot concentrate must qualify as a colouring food, not an extract-colour (E163) **[verify]**. No "warning colours" (E102/104/110/122/124/129) are present, so no extra warning applies. | EU, ID | Spec sheet with E-numbers; E171-free statement; supplier statement for the colouring-food status. ID: check each additive against BPOM's list **[verify]**. | https://eur-lex.europa.eu/eli/reg/2008/1333/oj · https://www.pom.go.id/ |
| 5 | **Vitamin and mineral forms and amounts.** Ascorbic acid and zinc citrate must be permitted forms **[verify, Dir. 2002/46/EC Annex II]**. Maximum levels are national in the EU **[verify for the member state of first sale]**. | EU, ID | Per-country amount check; adjust the dose if a national maximum is lower. | https://eur-lex.europa.eu/eli/dir/2002/46/oj |
| 6 | **Claims.** "Supports immune health" is a US structure/function claim. It does not carry over. EU: only authorised claims (vitamin C and zinc have authorised immune-function claims **[verify exact wording in the EU Register]**). ID: BPOM-approved claims only **[verify]**. | EU, ID | New label claims from the destination lists; remove the US asterisk/DSHEA disclaimer. | https://food.ec.europa.eu/ (EU Register of claims) |
| 7 | **Labelling.** EU: "food supplement", daily portion, do-not-exceed, not a substitute for a varied diet, keep out of reach of young children, % NRV, EU operator address, member-state language(s) **[verify]**. ID: Indonesian label, BPOM registration number, halal logo if certified **[verify]**. | EU, ID | Destination label artwork; strong child-safety wording (candy-like form). | skill `eu-supplement-law` §6 · https://www.pom.go.id/ |
| 8 | **Pre-market steps.** EU: notification to the competent authority in most member states before first sale **[verify per state]**. ID: BPOM registration (ML number) via the Indonesian importer **[verify]**. | EU, ID | Importer files; we supply the dossier (spec, CoA, GMP, CFS, label). | docs/01 §4–5 |
| 9 | **Stability.** Gummies lose vitamin C faster. Overage and real-time data support the label claim through shelf life (and the high heat and humidity of Indonesian distribution). | EU, ID | Stability summary; overage justification. | skill `dosage-form-compliance` (internal practice, not a regulation) |
| 10 | **Contaminants.** EU limits for Pb/Cd/Hg in food supplements **[verify, Reg. (EU) 2023/915]**. Not a botanical, so the PAH/EtO points mostly don't apply; confirm the colour supplier's EtO status **[verify]**. | EU | CoA with heavy metals. | https://eur-lex.europa.eu/eli/reg/2023/915/oj |

## Required documents (summary)
Standard pack (docs/01 §1): spec sheet, lot CoA, GMP certificate, FDA facility registration no., certificate of free sale (FDA CECATS or FDACS) with apostille or legalization **[verify per country]**, certificate of origin, commercial invoice/packing list/EEI.
Plus: BSE/TSE statement, E171-free statement, colouring-food statement (EU), gelatin origin/attestation (EU, **[verify]**), halal certificate (ID) or the pectin reformulation, destination labels, stability summary.
Indonesia's full checklist: [example 03](../03-document-pack-indonesia/checklist.md).

## Recommendation to the QA lead
Reformulating to **pectin** removes issues 1–3 for both markets and the halal blocker for future Malaysia/Gulf packs. Check it against stability (pectin gummies behave differently with heat). Decision for the lead and product development, not for this assessment.

## Why it's good
Lists issue → markets → action → source, as skill `dosage-form-compliance` requires. It keeps "we know" apart from "we think": with no official page loaded, every legal point is [verify], and it names the page to check. It separates regulation from internal QA practice (row 9).

Not runnable: an analysis document. `product.json` is valid JSON (checked with `node -e "JSON.parse(require('fs').readFileSync('product.json'))"`).
