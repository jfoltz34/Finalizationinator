---
name: least-privilege-tokens
description: Scope the fine-grained GitHub token and other credentials to the minimum. Use when creating, rotating or reviewing the GitHub token or any API credential.
---
# Least-privilege tokens ([ADR-003](../../../docs/decisions.md))

Fine-grained personal access token:
- Resource owner: the repo owner. **Repository access: Only select repositories → Finalizationinator.**
- Repository permissions: **Contents: Read and write**. Metadata read is automatic. **Nothing else** (no Pull requests, Actions, Workflows, Administration, Secrets).
- Expiration ≤ 90 days; calendar reminder; rotate before expiry.
- Production deploy context only; Deploy Previews and local dev use no token or a sandbox-repo token.
- `main` must allow direct pushes (no "require PR" rule, [ADR-001](../../../docs/decisions.md)) but should block force pushes and deletion.

General: one credential per purpose, the narrowest scope, shortest life, server-side only. Prefer read-only keys where the API allows it. Document every credential, its scope and its expiry in `docs/decisions.md` or the runbook.
