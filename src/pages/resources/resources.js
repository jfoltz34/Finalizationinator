import { boot } from '../../app/boot.js';
import { h, setChildren } from '../../app/dom.js';

boot({ current: 'resources' });

// src/data/resources.json is written by the data team (docs/13 §7). The glob keeps the build working
// if it is missing: a 2-item fixture is shown with a notice instead.
const files = import.meta.glob('../../data/resources.json', { eager: true, import: 'default' });
const FIXTURE = [
  { group: 'Data APIs', title: 'eCFR API documentation', url: 'https://www.ecfr.gov/developers/documentation/api/v1', why: 'Source for US regulation text (21 CFR).', official: true },
  { group: 'Data APIs', title: 'openFDA', url: 'https://open.fda.gov/apis/', why: 'Recalls and adverse events.', official: true },
];
const loaded = Object.values(files)[0];
const usingFixture = !Array.isArray(loaded);

function valid(e) {
  return e && ['group', 'title', 'url', 'why'].every((k) => typeof e[k] === 'string' && e[k])
    && /^https:\/\/\S+$/.test(e.url) && typeof e.official === 'boolean';
}
const entries = (usingFixture ? FIXTURE : loaded).filter(valid);

// Groups in first-seen order. The in-app links are not in the JSON (schema is https only).
const groups = new Map([['In this app', [
  { title: 'Step-by-step guide', href: '/guide/', why: 'How to use each screen.' },
  { title: 'How it works', href: '/how-it-works/', why: 'Architecture, roles and the Approve flow.' },
  { title: 'Agent Console', href: '/agents/', why: 'Chat with the experts (super_admin sign-in required).' },
]]]);
for (const e of entries) {
  if (!groups.has(e.group)) groups.set(e.group, []);
  groups.get(e.group).push(e);
}

function hostOf(url) { try { return new URL(url).host; } catch { return ''; } }

function item(e) {
  if (e.href) return h('li', { class: 'res' }, h('a', { href: e.href }, e.title), h('p', {}, e.why));
  return h('li', { class: 'res' },
    h('a', { href: e.url, rel: 'noopener noreferrer', target: '_blank' }, e.title, h('span', { class: 'sr-only' }, ' (opens in a new tab)')),
    ' ', h('span', { class: `badge ${e.official ? 'badge--official' : 'badge--third'}` }, e.official ? 'Official' : 'Third party'),
    h('p', { class: 'res__why' }, e.why),
    h('p', { class: 'res__host' }, hostOf(e.url)));
}

const target = document.getElementById('resource-groups');
setChildren(target, [...groups].map(([name, items], i) => h('section', { class: 'res-group', 'aria-labelledby': `g${i}` },
  h('h2', { id: `g${i}` }, name), h('ul', { class: 'res-list' }, items.map(item)))));
if (usingFixture) document.getElementById('resource-note').textContent = 'The full list is not installed in this build; two sample links are shown.';
