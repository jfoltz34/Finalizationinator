// Tiny DOM builder. Everything goes through createElement / textContent / setAttribute, never an HTML
// string, so it is safe under CSP `require-trusted-types-for 'script'` and for untrusted text.
// Refuses `style` (CSP style-src 'self' blocks inline styles) and any `on*` attribute string.

/**
 * @param {string} tag
 * @param {Record<string, unknown>} [props]  class, text, on<event> functions, or attributes. `true` = boolean attribute.
 * @param {...(Node|string|null|false|undefined|Array<unknown>)} kids
 */
export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') el.className = String(value);
    else if (key === 'text') el.textContent = String(value);
    else if (key.startsWith('on')) {
      if (typeof value !== 'function') throw new Error(`h(): ${key} must be a function`);
      el.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (key === 'style') throw new Error('h(): inline style is blocked by CSP; use a class');
    else el.setAttribute(key, value === true ? '' : String(value));
  }
  append(el, kids);
  return el;
}

export function append(el, kids) {
  for (const kid of kids) {
    if (kid === null || kid === undefined || kid === false) continue;
    if (Array.isArray(kid)) append(el, kid);
    else el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

/** Replace all children of `el`. */
export function setChildren(el, ...kids) {
  el.replaceChildren();
  return append(el, kids);
}

/** Move keyboard focus to an element that is not normally focusable (headings, main). */
export function focusHeading(el) {
  if (!el) return;
  if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
  el.focus({ preventScroll: false });
}
