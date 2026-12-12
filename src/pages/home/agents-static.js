// Static roster for signed-out and non-console visitors (names and one-line jobs from CLAUDE.md).
// Chatting needs a super_admin account with two-step verification; the API enforces it.
export const AGENTS = [
  ['orchestrator', 'Rowan', 'Runs the team and routes hand-offs'],
  ['meta-agent', 'Ada', 'Builds and improves agents and skills'],
  ['software-architect', 'Arden', 'Architecture, data model, decisions'],
  ['api-integration-expert', 'Piper', 'eCFR, openFDA, DataWeb and HTS data'],
  ['pwa-mobile-expert', 'Kit', 'Installability, offline, mobile quirks'],
  ['security-expert', 'Quinn', 'Threat model and security review'],
  ['agent-console-engineer', 'Ezra', 'Console back end and Approve'],
  ['ui-designer-apple-liquid-glass', 'Sable', 'Apple Liquid Glass visual design'],
  ['ux-designer-apple-hig', 'Wren', 'Apple HIG flows'],
  ['ui-designer-android-material', 'Indigo', 'Material 3 visual design'],
  ['ux-designer-android-material', 'Remy', 'Android flows'],
  ['qa-engineer', 'Tess', 'Tests, accessibility, release sign-off'],
  ['netlify-engineer', 'Nova', 'Netlify config, deploys, rollback'],
  ['regulatory-affairs-specialist', 'Margot', 'Country rule packs and document packs'],
  ['frontend-engineer', 'Felix', 'The front end and document output'],
].map(([name, person, job]) => ({ name, person, job }));
