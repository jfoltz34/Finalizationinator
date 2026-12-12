Source: https://developer.mozilla.org/en-US/docs/Web/API/Node/textContent , https://developer.mozilla.org/en-US/docs/Web/API/Element/innerHTML
Read from: https://raw.githubusercontent.com/mdn/content/main/files/en-us/web/api/node/textcontent/index.md ; https://raw.githubusercontent.com/mdn/content/main/files/en-us/web/api/element/innerhtml/index.md
Read on: 2026-12-12

# Rendering untrusted text: `textContent`, not `innerHTML`

## Facts from the pages
- `Node.textContent` **sets a single text node**, removing all children. MDN: "We advise against using `innerHTML` to get or set text inside an element because it deals with raw HTML rather than plain text and can be susceptible to XSS attacks"; it is also slower because it invokes the HTML parser.
- `innerHTML` is "probably the most common vector for XSS". It stops `<script>` from running but not other vectors; the page's own example is `<img src='x' onerror='alert(1)'>`.
- Page guidance: use `textContent` "when you know that the user-provided content should be plain text". If HTML must be inserted, use **Trusted Types** (`TrustedHTML` through a sanitizing policy, e.g. DOMPurify) and enforce with the CSP `require-trusted-types-for` directive.
- `textContent` differs from `innerText`: it includes `<script>`/`<style>` text and does not depend on CSS or trigger reflow.

## Rules for this project
- Chat messages, agent names, diff lines, file paths, rule text, error messages: **all** go through `textContent` (or `createTextNode`). No `innerHTML`, `insertAdjacentHTML`, `outerHTML`, `DOMParser` or `document.write` on anything that came from the server or a model.
- If rich text is ever needed (markdown), render with a parser that outputs a DOM tree of allow-listed elements, not an HTML string; get `security-expert` review first.
- Enforce, don't just agree: an ESLint rule `no-restricted-properties` for `innerHTML`, plus a unit test that greps the render modules (example 2 does this for the diff renderer).
- CSP stays `script-src 'self'` (skill `web-security-headers`), so an escaped payload still cannot run inline handlers: defence in depth, not a reason to relax the rule. Whether to add `require-trusted-types-for 'script'` is a `security-expert` call **[verify browser support]**.
- A text node is also safe in attribute-like places only if you use `setAttribute` with fixed names; never build attribute strings or `href`/`src` from model output (validate URLs separately).
