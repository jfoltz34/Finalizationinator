Source: https://developer.android.com/guide/navigation/principles
Read from: https://developer.android.com/guide/navigation/principles.md.txt
Read on: 2026-12-12

# Android navigation principles (applied to the PWA)

| Principle (official) | What it means for our app |
|---|---|
| Fixed start destination | One start screen (Home: products / recent packs). Back from it leaves the app. |
| Navigation state is a stack of destinations | Model screens as a stack; push on forward, pop on back. In the web app each stack entry is a History entry (see 03). |
| Up and Back are identical within the app's task | The top-app-bar back arrow calls the same pop as system back. |
| Up never exits the app | No arrow on Home. |
| Deep linking simulates manual navigation | Opening a link to a pack builds a realistic stack (Home > Product > Pack), not just the pack. |

Notes
- "Even if you aren't using the Navigation component ... your app should follow these design principles." Applies to us as a web app.
- Deep link replaces the existing back stack with a synthetic one: start destination plus the target (and ancestors of nested graphs). For us: Home > Packs list > Pack detail.
- Top-level destinations (navigation bar items) are siblings, not a stack; decide in a design decision record whether switching tabs keeps per-tab stacks [verify: not specified in the page read].
