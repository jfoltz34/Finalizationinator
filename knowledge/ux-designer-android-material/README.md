# Knowledge folder: ux-designer-android-material

Reference notes and worked examples for Android flows of the supplement-export QA PWA. All notes are from official docs read on 2026-12-12.

## Docs
| File | Summary |
|---|---|
| docs/01-navigation-principles.md | Android navigation principles: start destination, stack, Up vs Back, deep links |
| docs/02-adaptive-navigation-window-size-classes.md | Size-class breakpoints, bar vs rail vs drawer, list-detail, no navigation on resize |
| docs/03-back-and-predictive-back.md | Predictive back facts and History API rules for in-app back |
| docs/04-install-flow-beforeinstallprompt.md | beforeinstallprompt, prompt(), appinstalled, installability, Android install behaviour |
| docs/05-accessibility-touch-targets-talkback.md | 48 dp, contrast, TalkBack, gesture alternatives |
| docs/06-components-dialog-snackbar-sheet.md | Dialog, snackbar, bottom sheet guidance and md-dialog accessibility |

## Examples
| Folder | Summary | Status |
|---|---|---|
| examples/01-document-pack-flow-spec | Flow spec per compact/medium/expanded with back stack and copy | spec (not runnable) |
| examples/02-history-back-stack-demo | History API demo: back closes sheet first; Playwright `goBack()` | verified |
| examples/03-install-button-flow | Install button states, copy, state machine and test | verified (synthetic event) |

## Sources read (all 2026-12-12)
developer.android.com (via `.md.txt`): guide/navigation/principles; guide/navigation/custom-back/predictive-back-gesture; develop/ui/compose/system/predictive-back-setup; develop/ui/views/layout/use-window-size-classes; develop/ui/views/layout/build-responsive-navigation; develop/ui/compose/layouts/adaptive/{build-adaptive-navigation,canonical-layouts}; develop/ui/compose/components/{navigation-bar,navigation-rail,dialog,snackbar,bottom-sheets}; design/ui/mobile/guides/foundations/accessibility; develop/ui/compose/accessibility/api-defaults.
MDN (raw GitHub mdn/content): Window/beforeinstallprompt_event, BeforeInstallPromptEvent (+prompt), Window/appinstalled_event, Making_PWAs_installable, History_API/Working_with_the_History_API, History/pushState, History/back, Window/popstate_event.
material-components/material-web `docs/components/dialog.md` (raw GitHub); Playwright `docs/src/api/class-page.md` (goBack).

## Gaps
- m3.material.io not reachable: M3 spec details (navigation bar/rail sizes, sheet behaviour, motion) are not documented here; mark **[verify]**.
- Only the dialog page of material-web was read for component docs; tabs/button/etc. were fetched but not summarised. GitHub tree API was blocked, so the docs list is guessed.
- Not read: Android TalkBack testing guide, Chrome predictive-back-for-web behaviour, `<install>` element / `navigator.install()` pages, web.dev install guidance (unreachable).
- Real-device behaviour (WebAPK install, back gesture in standalone) untested.
