Source: https://developer.android.com/develop/ui/views/theming/darktheme
Read from: same URL via WebFetch (markdown)
Read on: 2026-12-12

# Dark theme on Android

**Answer:** Offer Light, Dark and System default, with System default the default. Never hardcode light-theme colours.

## Facts read
- Dark theme exists on Android 10+ and is enabled via system Settings > Display > Theme, a Quick Settings tile, or (Pixel) Battery Saver. Benefits listed: lower power use (depends on screen tech), better visibility for low-vision or light-sensitive users, low-light use.
- In-app theme choice: "Light", "Dark", "System default (the recommended default option)".
- Avoid hardcoded colours/icons made for light; use theme attributes (`colorSurface`, `colorOnSurface`, `textColorPrimary`...).
- **Force Dark** auto-darkens light apps, opt-in per theme (`android:forceDarkAllowed`); it is not applied if the app already has a dark or DayNight theme. [verify: web-side behaviour of Chrome on Android auto-darkening was not covered by this page; the "Darken web content in WebView" page it links was not read.] Ship a real dark scheme and set `color-scheme` so browsers do not auto-invert.
- Launch screens must not hardcode white; use the background attribute.
- Theme change triggers a `uiMode` configuration change.

## For our PWA
- `prefers-color-scheme` plus a three-way user override (light / dark / system), stored locally. Example 01's CSS implements exactly this with `[data-theme]`.
- Manifest `background_color` and `theme_color` should follow the scheme [verify].
- Dark scheme tones are generated, not inverted by hand; example 02 checks both.
