Source: https://developer.android.com/develop/ui/views/layout/edge-to-edge
Read from: same URL via WebFetch (markdown)
Read on: 2026-12-12

# Edge-to-edge on Android (native guidance; web mapping is ours)

**Answer:** Apps draw behind the system bars and must pad content with insets. For the PWA, the equivalent is `viewport-fit=cover` plus `env(safe-area-inset-*)` padding [verify: the web mapping is not in this page; confirm against the Chrome edge-to-edge guide the page links, https://developer.chrome.com/docs/css-ui/edge-to-edge, which was not read].

## Facts read
- With target SDK 35+ on Android 15+, apps are edge-to-edge by default: the window spans the whole display, drawing behind status, caption and navigation bars. Earlier versions need `enableEdgeToEdge` (which makes bars transparent; 3-button nav gets a translucent scrim).
- Top app bar should stretch behind the status bar; bottom bar / navigation bar should stretch behind the navigation bar, "Otherwise, apps should show scrolling content behind the navigation bar."
- Three inset types: **system bars** (tappable things must not be obscured, e.g. a FAB overlapped by the nav bar), **display cutout**, **system gestures** (bottom inset for home gesture, left/right for back gestures; keep swipeable items such as bottom sheets and carousels out of them).
- The last scrolling item must not be hidden by system bars (padding that scrolls: `clipToPadding=false`).
- Gesture navigation bar: do not make it translucent. Icon colours of system bars must contrast with the app background (`isAppearanceLightStatusBars`).
- Native Material components (bottom navigation, navigation rail, bottom app bar) handle insets themselves; `AppBarLayout` does not.

## For our PWA (design rules, derived)
- Nav bar: background extends to the bottom edge; its content is padded by the bottom inset (example 03 does `calc(16px + env(safe-area-inset-bottom))`).
- FAB sits above the nav bar and inside left/right insets.
- Bottom sheets: do not put drag handles inside the system gesture zone; leave bottom padding.
- Set `theme-color` in the manifest/meta to match the scheme's surface so status bar icons contrast [verify: standard PWA behaviour, not read here].
