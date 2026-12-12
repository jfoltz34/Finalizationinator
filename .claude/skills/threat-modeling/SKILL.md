---
name: threat-modeling
description: Identify assets, attackers and abuse cases and the controls for them. Use when designing or reviewing any feature, especially the Agent Console, auth, or anything that spends money or changes the live site.
---
# Threat modelling (baseline: [07](../../../docs/07-agent-console-security.md))

Assets: `ANTHROPIC_API_KEY` (money), `GITHUB_TOKEN` (can change production, since Approve deploys straight from `main`), users' Supabase access tokens (in `localStorage`, so XSS = account takeover), the `super_admin` role and TOTP factors, regulatory content integrity, users' product data.

Threats to always check (STRIDE-style):
- **Spoofing:** forged or replayed tokens (HS256/`none`, wrong `iss`/`aud`), a role taken from claims or metadata, `aal1` on console routes, same-origin script calling Approve without step-up, open redirects via `next`/`redirectTo`, unsigned calls to internal endpoints.
- **Tampering:** malicious proposals (prompt injection via API data or uploads), path traversal, denied-path writes, service-worker poisoning.
- **Repudiation:** approvals without an audit trail.
- **Information disclosure:** secrets in bundles/logs/errors; chat data cached on the device.
- **Denial of service / cost:** auth-failure floods (per IP), sign-up abuse, job floods, token burn, Netlify Free usage exhaustion.
- **Elevation:** a user writing their own `profiles.role` (RLS + revokes), any use of a secret/`service_role` key or JWT secret ([ADR-006](../../../docs/decisions.md)), an agent gaining tools it shouldn't (env access, arbitrary file read, GitHub writes outside Approve).

Output: a table of threat → control → where it's enforced (code, config, process) → test that proves it. Any control that exists only in a prompt is not a control.
