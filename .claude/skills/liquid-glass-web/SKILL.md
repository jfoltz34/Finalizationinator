---
name: liquid-glass-web
description: Recreate Apple's Liquid Glass visual style on the web with backdrop-filter, depth and highlights, plus accessible fallbacks. Use when designing or building glass surfaces, toolbars, tab bars or sheets.
---
# Liquid Glass on the web

Recipe for a glass surface:
```css
.glass {
  background: color-mix(in srgb, var(--surface) 55%, transparent);
  backdrop-filter: blur(20px) saturate(180%);
  -webkit-backdrop-filter: blur(20px) saturate(180%);
  border: 1px solid color-mix(in srgb, white 35%, transparent);
  box-shadow: 0 8px 32px rgb(0 0 0 / .18), inset 0 1px 0 rgb(255 255 255 / .4);
  border-radius: var(--radius-lg);
}
@media (prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active) {
  .glass { background: var(--surface); backdrop-filter: none; -webkit-backdrop-filter: none; }
}
@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
  .glass { background: var(--surface); }
}
```
Rules:
- Glass is for **controls and navigation layered over content** (tab bar, toolbars, sheets), not for content text blocks.
- Text on glass must keep **≥ 4.5:1** contrast against the worst-case background behind it; add a scrim if needed.
- Few blurred layers at once (performance); no glass on glass.
- **Backdrop root:** no `opacity`, `filter`, `mask` or `will-change: opacity` on ancestors of a glass element, or the blur only samples the parent's own content (MDN `backdrop-filter`).
- Contrast on glass: composite the glass layer over worst-case backdrops (e.g. the 8 sRGB cube corners) and require the worst result to pass 4.5:1 text / 3:1 icons and focus. Muted text is a solid colour, never opacity. Checker: `knowledge/ui-designer-apple-liquid-glass/examples/02-contrast-checker/`.
- Motion: subtle, and off under `prefers-reduced-motion`.
- Must look intentional in light and dark mode.
