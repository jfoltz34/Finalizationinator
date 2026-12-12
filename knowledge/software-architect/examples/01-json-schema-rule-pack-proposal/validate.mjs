// Runtime validators for the two record types (Node / Netlify Functions side).
// Draft 2020-12 needs the Ajv2020 class (ajv/dist/2020); formats come from ajv-formats.
import { readFileSync } from "node:fs";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";

const load = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));

export const schemas = {
  rulePack: load("./schemas/rule-pack.schema.json"),
  proposal: load("./schemas/proposal.schema.json"),
};

// Build options are shared with build-standalone.mjs so both paths behave the same.
export function makeAjv({ allErrors = false, code } = {}) {
  // strict: true is Ajv's default; stated here so nobody turns it off by accident.
  // allErrors stays false in production (Ajv security docs); tests may turn it on.
  const ajv = new Ajv2020({ strict: true, allErrors, code });
  addFormats(ajv, ["date", "date-time", "uri"]); // only the formats we use
  return ajv;
}

// Compile once at module scope (Ajv "compiling during initialization"),
// never inside the request handler.
const ajv = makeAjv();
const validateRulePackShape = ajv.compile(schemas.rulePack);
const validateProposalShape = ajv.compile(schemas.proposal);

// JSON Schema cannot say "requirements[].id is unique" (uniqueItems compares whole
// objects), so that rule lives in code, right after the schema check.
export function validateRulePack(data) {
  if (!validateRulePackShape(data)) return { ok: false, errors: validateRulePackShape.errors };
  const seen = new Set();
  for (const [i, r] of data.requirements.entries()) {
    if (seen.has(r.id)) {
      return { ok: false, errors: [{ instancePath: `/requirements/${i}/id`, keyword: "uniqueId", message: `duplicate requirement id ${r.id}` }] };
    }
    seen.add(r.id);
  }
  return { ok: true, errors: null };
}

export function validateProposal(data) {
  const ok = validateProposalShape(data);
  return { ok, errors: ok ? null : validateProposalShape.errors };
}
