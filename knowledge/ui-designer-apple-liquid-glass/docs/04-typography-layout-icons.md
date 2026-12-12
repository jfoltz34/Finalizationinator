Source: https://developer.apple.com/design/human-interface-guidelines/typography ; https://developer.apple.com/design/human-interface-guidelines/layout ; https://developer.apple.com/design/human-interface-guidelines/sf-symbols ; https://developer.apple.com/design/human-interface-guidelines/app-icons
Read from: https://developer.apple.com/tutorials/data/design/human-interface-guidelines/typography.json ; https://developer.apple.com/tutorials/data/design/human-interface-guidelines/layout.json ; https://developer.apple.com/tutorials/data/design/human-interface-guidelines/sf-symbols.json ; https://developer.apple.com/tutorials/data/design/human-interface-guidelines/app-icons.json
Read on: 2026-12-12

# Typography, layout, symbols, app icon

## Typography (iOS)
- System font is **SF Pro**. Use text styles, not fixed sizes, so Dynamic Type works. Defaults/minimums for iOS: **17 pt default, 11 pt minimum**.
- "Large" (default) iOS Dynamic Type table as read: Large Title 34/41 regular; Title 1 28/34; Title 2 22/28; Title 3 20/25 (semibold emphasis); Headline 17/22 semibold; Body 17/22; Callout 16/21; Subhead 15/20; Footnote 13/18; Caption 1 12/16; Caption 2 11/13 (size/leading in pt). Larger and smaller Dynamic Type sets also exist in the doc.
- Increase text size does not mean everything scales: Apple notes people don't expect tab titles to grow with the content (so tab labels may stay at a fixed small size; our token keeps 11 pt = the iOS minimum). Thin custom weights need bigger sizes.
- Do not embed system fonts in an app. For the web: `font-family: -apple-system, system-ui` (our skill `apple-hig`), sizes in `rem` so the user's font size applies. The web cannot read iOS Dynamic Type directly **[verify: Safari honours system text size only for `-apple-system` text styles such as `font: -apple-system-body`; not read in this task]**.
- Matching symbol weight to adjacent text is a feature of SF Symbols.

## Layout
- Put the most important content at top/leading; align deliberately; reduce choices with disclosure.
- Safe areas: respect them so the Dynamic Island and system UI never overlap controls; extend full-screen background content under bars (this is what lets glass show content through). Web: `viewport-fit=cover` and `env(safe-area-inset-*)`.
- "Instead of applying a solid or semi-opaque background color beneath controls, use a scroll edge effect" (Layout). On web we approximate with the glass fill plus an optional gradient scrim.
- Adapt to size classes, rotation, text size, RTL, text length. Test largest and smallest layouts.

## Touch targets (Accessibility doc, restated here for layout)
iOS default control **44 x 44 pt**, minimum 28 x 28 pt. About 12 pt padding around bezelled controls, about 24 pt around unbordered ones.

## SF Symbols (web consequences)
- Rendering modes: monochrome, hierarchical, palette, multicolor. Weights match SF weights; three scales (small, medium default, large).
- SF Symbols licence forbids use in app icons/logos and confusingly similar imagery, and the doc points to Apple's terms. Whether SF Symbols may be embedded as web assets in a PWA is **[verify: licence not read]**. Safe default: draw our own simple 24 px stroke icons (as in example 01) in the same visual weight.
- Provide accessibility descriptions for symbols/icons.

## App icon (for the PWA install icon; see `pwa-manifest-install`)
- iOS icons are layered (background + foreground) with Apple applying masking, specular highlights, blur. Supply **square, unmasked** layers; the system rounds corners. Production size **1024 x 1024 px**. Appearances: default, dark, clear, tinted. Keep core features the same across them; dark icons are more subdued.
- Simple, bold, overlapping shapes; no text in the icon; keep content centred.
- Caveat: those are native-app rules (Icon Composer). A PWA home-screen icon on iOS is a plain bitmap; whether iOS applies Liquid Glass effects or dark/tinted variants to it is **[verify]**. Design the icon so it still reads when darkened or tinted: simple glyph on a solid background.
