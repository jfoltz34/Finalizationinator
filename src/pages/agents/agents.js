// /agents/  (docs/13 §1): /api/me first; only super_admin without a pending MFA step gets console data.
import './agents.css';
import { boot } from '../../app/boot.js';
import { h, setChildren, focusHeading } from '../../app/dom.js';
import { api, describeError, ApiError, mfaUrl } from '../../app/api.js';
import { renderChat } from './chat.js';
import { renderProposal, isProposalId } from './proposal.js';
import { popIsOurs } from './dialogs.js';
import { AGENTS } from '../home/agents-static.js';

boot({ current: 'agents' });
const root = document.getElementById('console-root');
const NAME_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
let agents = [];

const modelLabel = (a) => ({ opus: 'Opus', sonnet: 'Sonnet', haiku: 'Haiku' }[a.model] ?? a.model);
const kb = (n) => (n < 1024 ? `${n} B` : `${(n / 1024).toFixed(1)} KB`);

// In-app navigation via the History API so Android back works (mobile-platform-quirks).
function navigate(href) {
  return (e) => {
    if (e && (e.metaKey || e.ctrlKey || e.shiftKey || e.button)) return;
    e?.preventDefault();
    history.pushState(null, '', href);
    route();
  };
}
window.addEventListener('popstate', () => { if (popIsOurs()) return; route(); }); // a dialog's own history entry is not a page change

function guard(text, extra) {
  document.title = 'Agents - Supplement Export QA';
  setChildren(root, h('h1', { id: 'view-h', tabindex: '-1' }, 'Agents'), h('p', { class: 'msg msg--info', role: 'status' }, h('span', {}, text)), extra);
}

const PERSON = new Map(AGENTS.map((a) => [a.name, a.person]));
const titleOf = (a) => (PERSON.has(a.name) ? `${PERSON.get(a.name)} (${a.name})` : a.name); // same form as the home page

function personality(text) {
  const p = h('p', { class: 'clamp', id: `pers-${Math.random().toString(36).slice(2, 8)}` }, text);
  if (String(text).length < 120) return h('div', {}, p);
  const more = h('button', { type: 'button', class: 'btn btn--text btn--small', 'aria-expanded': 'false', 'aria-controls': p.id }, 'More');
  more.addEventListener('click', () => { const open = p.classList.toggle('is-open'); more.setAttribute('aria-expanded', String(open)); more.textContent = open ? 'Less' : 'More'; });
  return h('div', {}, p, more);
}

function agentCard(a) {
  const files = a.knowledge?.files ?? [];
  const href = `/agents/?agent=${encodeURIComponent(a.name)}`;
  return h('li', { class: 'card' },
    h('h2', {}, titleOf(a)),
    h('p', {}, h('span', { class: 'badge' }, modelLabel(a))), personality(a.personality),
    h('p', { class: 'muted' }, a.description),
    h('p', {}, h('a', { class: 'btn btn--small', href, onclick: navigate(href) }, `Chat with ${a.name}`)),
    h('details', {}, h('summary', {}, `Knowledge files (${files.length}${a.knowledge ? `, ${kb(a.knowledge.totalBytes ?? 0)}` : ''}${a.knowledge?.truncated ? ', truncated' : ''})`),
      h('ul', { class: 'files' }, files.map((f) => h('li', {}, h('code', {}, f.path), ` ${kb(f.bytes ?? 0)}`, f.status === 'truncated' ? ' (truncated)' : '')))));
}

async function route() {
  const q = new URLSearchParams(location.search);
  const agentName = q.get('agent');
  const proposal = q.get('proposal');
  const backList = '/agents/';
  if (isProposalId(proposal)) {
    document.title = 'Proposal - Supplement Export QA';
    const back = agentName && NAME_RE.test(agentName) ? `/agents/?agent=${encodeURIComponent(agentName)}` : backList;
    return renderProposal(root, proposal, { backHref: back, navigate });
  }
  if (agentName) {
    const agent = agents.find((a) => a.name === agentName);
    if (agent) {
      document.title = `${agent.name} - Supplement Export QA`;
      return renderChat(root, agent, { backHref: backList, navigate, openProposal: (id) => navigate(`/agents/?proposal=${encodeURIComponent(id)}&agent=${encodeURIComponent(agent.name)}`)() });
    }
    document.title = 'Agents - Supplement Export QA';
    setChildren(root, h('h1', { id: 'view-h', tabindex: '-1' }, 'Agents'), h('p', { class: 'msg msg--error', role: 'alert' }, h('span', {}, 'There is no agent with that name.')), h('ul', { class: 'cards' }, agents.map(agentCard)));
    return focusHeading(document.getElementById('view-h'));
  }
  document.title = 'Agents - Supplement Export QA';
  setChildren(root, h('h1', { id: 'view-h', tabindex: '-1' }, 'Agents'), h('p', { class: 'lead' }, 'Pick an expert to chat with. Agents can only propose changes; you review and approve them.'),
    h('ul', { class: 'cards cards--wide' }, agents.map(agentCard)));
  focusHeading(document.getElementById('view-h'));
}

async function start() {
  setChildren(root, h('p', { role: 'status' }, 'Loading...'));
  let me;
  try {
    me = await api('/api/me'); // 401 sends the visitor to sign-in
  } catch (err) {
    if (err instanceof ApiError && err.status === 403) return guard('This page is for super_admin.');
    return guard(describeError(err));
  }
  if (me.role !== 'super_admin') return guard('This page is for super_admin.');
  if (me.mfaRequired) return location.replace(mfaUrl(location.pathname + location.search)); // replace: Back must not return to the guard
  try {
    agents = (await api('/api/agents')).agents.filter((a) => typeof a?.name === 'string' && NAME_RE.test(a.name));
  } catch (err) {
    return guard(describeError(err));
  }
  route();
}
start();
