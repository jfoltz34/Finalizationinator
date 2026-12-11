---
name: design-tokens-visual
description: 'Define the visual design system as tokens: colour, type, spacing, radius, elevation, light and dark. Use when creating or changing styles, themes or components'' look.'
---
# Design tokens and visual design

- Tokens as CSS custom properties in `src/styles/tokens.css`: `--color-*` (semantic roles: bg, surface, surface-raised, text, text-muted, primary, on-primary, danger, success, warning, focus), `--font-*`, `--space-1…8` (4 px base), `--radius-sm|md|lg|xl`, `--elevation-*`, `--motion-*`.
- Platform variants via `[data-platform="ios"]` / `[data-platform="android"]` overriding only what differs (radius, type ramp, surface treatment: glass vs tonal).
- Light/dark via `prefers-color-scheme` plus a user override.
- Every text/background pair meets 4.5:1 (3:1 for large text and UI parts); focus ring ≥ 3:1 and visible on glass.
- Status colours are never the only signal: pair them with icon and text.
- Document tokens with a live sample page (`/design`) for designers and QA.
