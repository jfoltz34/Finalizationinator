// Conversations live in sessionStorage only (frontend-engineering skill, docs/13 §4.4). Cleared on sign-out.
const key = (agent) => `chat.v1.${agent}`;
export const MAX_MESSAGES = 40;
export const MAX_CHARS = 20000;

export function loadHistory(agent) {
  try {
    const v = JSON.parse(sessionStorage.getItem(key(agent)) ?? '[]');
    return Array.isArray(v) ? v.filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content) : [];
  } catch { return []; }
}
export function saveHistory(agent, msgs) {
  try { sessionStorage.setItem(key(agent), JSON.stringify(msgs.slice(-MAX_MESSAGES))); } catch { /* storage full or blocked */ }
}
export function clearHistory(agent) {
  try { sessionStorage.removeItem(key(agent)); } catch { /* ignore */ }
}

/** The request body list: history + the new user message, alternating, first and last "user", <= 40. */
export function buildMessages(history, text) {
  let msgs = [...history];
  while (msgs.length && msgs.at(-1).role === 'user') msgs.pop(); // an unanswered turn
  msgs.push({ role: 'user', content: text.slice(0, MAX_CHARS) });
  while (msgs.length > MAX_MESSAGES) msgs = msgs.slice(2);
  while (msgs.length > 1 && msgs[0].role !== 'user') msgs.shift();
  return msgs;
}
