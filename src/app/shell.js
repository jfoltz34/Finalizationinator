// Header and footer for every page (docs/13 §1.1). Built with the DOM API only.
import { h, setChildren } from './dom.js';
import { supabase, getSession, signOutAndGoHome } from './supabase.js';

export const NAV = [
  { key: 'home', label: 'Home', href: '/' },
  { key: 'agents', label: 'Agents', href: '/agents/' },
  { key: 'how-it-works', label: 'How it works', href: '/how-it-works/' },
  { key: 'resources', label: 'Resources', href: '/resources/' },
  { key: 'guide', label: 'Guide', href: '/guide/' },
];
export const REPO_URL = 'https://github.com/jfoltz34/Finalizationinator';

function navList(current, label) {
  return h('nav', { 'aria-label': label, class: 'site-nav' },
    h('ul', {}, NAV.map((item) => h('li', {},
      h('a', { href: item.href, 'aria-current': item.key === current ? 'page' : null }, item.label)))));
}

function renderAccount(slot, session) {
  if (!session) {
    const next = location.pathname + location.search;
    setChildren(slot, h('a', { class: 'btn btn--small', href: `/auth/?mode=signin&next=${encodeURIComponent(next)}` }, 'Sign in'));
    return;
  }
  setChildren(slot,
    h('span', { class: 'account__email', title: session.user?.email ?? '' }, session.user?.email ?? 'Signed in'),
    h('button', { type: 'button', class: 'btn btn--small btn--secondary', onclick: () => signOutAndGoHome() }, 'Sign out'));
}

export function mountShell({ current }) {
  const headerSlot = document.getElementById('site-header');
  const footerSlot = document.getElementById('site-footer');
  const main = document.getElementById('main');

  document.body.prepend(h('a', { class: 'skip-link', href: '#main' }, 'Skip to main content'));

  if (headerSlot) {
    const account = h('div', { class: 'account', 'data-account': '' });
    setChildren(headerSlot,
      h('div', { class: 'site-header__bar container' },
        h('a', { class: 'brand', href: '/' }, 'Supplement Export QA'), account),
      h('div', { class: 'container' }, navList(current, 'Main')));
    getSession().then((s) => renderAccount(account, s));
    // Do not call supabase from inside this callback (supabase-js can deadlock); just redraw.
    supabase?.auth.onAuthStateChange((_event, session) => renderAccount(account, session));
  }
  if (footerSlot) {
    setChildren(footerSlot, h('div', { class: 'container site-footer__inner' },
      navList(current, 'Footer'),
      h('p', {}, 'Regulatory content is research, not legal advice.'),
      h('p', {}, h('a', { href: REPO_URL, rel: 'noopener noreferrer', target: '_blank' }, 'Project on GitHub'))));
  }
  return main;
}
