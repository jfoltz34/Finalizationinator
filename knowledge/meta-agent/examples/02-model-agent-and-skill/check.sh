#!/usr/bin/env bash
# Assemble this example into a throw-away repo layout and run the validator from example 01 on it.
# Files are stored flat (not under .claude/) so Claude Code never discovers them as real agents/skills.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/.claude/agents" "$tmp/.claude/skills/label-claims-check" "$tmp/.claude/skills/handoff-protocol" "$tmp/docs"
cp "$here/label-claims-checker.agent.md" "$tmp/.claude/agents/label-claims-checker.md"
cp "$here/label-claims-check.SKILL.md" "$tmp/.claude/skills/label-claims-check/SKILL.md"
cp "$here/handoff-protocol.stub.SKILL.md" "$tmp/.claude/skills/handoff-protocol/SKILL.md"
cp "$here/expert-roster.fixture.md" "$tmp/docs/expert-roster.md"
node "$here/../01-roster-validator/validate-agents.mjs" "$tmp"
