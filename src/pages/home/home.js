import { boot } from '../../app/boot.js';
import { h, setChildren } from '../../app/dom.js';
import { getSession, supabaseConfigured } from '../../app/supabase.js';
import { api, describeError } from '../../app/api.js';
import googleIcon from '../../app/google.svg';
import { startGoogle, MSG } from '../auth/flows.js';
import { AGENTS } from './agents-static.js';

boot({ current: 'home' });

// Supabase falls back to the Site URL when a redirect is not allow-listed: forward any stray auth
// return to /auth/ (constant same-origin path; the code is consumed there, once).
const q = new URLSearchParams(location.search);
if (q.has('code') || q.has('token_hash') || q.has('error_description')) {
  location.replace(`/auth/?mode=callback&${q.toString()}`);
}

const NAME_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const expertLink = (name) => `/agents/?agent=${encodeURIComponent(name)}`;

function expertCard(name, title, text) {
  return h('li', { class: 'card card--link' },
    h('h3', {}, h('a', { href: expertLink(name) }, title)),
    h('p', {}, text));
}

async function renderExperts(session) {
  const list = document.getElementById('expert-list');
  const note = document.getElementById('experts-note');
  const statics = () => setChildren(list, AGENTS.map((a) => expertCard(a.name, `${a.person} (${a.name})`, a.job)));
  statics();
  if (!session) {
    note.textContent = 'Chatting with an expert needs a super_admin sign-in. Sign in first; the links below then work.';
    return;
  }
  try {
    const me = await api('/api/me', { redirect: false });
    if (me?.consoleAccess) {
      const res = await api('/api/agents', { redirect: false });
      const agents = (res?.agents ?? []).filter((a) => typeof a?.name === 'string' && NAME_RE.test(a.name));
      if (agents.length) setChildren(list, agents.map((a) => expertCard(a.name, a.name, String(a.description ?? ''))));
      note.textContent = 'Pick an expert to chat with.';
    } else if (me?.mfaRequired) {
      setChildren(note, 'Two-step verification is required before the console opens. ', h('a', { href: '/auth/?mode=mfa&next=/agents/' }, 'Set it up or verify now'), '.');
    } else {
      note.textContent = 'Chatting with an expert needs a super_admin sign-in. Your account does not have console access.';
    }
  } catch (err) {
    note.textContent = describeError(err);
  }
}

async function renderAccountPanel(session) {
  const panel = document.getElementById('signin-panel');
  const st = h('p', { class: 'status', role: 'status', 'aria-live': 'polite' });
  if (session) {
    setChildren(panel, h('h2', { id: 'signin-h' }, 'Welcome back'),
      h('p', {}, 'Signed in as ', h('strong', {}, session.user?.email ?? 'your account'), '.'),
      h('p', { class: 'actions' },
        h('a', { class: 'btn', href: '/agents/' }, 'Open the Agent Console'),
        h('a', { class: 'btn btn--secondary', href: '/auth/?mode=mfa' }, 'Two-step verification')));
    return;
  }
  setChildren(panel, h('h2', { id: 'signin-h' }, 'Sign in'),
    h('button', { type: 'button', class: 'btn btn--google', onclick: async (e) => {
      const b = e.currentTarget; b.disabled = true;
      const { error } = await startGoogle(null);
      if (error) { b.disabled = false; st.textContent = supabaseConfigured ? MSG.retry : MSG.notConfigured; }
    } }, h('img', { src: googleIcon, alt: '', width: '18', height: '18' }), h('span', {}, 'Continue with Google')),
    h('p', { class: 'actions' },
      h('a', { class: 'btn btn--secondary', href: '/auth/?mode=signin' }, 'Sign in with email'),
      h('a', { class: 'btn btn--secondary', href: '/auth/?mode=signup' }, 'Create an account')),
    st);
}

const session = await getSession();
renderAccountPanel(session);
renderExperts(session);
