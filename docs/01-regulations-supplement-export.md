# 01 — Regulations: exporting dietary supplements (gummies, capsules) from Tampa, FL to Europe and Asia

> **Audience:** the QA/regulatory agents and the people who review their output.
> **Status:** research summary compiled 2026-12-11. **Not legal advice.** Regulations change often
> (Japan and Vietnam both changed their rules in 2024–2026). Every rule the app shows must carry a
> **source link** and a **"last verified" date**, and a QA person signs off before a document pack is released.
> Items marked **[verify]** are ones where this summary is uncertain or the rule is moving.

## 1. What the app produces

For each **product × destination country**, the app compiles a *standard export documentation pack*:

| # | Document | Who issues it | Notes |
|---|----------|---------------|-------|
| 1 | Product specification sheet | Manufacturer QA | Formula per serving, % composition, ingredient sources, E-/INS numbers for additives, dosage form (gummy, hard capsule, softgel) |
| 2 | Certificate of Analysis (per lot) | Manufacturer QA / contract lab | Assay of label claims, micro (TAMC, yeast & mould, *E. coli*, *Salmonella*, *S. aureus*), heavy metals (Pb, Cd, Hg, As), residual solvents; pesticides and ethylene oxide when botanicals are present (EU) |
| 3 | GMP evidence | Third-party auditor | 21 CFR 111 compliance; third-party GMP certificate (e.g. NSF/ANSI 455-2, NPA). Vietnam and several others require a GMP certificate for "health supplements". |
| 4 | FDA Food Facility Registration number | FDA (21 CFR 1, subpart H) | Biennial renewal (Oct–Dec of even years) |
| 5 | Certificate of Free Sale (CFS) | FDA Human Foods Program export certificates (CECATS) **or** Florida Dept. of Agriculture & Consumer Services (FDACS) | Many Asian regulators require a CFS, often legalized (see #7) |
| 6 | Certificate of Origin | Chamber of commerce (e.g. Greater Tampa Chamber) | Needed for preferential tariff claims and by some importers |
| 7 | Apostille / consular legalization | Florida Dept. of State (apostille); destination embassy (legalization) | Apostille for Hague Convention countries (EU, Japan, Korea, China since Nov 2023, India…); **consular legalization** for non-members (e.g. Vietnam, Thailand, Malaysia **[verify each]**) |
| 8 | Label artwork in destination language + claims dossier | Regulatory | Destination rules, not 21 CFR 101.36 Supplement Facts |
| 9 | Stability / shelf-life justification | QA | Gummies degrade faster (overages, water activity) |
| 10 | Statements | QA | Allergen, BSE/TSE (bovine gelatin), halal/kosher, non-GMO, non-irradiation, nanomaterial, gluten, vegan/vegetarian, ethylene-oxide-free, TiO₂-free |
| 11 | Shipping documents | Logistics | Commercial invoice with HS code, packing list, EEI filing in AESDirect (required when a Schedule B line is > US$2,500 or a license is needed), Incoterms |
| 12 | Country-specific registrations | Importer / regulator | e.g. China GACC overseas manufacturer registration number, Korea foreign facility registration, Malaysia MAL number, Thailand FDA number |

## 2. United States (exporter side) — the parts the app pulls from the eCFR API

| Topic | Citation | Why it matters for export |
|-------|----------|---------------------------|
| Exporting food | FD&C Act §801(e)(1) | Product made for export may follow the importing country's specs if it meets the foreign buyer's specs, doesn't conflict with that country's laws, is labeled for export and isn't sold in the US |
| cGMP for supplements | 21 CFR part 111 | Basis for the GMP certificate, CoA, batch records |
| Supplement Facts | 21 CFR 101.36 | US label; foreign labels replace it |
| Structure/function claims | 21 CFR 101.93 | **Not valid abroad**; the EU, China, Japan, Korea all use their own claim lists |
| New dietary ingredients | 21 CFR 190.6 | Domestic; useful for ingredient dossiers |
| Facility registration | 21 CFR 1.225–1.235 | Registration number goes in many dossiers |
| Preventive controls | 21 CFR part 117 | Supplement makers mostly exempt when compliant with part 111 (117.5(e)) |
| Recalls / adverse events | openFDA `food/enforcement`, `food/event` (CAERS) | QA risk review of ingredients and of the company's own record |

Tariff classification: finished supplements usually classify in **HS heading 2106 (2106.90, "food preparations not elsewhere specified")**. Single vitamins may fall in 2936; products presented with therapeutic dosing can be pushed by some customs authorities into chapter 30 (3004). Empty capsules are 9602. The **first six digits (HS-6) are shared worldwide**; digits 7–10 differ (US HTS for imports, US **Schedule B** for exports, EU CN-8/TARIC, Japan 9-digit, China 10-digit). The app should look up HTS through the HTS API, show the HS-6, and tell the user that the destination's own tariff decides **[verify per shipment]**.

## 3. Dosage-form issues that cut across all markets

**Gummies**
- Gelatin (bovine/porcine) vs pectin: halal (Indonesia, Malaysia, Gulf), BSE/TSE statements, EU animal-origin import controls (§4.8).
- Colours: EU requires the warning *"may have an adverse effect on activity and attention in children"* for E102, E104, E110, E122, E124, E129 (Reg. 1333/2008 Annex V). Several US-permitted colours are not permitted in the EU or Japan.
- Sweeteners/polyols: EU "with sweetener(s)" statement; "excessive consumption may produce laxative effects" when polyols > 10 %.
- Child appeal: candy-like supplements attract scrutiny on "keep out of reach of children" and on marketing to children (Korea, EU states) **[verify]**.
- Stability: overages and water activity; justify shelf life with real-time data.

**Capsules (hard gelatin, HPMC, softgel)**
- **Titanium dioxide (E171) is banned as a food additive in the EU since 2022 (Reg. (EU) 2022/63)**, including capsule shells. It is still allowed in the US. This is a common rejection reason for US-made capsules.
- Capsule shell colourants and processing aids must be on the destination's additive list.
- Animal-origin capsule shells trigger the same gelatin issues as gummies.

## 4. Europe

### 4.1 European Union (27 member states; EEA follows most of these rules)
| Area | Legal basis | Key points |
|------|-------------|------------|
| Definition & labeling of food supplements | Directive 2002/46/EC (national transposition) | Product named "food supplement"; names of nutrient/substance categories; recommended daily portion; warning not to exceed it; "should not be used as a substitute for a varied diet"; "store out of reach of young children"; vitamins/minerals in amounts and % NRV |
| Permitted vitamin/mineral forms | Dir. 2002/46/EC Annex II; Reg. 1170/2009 | Only listed forms; **max levels are not harmonized**, so each member state sets its own (e.g. Germany BfR, France, Italy, Belgium) |
| Other substances | Reg. (EC) 1925/2006 Annex III | Prohibited/restricted: yohimbe, monacolins from red yeast rice (< 3 mg, Reg. 2022/860), green tea catechins/EGCG (Reg. 2022/2340), hydroxyanthracene derivatives (Reg. 2021/468) |
| Food information | Reg. (EU) 1169/2011 | Official language(s) of each member state; allergens emphasised; net quantity; date of minimum durability; lot (Dir. 2011/91/EU); **name and address of an EU-based food business operator** |
| Claims | Reg. (EC) 1924/2006 + EU Register of claims | Only authorised claims, exact wording conditions; botanical claims are "on hold" (national tolerance varies); US structure/function claims are not allowed as written |
| Novel foods | Reg. (EU) 2015/2283 | Ingredients without significant EU consumption before 15 May 1997 need authorisation (Union list, Reg. 2017/2470). CBD and many new botanicals/extracts fall here |
| Additives | Reg. (EC) 1333/2008 (food category 17 = food supplements) | E171 banned; specific colour/sweetener limits for supplements; chewable supplements have their own conditions |
| Contaminants | Reg. (EU) 2023/915 | Food supplements: Pb 3.0 mg/kg, Cd 1.0 mg/kg (3.0 for seaweed-based), Hg 0.10 mg/kg; PAH limits for supplements with botanicals/propolis/royal jelly/spirulina **[verify current figures]** |
| Pesticide MRLs | Reg. (EC) 396/2005 | Includes ethylene oxide (EU has rejected US botanicals over EtO) |
| Flavourings, contact materials | Reg. 1334/2008; Reg. 1935/2004 and 10/2011 | Bottles, desiccants |
| Market notification | Dir. 2002/46/EC Art. 10, national law | Most member states require notifying the competent authority before first sale, e.g. **Italy — Ministero della Salute** (notification + fee; Italian botanicals list, DM 10 Aug 2018), **Belgium — FPS Public Health** (plant list), **France — DGAL/DGCCRF (Téléicare)**, **Germany — BVL**, **Spain — AESAN**, **Ireland — FSAI**. The EU importer usually notifies. |

### 4.2 EU import controls for animal-origin ingredients (gelatin gummies & capsules)
- Official controls framework: Reg. (EU) 2017/625. **Composite products** (plant + processed animal products such as gelatin, collagen, fish oil, chondroitin, glucosamine): Del. Reg. (EU) 2019/625 and 2022/2292, Del. Reg. (EU) 2021/630 (some shelf-stable composites, including certain **food supplements packaged for the final consumer**, are exempt from border control post checks), and Impl. Reg. (EU) 2020/2235 (private attestation model).
- Gelatin and collagen must come from an establishment and country listed for export to the EU; bovine material brings TSE requirements.
- **[verify]** whether a given gummy/capsule needs a health certificate, a private attestation, or neither: this depends on % of animal product and processing. The EU importer's customs broker and border control post must confirm before first shipment.

### 4.3 Outside the EU
- **United Kingdom (GB):** Food Supplements (England) Regulations 2003 and devolved equivalents; GB Nutrition & Health Claims Register; UK address for the responsible FBO; Northern Ireland follows EU rules under the Windsor Framework. Regulators: FSA / FSS, DHSC for claims.
- **Switzerland:** FSVO Ordinance on Food Supplements (VNem); German/French/Italian labeling.
- **Norway / Iceland (EEA):** EU food law applies; Norway (Mattilsynet) has its own vitamin/mineral maximums.

## 5. Asia (Ministry of Health or equivalent regulator)

| Country | Regulator | Category & route | Key documentation |
|---------|-----------|------------------|-------------------|
| **China** | SAMR (registration/filing); GACC (import, facility registration); NHC (standards) | "Health food" (保健食品): **registration** ("blue hat") or **filing (备案)** for vitamin/mineral products using catalogue ingredients and forms. Alternative: **cross-border e-commerce (CBEC)** positive list, without blue hat, for limited channels | **GACC overseas manufacturer registration (Decree 248, CIFER)**; for health foods it must be recommended by the competent authority (FDA). Chinese labels (GB 7718, GB 28050, GB 16740); additives GB 2760; contaminants GB 2762. CFS + apostille. |
| **Japan** | **MHLW** (Food Sanitation Act, import notification at quarantine stations); **Consumer Affairs Agency (CAA)** (labeling, claims) | Supplements are ordinary foods unless they are FOSHU (CAA approval), **Foods with Function Claims (FFC)** (notification to CAA before sale), or Foods with Nutrient Function Claims (self-declared, specified nutrients). After the 2024 *beni-koji* incident, FFC supplements must meet **GMP** and report health harms **[verify current dates]** | Import notification; Japan's **additive positive list** (many US colours/additives not allowed); the PMD Act "exclusively drug" ingredient list and the ban on medicinal claims; Japanese labels (Food Labeling Act) |
| **South Korea** | **MFDS** | **Health Functional Food (HFF)** under the HFF Act: functional ingredients from the HFF Code or individually approved; otherwise sold as general food without function claims | **Foreign food facility registration** before import (Special Act on Imported Food Safety Management); importer business registration; import declaration and inspection; Korean label; HFF advertising self-review |
| **Taiwan** | **TFDA (Ministry of Health and Welfare)** | "Health food" permit (Health Food Control Act) for claims; otherwise general food. Capsule/tablet-form foods have specific labeling rules | Border inspection (FDA import inspection); Chinese (traditional) labels; ingredient allowed lists |
| **Singapore** | **HSA** (health supplements); **SFA** (if food) | No pre-market approval for health supplements, but HSA guidelines on heavy-metal limits, prohibited substances, microbial limits; no medicinal claims | Importer responsibility; product classification (food vs health supplement) |
| **Malaysia** | **NPRA (Ministry of Health)** | **Health supplements must be registered (MAL number)**; food–drug interface products need classification | Registration dossier (GMP, CoA, CFS, labels); halal certification strongly expected for gelatin |
| **Thailand** | **Thai FDA (Ministry of Public Health)** | Dietary supplement product registration/notification; importer must hold a food import license | 13-digit FDA number on label; Thai labels; CFS (legalized **[verify]**); GMP |
| **Vietnam** | **Ministry of Health – Vietnam Food Administration** | Health supplements require **product declaration registration** (Decree 15/2018/ND-CP and its successors **[verify — reforms in 2025–2026]**); advertising content must be confirmed | **GMP certificate required for health supplements**; CFS **with consular legalization** (Vietnam is not an Apostille member **[verify]**) |
| **Philippines** | **FDA Philippines (Dept. of Health)** | Food supplement **Certificate of Product Registration (CPR)**; importer License to Operate | Mandatory statement *"No approved therapeutic claims"* |
| **Indonesia** | **BPOM** | Health supplement registration (ML number for imports) | **Mandatory halal certification** under Law 33/2014 is being phased in; supplements with animal gelatin are directly affected **[verify deadline]** |
| **India** | **FSSAI (Ministry of Health & Family Welfare)** | FSS (Health Supplements, Nutraceuticals, …) Regulations 2022 | Importer licence; FICS import clearance; label rules incl. "NOT FOR MEDICINAL USE"; ingredient lists by schedule |
| **Hong Kong** | Centre for Food Safety (FEHD); Department of Health | Supplements are generally food; Chinese medicine products under the Chinese Medicine Ordinance | Undesirable Medical Advertisements Ordinance limits claims |

West Asia / Gulf (SFDA Saudi Arabia, UAE MoIAT/ADAFSA, etc.) is **out of scope for v1** but has strict halal and registration rules; add later as rule packs.

## 6. How this becomes data in the app

Store each country's rules as a versioned **rule pack** in the repo, e.g. `data/rules/eu.json`, `data/rules/jp.json`:

```json
{
  "country": "JP",
  "regulators": [{"name": "Ministry of Health, Labour and Welfare", "url": "https://www.mhlw.go.jp/"}],
  "last_verified": "2026-12-11",
  "verified_by": null,
  "requirements": [
    {
      "id": "jp-additives-positive-list",
      "applies_to": ["gummy", "capsule", "softgel"],
      "text": "All additives must be on Japan's designated additive list.",
      "documents": ["spec-sheet", "additive-statement"],
      "source": "https://www.mhlw.go.jp/...",
      "confidence": "needs-verification"
    }
  ]
}
```

- The UI always shows `source`, `last_verified` and a "needs verification" badge until a QA person signs off.
- Agents may **propose** rule-pack edits (they are on the path allow-list, see [07](07-agent-console-security.md)); a human approves them.
- US citations are fetched live from the eCFR API so they are always current; foreign rules can't be fetched from those APIs and must be curated.
