---
name: github-rest-commits
description: Commit approved changes to main with the GitHub REST Git Database API and a fine-grained token. Use when building or changing the Approve → commit path.
---
# GitHub commits (details: [09](../../../docs/09-github-commits.md); [ADR-001](../../../docs/decisions.md), [ADR-003](../../../docs/decisions.md))

Headers: `Authorization: Bearer $GITHUB_TOKEN`, `Accept: application/vnd.github+json`, `X-GitHub-Api-Version: 2022-11-28`, a `User-Agent`.

One atomic commit straight to `main`:
1. `GET /repos/{o}/{r}/git/ref/heads/main` → HEAD sha; compare with the proposal's `baseCommit` (stale if touched files changed).
2. `GET /repos/{o}/{r}/git/commits/{HEAD}` → base tree sha.
3. `POST /repos/{o}/{r}/git/trees` `{base_tree, tree:[{path, mode:"100644", type:"blob", content}|{…, sha:null} to delete]}`.
4. `POST /repos/{o}/{r}/git/commits` `{message, tree, parents:[HEAD]}` with trailers `Agent:` and `Proposal:`.
5. `PATCH /repos/{o}/{r}/git/refs/heads/main` `{sha, force:false}`. A 422 means main moved: retry from 1 if no touched file changed, else mark stale.

Rules: hold the `lock:commit` key while committing (one commit at a time); never force; never send the token to the browser or a log. 401 → "token expired, rotate it"; 403/404 → token lacks access to this repo. The token has **Contents: read/write on this repo only**, no PR permission.
