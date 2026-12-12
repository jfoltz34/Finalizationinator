Source: https://developer.android.com/develop/ui/views/layout/use-window-size-classes ; https://developer.android.com/develop/ui/views/layout/build-responsive-navigation ; https://developer.android.com/develop/ui/compose/layouts/adaptive/build-adaptive-navigation ; https://developer.android.com/develop/ui/compose/layouts/adaptive/canonical-layouts ; https://developer.android.com/develop/ui/compose/components/navigation-bar ; https://developer.android.com/develop/ui/compose/components/navigation-rail
Read from: the same URLs with `.md.txt` appended
Read on: 2026-12-12

# Window size classes and navigation chrome

## Breakpoints (width, dp = CSS px)
| Class | Width | Typical device |
|---|---|---|
| Compact | < 600 | phone portrait |
| Medium | 600 to < 840 | tablet portrait, unfolded foldable portrait |
| Expanded | 840 to < 1200 | tablet landscape |
| Large / XL | 1200+ / 1600+ | desktop |
Height: compact < 480, medium 480 to < 900, expanded >= 900.
- Classes come from the **window**, not the device ("not intended for isTablet-type logic"), and change at runtime (rotation, split-screen, folding). So use CSS container/media queries on width, never user-agent sniffing.
- Phones in landscape or open flippables: width medium but height compact, so two-pane layouts are impractical.

## Which chrome
| Width class | Few destinations | Many |
|---|---|---|
| Compact | bottom navigation bar | drawer |
| Medium | navigation rail | drawer |
| Expanded | navigation rail | persistent drawer |
- `NavigationSuiteScaffold` default: bar when width or height is compact (or tabletop posture); rail otherwise.
- Navigation bar: 3 to 5 destinations of equal importance. Rail: 3 to 7 destinations, tablet/desktop. Our app has 3 top-level destinations (Packs, Regulations, Console), so a bar on compact and a rail from 600 px.

## Content rules
- "Navigation should not occur as a side-effect of window size changes." One destination, alternative layouts; do not create separate destinations per size.
- List-detail canonical layout: expanded shows both panes; compact/medium shows one, and back from detail returns to the list. State survives resizing: narrowing keeps the detail pane; widening shows list with the item selected (or a placeholder detail).
