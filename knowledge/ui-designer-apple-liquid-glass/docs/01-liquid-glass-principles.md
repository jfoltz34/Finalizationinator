Source: https://developer.apple.com/design/human-interface-guidelines/materials ; https://developer.apple.com/documentation/technologyoverviews/liquid-glass ; https://developer.apple.com/documentation/technologyoverviews/adopting-liquid-glass
Read from: https://developer.apple.com/tutorials/data/design/human-interface-guidelines/materials.json ; https://developer.apple.com/tutorials/data/documentation/technologyoverviews/liquid-glass.json ; https://developer.apple.com/tutorials/data/documentation/technologyoverviews/adopting-liquid-glass.json
Read on: 2026-12-12

# Liquid Glass: what it is and where it goes

**Answer:** Liquid Glass is a *functional layer* for controls and navigation that floats above content. It is not a decoration for content. On our PWA that means: tab bar, toolbar, sheets, and a few transient controls. Never cards, table rows or paragraphs.

## Rules taken from Apple's text
- Liquid Glass "forms a distinct functional layer for controls and navigation elements ... that floats above the content layer", letting content scroll and peek through while "maintaining legibility" (Materials).
- Keep it out of the content layer: "including it in the content layer can result in unnecessary complexity and a confusing visual hierarchy". Use standard (blur) materials for content-layer structure instead. Exception: transient interactive controls (slider, toggle knob) take a glass look while active.
- Custom glass is used "sparingly"; overuse in many custom controls distracts from content. Limit it "to the most important functional elements" (Materials, Adopting).
- Two variants. **Regular**: blurs and adjusts luminosity of what is behind; use when legibility is at risk or there is "a significant amount of text" (alerts, sidebars, popovers). **Clear**: highly translucent, for floating over photo/video; if the content below is bright, Apple suggests a dark dimming layer of about 35% opacity.
- Colour: glass "has no inherent color" and takes colour from content behind it. Small bars adapt light/dark with the content, with monochrome symbols and text; larger surfaces such as sidebars look more opaque to preserve legibility (Color, Liquid Glass color section).
- Apply colour to the *background* of the one primary action (prominent button), not to many controls; prefer monochrome bars over colourful content (Color; Tab bars; Toolbars).
- Do not stack glass: "avoid overcrowding or layering Liquid Glass elements on top of each other" (Adopting).
- Remove custom backgrounds on bars and let the system pick the look; scroll-edge effects keep controls legible over scrolling content (Adopting).
- Appearance changes with system settings: "people can choose a preferred look for Liquid Glass ... or turn on accessibility settings that reduce transparency or increase contrast"; test custom elements under these (Materials, Adopting).
- Half sheets are inset from the display edge so content peeks through; when expanded to full height they "transition to a more opaque appearance" (Adopting, Windows and modals).
- Concentric corners: nested elements should have radii concentric to their container (Adopting; Toolbars).

## Translation to our web build (design decisions, mine)
| Apple behaviour | Web equivalent we can do | Cannot do |
|---|---|---|
| Regular variant | `backdrop-filter: blur() saturate()` over a tinted translucent fill; higher alpha for text-heavy sheets | Real refraction/lensing, fluid morphing, system-adaptive light/dark per element |
| Scroll edge effect | A short gradient/solid scrim under the bar if content collides | Native effect |
| Reduce Transparency / Increase Contrast | `prefers-reduced-transparency`, `prefers-contrast` queries (see doc 06) to switch to solid surfaces | Reading iOS "preferred look" Liquid Glass setting |
| Clear variant | Not used: our backdrops are documents, not photos | n/a |

Recommendation: ship **regular** only. Raise alpha (more opaque) for anything with more than a label of text.
