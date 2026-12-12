Source: https://docs.netlify.com/configure-builds/file-based-configuration/ (NOT reachable; shape below is derived from Netlify's open-source parser/validator packages instead)
Read from: npm tarballs https://registry.npmjs.org/@netlify/config/-/config-25.9.0.tgz (`lib/validate/validations.js`, `lib/functions_config.js`, `lib/context.js`, README), https://registry.npmjs.org/@netlify/headers-parser/-/headers-parser-10.1.1.tgz, https://registry.npmjs.org/@netlify/redirect-parser/-/redirect-parser-16.1.1.tgz; README of https://github.com/netlify/build (raw.githubusercontent.com/netlify/build/main/packages/config/README.md)
Read on: 2026-12-12

# netlify.toml: what the platform's own parser accepts

These packages are what Netlify Build and the CLI use to load `netlify.toml`, so they show the accepted keys exactly. They do not say which keys are plan-gated or what limits apply. Narrative docs stay a gap.

## Where it lives
Repository root or the site `base` directory (search order in `@netlify/config` README: base dir, repository root, cwd, parents). `_headers` and `_redirects` files in the publish dir are also read and merged with the toml rules.

## Sections and keys confirmed in the validators
```toml
[build]            # command, publish, base, functions, ignore, edge_functions
[build.environment]  # plain env vars for builds (no secrets here)
[functions]        # defaults for all functions
  node_bundler = "esbuild"          # allowed: esbuild | nft | zisi | none
  included_files = ["data/**"]      # globs shipped with every function
  # also: external_node_modules, ignored_node_modules, directory, region, memory, vcpu, schedule, generator, deno_import_map
[functions."job-step"]             # per-function override, key = function name (wildcard "*" = all)
  included_files = ["generated/agents.json"]
[[redirects]]      # from, to, status, force, query, conditions, headers, signed, rate_limit
[[headers]]        # for, [headers.values] (string values)
[context.production]            # per-context overrides, also [context.deploy-preview], [context.branch-deploy], [context."branch-name"]
```
- `functions.*` property names confirmed: `external_node_modules`, `ignored_node_modules`, `included_files`, `node_bundler`, `directory` (main `[functions]` table only), `memory`, `vcpu`, `region`, `schedule`, `generator`, `deno_import_map`. A property whose value is not a table is treated as applying to all functions.
- `[context.X]`: matches the deploy context (`CONTEXT`, default `production`) and the branch name; an exact key wins, and a key ending `*` is a prefix match (`feat/*`). Matching blocks are merged over the base config. This is the toml way to give previews different build settings. (Env var values per context are a separate UI/CLI feature, see 05.)

## Headers (`@netlify/headers-parser`)
- Each rule needs `for` (string path pattern); a rule with no `values` or empty values is dropped silently.
- Path patterns: `:name` matches one path segment; a standalone `*` matches the rest (optional); `*` inside a segment matches anything; match is case-insensitive and tolerates a trailing slash.
- Multiple rules can match one URL; for repeated header names the line parser joins values with `, `. **Precedence between several matching rules when the same header is set twice is [verify]** on docs.netlify.com; avoid by keeping each header in one rule.

## Redirects (`@netlify/redirect-parser`)
- `from` is required. `to` may be omitted only for a forward rule: `from` ends in `/*` and `status` is 2xx (then `to` defaults to `/:splat`).
- `status` must parse as an integer (a trailing `!` is accepted and stripped); `force` defaults to `false`.
- `from` must not start with `/.netlify`. A 200 rewrite to a full URL is treated as a proxy.
- `rate_limit` is passed through on a redirect rule (undocumented here; plan availability **[verify]**).

## Why a test beats eyeballing
Example 03 loads `netlify.toml` with `smol-toml`, then feeds `headers` and `redirects` to the official parsers and asserts the normalized result and the security baseline (CSP present, no `unsafe-inline`, `sw.js` no-cache, manifest MIME). A typo such as a missing `from` fails the test instead of silently dropping a rule on deploy.
