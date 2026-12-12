// Build step: emit precompiled ESM validators so the browser (and cold starts)
// need no runtime schema compilation and no 'unsafe-eval' in CSP (Ajv standalone docs).
import { writeFileSync, mkdirSync } from "node:fs";
import standaloneCode from "ajv/dist/standalone/index.js";
import { makeAjv, schemas } from "./validate.mjs";

const ajv = makeAjv({ code: { source: true, esm: true } });
ajv.addSchema(schemas.rulePack, "rulePack");
ajv.addSchema(schemas.proposal, "proposal");
// Observed with ajv 8.20.0: even with code.esm the output still calls require() for
// Ajv runtime helpers and ajv-formats (Ajv docs: "standalone generated functions still
// [have] a dependency on the Ajv ... runtime"). A bundler (esbuild) removes this; without
// one, add a createRequire shim so the .mjs file loads in plain Node.
const shim = 'import { createRequire } from "node:module";\nconst require = createRequire(import.meta.url);\n';
const code = shim + standaloneCode(ajv, { rulePack: "rulePack", proposal: "proposal" });
mkdirSync(new URL("./dist/", import.meta.url), { recursive: true });
writeFileSync(new URL("./dist/validators.mjs", import.meta.url), code);
console.log(`wrote dist/validators.mjs (${code.length} bytes)`);
