Source: https://docs.github.com/en/rest/git/refs , https://docs.github.com/en/rest/git/commits , https://docs.github.com/en/rest/git/trees , https://docs.github.com/en/rest/git/blobs , https://docs.github.com/en/rest/repos/contents , https://docs.github.com/en/rest/using-the-rest-api/getting-started-with-the-rest-api , https://docs.github.com/en/rest/about-the-rest-api/api-versions
Read from: the official github/docs repository (content/rest/…) and GitHub's published OpenAPI description (github/rest-api-description, api.github.com.json, info.version 1.1.4); docs.github.com itself was not reachable
Read on: 2026-12-12

# One atomic commit with the Git Database API
| Step | Endpoint | Facts from the docs |
|---|---|---|
| 1 | `GET /repos/{owner}/{repo}/git/ref/heads/main` | ref "must be formatted as `heads/<branch name>`"; 404 if missing |
| 2 | `GET /repos/{owner}/{repo}/git/commits/{sha}` | gives `tree.sha` of the head commit |
| 3 | `POST /repos/{owner}/{repo}/git/trees` | required `tree[]` of `{path, mode, type, sha | content}`. `mode` `100644` file, `100755` exec, `040000` dir, `160000` submodule, `120000` symlink. **`sha: null` deletes**. "Using both `tree.sha` and `content` will return an error." `base_tree`: entries overwrite the base's; **without it, every file not listed is deleted**. "Returns an error if you try to delete a file that does not exist." |
| 4 | `POST /repos/{owner}/{repo}/git/commits` | required `message`, `tree`; `parents` "an array of one SHA" for a normal commit (omitted means a root commit) |
| 5 | `PATCH /repos/{owner}/{repo}/git/refs/heads/main` | required `sha`; `force`: "Leaving this out or setting it to `false` will make sure you're not overwriting work". Responses 200, 409, **422** ("Validation failed") |

Why not the Contents API (`PUT /repos/{o}/{r}/contents/{path}`)? It makes **one commit per file**, needs the blob `sha` to update, and "If you use this endpoint and the Delete a file endpoint in parallel, the concurrent requests will conflict". A multi-file proposal must land as one commit, so we use the Git Database API (ADR-001).

## Headers (getting started)
- `Accept: application/vnd.github+json`; `Authorization: Bearer <token>`.
- `X-GitHub-Api-Version`: an unsupported version gives `410 Gone`, and `Deprecation`/`Sunset` headers warn ahead. We pin `2022-11-28` **[verify the current version on the api-versions page]**.
- **`User-Agent` is required**: "Requests with no `User-Agent` header will be rejected." Use the app name.

## Our rules
- Before step 3, compare head with the SHA the proposal was reviewed against. If they differ, the proposal is **stale**: regenerate the diff and review again. Never commit blind.
- Always use `force:false`. A 422 on step 5 means main moved; nothing changed, so report a conflict (example 03 tests this race).
- Re-run the path allow-list at approve time (docs/07 §4). Never echo GitHub error bodies to the browser.
