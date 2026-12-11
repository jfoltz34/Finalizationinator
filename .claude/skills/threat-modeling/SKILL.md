---
name: threat-modeling
description: Identify assets, attackers and abuse cases and the controls for them. Use when designing or reviewing any feature, especially the Agent Console, auth, or anything that spends money or changes the live site.
---
# Threat modelling (baseline: [07](../../../docs/07-agent-console-security.md))

Assets: `ANTHROPIC_API_KEY` (money), `GITHUB_TOKEN` (can change production, since Approve deploys straight from `main`), session cookies, regulatory content integrity, users' product data.

Threats to always check (STRIDE-style):
- **Spoofing:** reaching the console without the password; forged sessions; unsigned calls to internal endpoints.
- **Tampering:** malicious proposals (prompt injection via API data or uploads), path traversal, denied-path writes, service-worker poisoning.
- **Repudiation:** approvals without an audit trail.
- **Information disclosure:** secrets in bundles/logs/errors; chat data cached on the device.
- **Denial of service / cost:** login brute force, job floods, token burn, Netlify Free usage exhaustion.
- **Elevation:** an agent gaining tools it shouldn't (env access, arbitrary file read, GitHub writes outside Approve).

Output: a table of threat → control → where it's enforced (code, config, process) → test that proves it. Any control that exists only in a prompt is not a control.
