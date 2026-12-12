Source: https://cheatsheetseries.owasp.org/cheatsheets/Path_Traversal_Prevention_Cheat_Sheet.html
Read from: https://raw.githubusercontent.com/OWASP/CheatSheetSeries/master/cheatsheets/Path_Traversal_Prevention_Cheat_Sheet.md
Source: https://cheatsheetseries.owasp.org/cheatsheets/Input_Validation_Cheat_Sheet.html
Read from: https://raw.githubusercontent.com/OWASP/CheatSheetSeries/master/cheatsheets/Input_Validation_Cheat_Sheet.md
Source: https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html
Read from: https://raw.githubusercontent.com/OWASP/CheatSheetSeries/master/cheatsheets/File_Upload_Cheat_Sheet.md
Read on: 2026-12-12

# Path allow-list and proposal validation

Applies to [docs/07](../../../docs/07-agent-console-security.md) section 4, skills `path-allowlist-validation`, `change-review-approval`. Worked code: [examples/02-path-allowlist](../examples/02-path-allowlist/).

## Answer first
Our "paths" are not filesystem paths: they are entries in a Git tree sent to GitHub. There is no base directory to `resolve()` against, so the OWASP containment check becomes: **accept only already-canonical relative paths** (reject, never clean), then deny-list, then allow-list. Run it at proposal **and** at approve, on the stored proposal, server-side.

## Rules from the cheat sheets, applied
| OWASP says | We do |
|-----------|-------|
| Best defence: don't put user input in paths; map IDs to paths (Path Traversal CS) | Not possible for repo edits, so use a strict allowlist of path *shapes* |
| Restrict to a simple character allowlist; it is "an extra layer, not a replacement" for containment | `^[A-Za-z0-9._/-]+$` (ASCII only). With no `..`/`.` segments and no leading `/`, the string *is* its canonical form, which is our containment check |
| Decode completely once, then validate; never decode again after the check | We never decode. `%` is outside the charset, so `%2e%2e` is rejected, not decoded |
| Don't strip `../`; filters miss `\`, leave residue, miss encoded forms, miss absolute paths | Reject outright: `.`/`..` segments, `\`, leading `/`, empty segments (`//`) |
| Windows forms: `\` separator, drive letters, `:` streams (`::$DATA`), trailing dot/space, case-insensitive names, `\\?\` | `:` and `\` and space fail the charset; trailing `.` rejected; **deny-list matched case-insensitively** (`.GitHub/…`, `NETLIFY.TOML`, `public/SW.js`) because devs may check out on macOS/Windows |
| Symbolic links defeat lexical checks | Tree entries must be mode `100644`; reject `120000` (symlink), `160000` (submodule), `100755`, `040000` |
| Leading `-` breaks shell tools (File Upload CS) | Rejected per segment |
| Length limits before regex; whole-value match (Input Validation CS) | path ≤ 200 chars; regex anchored `^…$` |
| Reject values containing CR, LF or NUL; don't strip | charset rejects them |
| Apply size limits before parsing; parse with a maintained parser, then schema-validate | ≤ 10 files, ≤ 200 KB each, ≤ 500 KB total; `JSON.parse`, then JSON Schema for rule packs |
| Don't log rejected input verbatim (log injection) | audit logs record the reason and a truncated path only |
| Unicode: agree on encoding, reject malformed | content must decode as strict UTF-8 (`TextDecoder` `fatal: true`), no NUL |

**Deny wins over allow.** Deletions (`sha: null`) go through the same path checks.

## Deny-list gaps found (proposals for the policy owner)
1. `public/_headers`, `public/_redirects`: Netlify config files in the publish dir **[verify]**. Could weaken CSP or proxy `/api/*` elsewhere.
2. **Service-worker bypass**: `public/sw.js` is denied, but an agent could add `public/sw2.js` and change the `navigator.serviceWorker.register(...)` call in `src/**`. The red-flag scan must catch `serviceWorker.register` and `importScripts`, and any such proposal needs security-expert review. A stronger fix: deny `**/*sw*.js` under `public/`, or keep registration code in a denied file.
3. Nested `package.json` (`src/package.json`) can change module type or add scripts for tooling that walks up directories: deny `**/package.json`.
4. `**/.git` segments: GitHub likely rejects them anyway **[verify]**; deny costs nothing.
5. Case-only duplicates in one proposal (`docs/A.md` + `docs/a.md`): reject; they collide on case-insensitive checkouts.

## Approve-time binding (ties to change-review-approval)
- `contentHash = sha256(canonical JSON of [{path, mode, content}] sorted by path)`, computed **server-side** from the stored proposal. Approve must send the same hash; the server recomputes and compares.
- Re-run `checkProposal` and the red-flag scan at approve time; a policy change between proposal and approve must apply.
- See doc 06 for replay protection (single-use approvals).

## Tests (example 02, 52 cases)
`../x`, `docs/../netlify.toml`, `%2e%2e/x`, `docs%2f..%2fnetlify.toml`, `src/a\..\b`, `/etc/passwd`, `//docs/a.md`, `docs//a.md`, NUL, CRLF, `C:/x`, `::$DATA`, fullwidth letters, trailing dot, leading dash, `.github/workflows/a.yml`, `.GitHub/…`, `.claude/…`, `netlify.toml`, `NETLIFY.TOML`, `netlify/functions/…`, `scripts/…`, `package.json`, `src/package.json`, `public/sw.js`, `public/SW.js`, `public/_headers`, `public/_redirects`, `.env*`, `*.pem`, `*.key`, `.git/config`, paths outside the allow-list, symlink/submodule/exec modes, oversize, invalid JSON, binary, case duplicates, deleting a denied path.
