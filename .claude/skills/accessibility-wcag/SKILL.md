---
name: accessibility-wcag
description: 'Design and build to WCAG 2.2 AA: contrast, focus, live regions, target size, reduced motion and transparency, screen readers. Use when designing or building any UI, and when reviewing it.'
---
# Accessibility (WCAG 2.2 AA), see [10 §2](../../../docs/10-testing-and-accessibility.md)

- Semantic HTML first (`button`, `nav`, `main`, headings in order, `label` for every input); ARIA only to fill gaps.
- Contrast: text 4.5:1, large text and UI parts 3:1, **including over glass**; status never by colour alone.
- Keyboard: everything reachable and operable; visible focus ring; logical order; no traps; `<dialog>` with `showModal()`, Escape closes, focus returns.
- Targets ≥ 24×24 CSS px (aim 44/48 on touch); focus not hidden by sticky bars (2.4.11).
- Live content: chat log `role="log"` + `aria-live="polite"`, updated per sentence, not per token; job progress `role="status"` with text.
- Motion and transparency: honour `prefers-reduced-motion`, `prefers-reduced-transparency`, `prefers-contrast`, forced colours.
- Auth: paste and password managers allowed (3.3.8).
- Language: `lang` on the page and on foreign-language blocks.
- Reflow at 320 px and 200 % zoom without loss.
