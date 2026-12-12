import { boot } from '../../app/boot.js';
import { h, setChildren } from '../../app/dom.js';
import { getSession, supabaseConfigured } from '../../app/supabase.js';
import { api, describeError } from '../../app/api.js';
import googleIcon from '../../app/google.svg';
import { startGoogle, MSG } from '../auth/flows.js';
import { AGENTS } from './agents-static.js';
import { scrubAuthParams } from '../../app/scrub.js';

boot({ current: 'home', keep: true });

// Supabase falls back to the Site URL when a redirect is not allow-listed: forward any stray auth
// return to /auth/ (constant same-origin path; the code is consumed there, once).
const q = new URLSearchParams(location.search);
const h_ = new URLSearchParams(location.hash.replace(/^#/, ''));
const stray = q.has('code') || q.has('token_hash') || q.has('error_description') || h_.has('error_description');
if (stray) {
  const keep = new URLSearchParams();
  for (const k of ['code', 'token_hash', 'type', 'error', 'error_description']) if (q.has(k)) keep.set(k, q.get(k));
  const hp = new URLSearchParams();
  for (const k of ['error', 'error_description']) if (h_.has(k)) hp.set(k, h_.get(k));
  const hashPart = hp.toString() ? `#${hp.toString()}` : ''; // never the tokens
  location.replace(`/auth/?mode=callback&${keep.toString()}${hashPart}`);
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
    if (me?.role === 'super_admin' && !me.mfaRequired) { // console access (docs/13 §4.2)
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

if (!stray) { // after a forward, do nothing else (F11)
  scrubAuthParams(); // tokens or other auth params in the hash are dropped, never parsed
  const session = await getSession();
  renderAccountPanel(session);
  renderExperts(session);
}
