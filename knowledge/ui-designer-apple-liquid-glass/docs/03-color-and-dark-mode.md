Source: https://developer.apple.com/design/human-interface-guidelines/color ; https://developer.apple.com/design/human-interface-guidelines/dark-mode
Read from: https://developer.apple.com/tutorials/data/design/human-interface-guidelines/color.json ; https://developer.apple.com/tutorials/data/design/human-interface-guidelines/dark-mode.json
Read on: 2026-12-12

# Colour, Liquid Glass colour, Dark Mode

## What Apple says
- Use semantic colours defined by purpose, not by value. A custom colour needs **light and dark variants and an increased-contrast variant for each**; "Even if your app ships in a single appearance mode, provide both light and dark colors to support Liquid Glass adaptivity".
- Colour inside controls and navigation: be judicious; use it for status or the primary action. "To emphasize primary actions, apply color to the background rather than to symbols or text." Do not tint many control backgrounds.
- Keep the *resting* state legible: avoid similar colours overlapping between the content layer and controls, even if vivid content only intermittently scrolls under them.
- Never rely on colour alone: offer shapes or icons too (Accessibility).
- Dark Mode: dimmer backgrounds, brighter foreground; colours are not simple inversions. Two background levels (base and elevated) express depth when interfaces layer. Respect the system setting; an app-specific appearance switch makes people adjust two settings and may seem broken.
- Contrast: Dark Mode note says "no lower than 4.5:1", and "strive for 7:1" for custom text, especially small. Increase Contrast plus Reduce Transparency in dark mode can *reduce* contrast of dark text on dark backgrounds; test combinations.
- Bright white images in dark UI "glow": darken slightly.

## Decisions for our tokens
1. Semantic role names as in skill `design-tokens-visual` (`--color-bg`, `--color-surface`, `--color-text`, ...). Values in `knowledge/.../examples/03-ios-tokens/tokens.css`.
2. Light default; dark via `prefers-color-scheme`. The skill also asks for a user override (`data-theme`). Apple advises against an app-only appearance switch. Provide the attribute hook for QA/testing and for the `/design` page, but **do not ship a visible toggle** unless the lead asks. Record in `docs/design/decisions.md` (cross-platform-design skill).
3. Muted text is a **solid** colour, never `opacity`: opacity changes with the backdrop and breaks contrast on glass.
4. Status colours (danger/success/warning) are for text on solid surfaces and are always paired with an icon and a word.
5. Primary colour is used as text inside the selected-tab capsule and as a fill for the one primary button.
6. Apple's exact system RGB values were **not** read (the colour tables rendered empty in the JSON). Our values are project choices validated by the checker (example 02). Do not describe them as "Apple's colours". **[verify]** if exact parity is wanted.
