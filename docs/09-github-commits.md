# 09 — Committing approved changes with the GitHub REST API (fine-grained PAT)

> Sources: GitHub REST docs "Repository contents", "Git database" (blobs, trees, commits, refs), "Managing your personal access tokens", "Rate limits".
> docs.github.com could not be fetched from the research environment on 2026-12-11. The endpoints below are long-stable but **[verify]** before coding.

Common headers:
```
Authorization: Bearer <GITHUB_TOKEN>
Accept: application/vnd.github+json
X-GitHub-Api-Version: 2022-11-28
User-Agent: export-qa-console
```

## Option A: one file → Contents API (simple)
`PUT /repos/{owner}/{repo}/contents/{path}`
```json
{ "message": "rules(eu): add E171 ban", "content": "<base64 of new file>", "sha": "<current blob sha, required when updating>", "branch": "main" }
```
- Get the current `sha` from `GET /repos/{owner}/{repo}/contents/{path}?ref=main`. If the file changed since, GitHub returns **409/422**, so you never overwrite someone else's edit silently.
- Delete: `DELETE /repos/{owner}/{repo}/contents/{path}` with `message`, `sha`, `branch`.
- Downside: **one commit per file**, and calls to it must not run in parallel. Several files mean several commits and several deploys.

## Option B: many files → one atomic commit (Git Database API) — **chosen ([ADR-001](decisions.md))**
1. `GET /repos/{o}/{r}/git/ref/heads/main` → `object.sha` = **HEAD** (compare with the proposal's `baseCommit`).
2. `GET /repos/{o}/{r}/git/commits/{HEAD}` → `tree.sha` = **baseTree**.
3. `POST /repos/{o}/{r}/git/trees`
   ```json
   { "base_tree": "<baseTree>", "tree": [
       { "path": "data/rules/eu.json", "mode": "100644", "type": "blob", "content": "…utf-8 text…" },
       { "path": "docs/old.md", "mode": "100644", "type": "blob", "sha": null }
   ]}
   ```
   (`sha: null` deletes; for large or binary content create blobs first with `POST /git/blobs`.)
4. `POST /repos/{o}/{r}/git/commits` `{ "message": "…\n\nAgent: eu-regulatory-specialist\nProposal: prp_…", "tree": "<newTree>", "parents": ["<HEAD>"] }`
5. `PATCH /repos/{o}/{r}/git/refs/heads/main` `{ "sha": "<newCommit>", "force": false }`
   - `force: false` makes this a fast-forward only. If `main` moved after step 1, GitHub returns **422**: re-run from step 1 if no touched file changed, otherwise mark the proposal **stale**.

One commit means one Netlify deploy.

## Option C: PR flow (pairs with Deploy Previews) — **not used ([ADR-001](decisions.md))**
`POST /git/refs` `{ref: "refs/heads/agent/prp_…", sha: HEAD}` → steps 3–4 with that branch → `PATCH` the branch ref → `POST /repos/{o}/{r}/pulls` `{title, head: "agent/prp_…", base: "main", body}` → after the second approval `PUT /repos/{o}/{r}/pulls/{n}/merge` `{merge_method: "squash", sha: <head sha>}`. Needs **Pull requests: write**.

## Fine-grained PAT setup (owner does this once)
GitHub → Settings → Developer settings → Personal access tokens → **Fine-grained tokens** → Generate:
- **Resource owner:** the account that owns the repo.
- **Expiration:** 90 days or less (max allowed is about a year; organizations may enforce shorter or require approval).
- **Repository access:** *Only select repositories* → `Finalizationinator`.
- **Permissions → Repository:** `Contents: Read and write` (Metadata: Read-only is added automatically). Nothing else (no Pull requests permission: [ADR-001](decisions.md), [ADR-003](decisions.md)).
- Copy once → Netlify env var `GITHUB_TOKEN`, Functions scope, marked secret. Never paste it into chat, code, or the browser.

## Rate limits and errors
- Authenticated REST: about **5,000 requests/hour** per token; check `x-ratelimit-remaining`. Secondary rate limits apply to bursts of content-creating requests: run commits **one at a time** (a Blobs lock key `lock:commit` with a 60 s TTL).
- 401 bad or expired token → show "GitHub token expired, ask the owner to rotate it". 403/404 → the token lacks access to this repo or permission. 409/422 → conflict, handled as above.
- Commits made with a PAT are authored as the token owner. Optional `author`/`committer` fields can label them (e.g. `"Export QA Agent Console"`), but they don't change who is authenticated.
