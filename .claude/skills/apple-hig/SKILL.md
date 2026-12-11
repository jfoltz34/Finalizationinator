---
name: apple-hig
description: Apply Apple's Human Interface Guidelines to the web app on iPhone and iPad. Use when designing iOS flows, navigation, controls, typography or gestures.
---
# Apple Human Interface Guidelines (for a web app)

- Navigation: tab bar for top-level areas (Products, Countries, Packs, Console); navigation stack with a back button labelled with the previous title; sheets for focused tasks (Approve, filters).
- Layout: respect safe areas; generous margins; large titles on top-level screens that collapse on scroll.
- Typography: system font stack (`-apple-system, system-ui`), Dynamic Type-like scaling with `rem` and user font size; clear hierarchy.
- Controls: 44×44 pt touch targets; standard-looking switches, segmented controls, action sheets for destructive choices (red, with confirmation).
- Gestures: swipe-back must not be broken by horizontal scrollers; no custom gestures without a visible alternative.
- Feedback: brief, clear status; no surprise modals; respect Reduce Motion and Reduce Transparency.
- Install: design the "Add to Home Screen" help card and the standalone experience (no browser chrome, so in-app back is needed).
