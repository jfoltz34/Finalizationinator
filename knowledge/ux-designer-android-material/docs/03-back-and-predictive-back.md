Source: https://developer.android.com/guide/navigation/custom-back/predictive-back-gesture ; https://developer.android.com/develop/ui/compose/system/predictive-back-setup ; MDN https://developer.mozilla.org/en-US/docs/Web/API/History_API/Working_with_the_History_API , /Web/API/Window/popstate_event , /Web/API/History/pushState , /Web/API/History/back
Read from: developer.android.com `.md.txt` pages; https://raw.githubusercontent.com/mdn/content/main/files/en-us/web/api/{history_api/working_with_the_history_api,window/popstate_event,history/pushstate,history/back}/index.md
Read on: 2026-12-12

# Back, predictive back and the History API

## Android (native) facts
- Predictive back lets users preview the destination during the swipe. From Android 15 system animations show for apps that opted in. Native apps handle custom back with `OnBackPressedCallback` / `BackHandler` / `PredictiveBackHandler`; intercepting `KEYCODE_BACK` is no longer supported.
- For a web app these APIs are not ours to call. That Chrome maps the system back gesture to a history traversal is **[verify]** (not in the pages read; commonly assumed). Chrome translates the system back gesture/button into a history traversal. How Chrome shows predictive-back previews for a PWA is **[verify]**: not in the pages read.

## Web mechanics (MDN)
- `history.pushState(state, "", url?)` adds an entry; it does NOT fire `popstate`. `popstate` fires on back/forward traversal (`history.back()`, `go()`, user back).
- `state` must be serializable; same-origin URL only; calling pushState too often can throw `SecurityError`.
- `history.back()` is asynchronous; listen for `popstate` to know it finished.
- Browsers "may not fire `popstate` at all unless the page has been interacted with" (anti-pop-up intervention). Push entries only from user gestures, and in tests click first.
- In the handler, `location` already reflects the new entry but the document may not; render from `event.state`.

## Rules for our app
1. One History entry per in-app level: a screen push AND an opened sheet/dialog each push an entry. System back then closes the sheet first, then pops the screen.
2. Closing UI (scrim tap, Done, Esc, Up arrow) calls `history.back()` so UI close and system back are the same path.
3. Start entry uses `replaceState` so the root has known state; back at root leaves the app (never trap the user).
4. Restore focus to the opener when a sheet closes; move focus to the new screen heading on push.
5. Do not push entries for transient snackbars. Do not push for tab switches unless decided otherwise.
6. Resize/fold must not push or pop (see 02).
Worked demo: examples/02-history-back-stack-demo.
