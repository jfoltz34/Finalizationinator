---
name: tariff-export-documents
description: 'Classify supplements for trade (HS-6, US HTS, Schedule B) and list export shipping documents: certificate of origin, apostille or legalization, EEI. Use when preparing a shipment''s paperwork or classification.'
---
# Tariff classification and export documents

- Finished supplements usually fall under **HS 2106.90**; single vitamins may be 2936; therapeutic presentations may be pushed to chapter 30 (3004); empty capsules 9602.
- **HS-6 is shared worldwide**; digits beyond differ: US HTS (imports), **US Schedule B (exports)**, EU CN-8/TARIC, Japan 9-digit, China 10-digit. Destination customs decide **[verify per shipment]**.
- Look up HTS lines with the HTS API; give the user HS-6 + the candidate national codes + a note to confirm with the broker.
- Shipping documents: commercial invoice (HS code, value, Incoterms), packing list, **EEI in AESDirect** when a Schedule B line exceeds US$2,500 or a licence is required, certificate of origin (chamber of commerce), certificate of free sale.
- **Apostille** (Florida Department of State) for Hague Convention countries (EU, Japan, Korea, China, India…); **consular legalization** for others (e.g. Vietnam) **[verify]**.
- USITC DataWeb export statistics give market context only, not compliance.
