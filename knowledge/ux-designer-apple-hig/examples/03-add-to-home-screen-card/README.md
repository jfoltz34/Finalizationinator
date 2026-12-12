# Example 3: iOS "Add to Home Screen" help card

**Goal:** tell iPhone and iPad users how to install the app (iOS has no install prompt event, repo `docs/03`), without nagging, and without touching the high-stakes flows. Spec plus the pure decision logic (`a2hs.mjs`) with tests.

**Files:** `a2hs.mjs`, `a2hs.test.mjs`, this README.

## Placement and form
- An **inline card** at the top of the Products list (and in Help), **not** a modal, popover or toast. HIG Alerts: avoid showing alerts at app start; HIG Feedback: match interruption to importance (this is low importance); repo skill `apple-hig`: "no surprise modals".
- Not a banner over the tab bar and not auto-dismissing (HIG Accessibility: avoid time-boxed UI; people need time to read).
- Never shown on first launch (HIG Onboarding: after launch, optional, "fast"), never over a sheet, never in the Console or Approve routes.
- Card is a `section` with an `h2` and a list; it takes no focus on appearance and does not move reading order (it is the first item after the page `h1`, so VoiceOver users meet it once, early, and can skip it by heading).

## Copy
| Element | Text |
|---|---|
| Heading | Install on your iPhone |
| (iPad variant) | Install on your iPad |
| Intro | Open the app from the Home Screen, full screen, without browser bars. |
| Step 1 | Tap Share in the browser toolbar. |
| Step 2 | Choose Add to Home Screen. |
| Step 3 | Tap Add. |
| Note | Install from the browser you plan to keep using. An installed app does not share data with the browser it was installed from, so sign in again after installing. |
| Primary button | Not now |
| Secondary link-style button | Don't show again |
| Help row (Settings, Help) | Install on iPhone or iPad |

Notes on the copy:
- "Tap", never "click" (HIG Writing). Verbs lead each step. No "we", no exclamation.
- The Share glyph is shown inline with a text alternative "Share". Menu names must match what Safari shows today. **[verify on device: Share location and the "Add to Home Screen" label on the iOS version in use; I could not read an Apple source for this, and Safari's menu layout has changed between releases]**.
- The data note is from MDN "Installing": installed PWAs are specific to the installing browser and instances from different browsers do not share data (read 2026-12-12). Our records are server-side, so only the session is lost.
- Installing from browsers other than Safari needs iOS/iPadOS 16.4 or later (MDN, same page). Below that, say "Open this page in Safari" instead of steps 1 to 3 **[verify wording; the card shows this variant only if the OS version is detectable, otherwise show the steps]**.

## Dismissal rules (implemented in `a2hs.mjs`)
| Rule | Detail | HIG basis |
|---|---|---|
| Visible only when iOS and not standalone | iPadOS may report a Mac user agent; use touch points to tell (**[verify on device]**). Standalone = `navigator.standalone` or `matchMedia('(display-mode: standalone)')` (MDN display-mode) | Onboarding: keep to the experience; MDN |
| Not on first launch | Needs one opened pack or the second visit | Onboarding: not part of launch; let people experience the app before prompting them |
| **Not now** | Hides for 14 days, then may return | Onboarding: skipped content should not repeat on every launch |
| Third Not now | Treated as "Don't show again" | Same |
| **Don't show again** | Permanent, immediate | Same |
| Installed | Seeing standalone mode sets the permanent flag | Avoid pointless prompts |
| Findable later | "Install on iPhone or iPad" row in Help always shows the same steps | Onboarding: "easy to find if they want to view it later" |
| Storage | The flag lives in `localStorage`, which iOS may evict and which the installed app does not share; the card returning after eviction is acceptable, the server holds nothing about it | Repo skill `mobile-platform-quirks` (iOS storage can be evicted) **[verify]**; MDN Installing |

## Accessibility
- Buttons 44 px or taller, 12 px apart; both are real `button` elements. "Don't show again" has the accessible name "Don't show the install tip again".
- The steps are an ordered list, so VoiceOver announces "list, 3 items".
- Dismissing moves focus to the next focusable item in the page (the first product), and a `role="status"` line says "Install tip hidden. Find it later in Help." (HIG VoiceOver: report visible changes).
- Respect reduced motion: the card disappears without sliding.

## Standalone follow-ups (once installed)
The card is gone; the installed app shows its own **Back button** on pushed screens (no browser back, MDN `standalone`), keeps the tab bar, and pads for the top and bottom safe areas. The Help row stays for other devices.

## Why this is good
It is one inline, skippable, rarely shown card; it respects every HIG onboarding rule I read, stays away from Approve, and its show/hide rules are executable tests rather than prose.

Verified: `cd knowledge/ux-designer-apple-hig/examples/03-add-to-home-screen-card && node --test a2hs.test.mjs` on Node v22.23.5: 9 tests, 9 pass, 0 fail. Not runnable here: the on-device wording and iPadOS detection (needs an iPhone and iPad; stays **[verify]**).
