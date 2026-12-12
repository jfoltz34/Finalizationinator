# 03 Custom Install button flow (Android)

Goal: spec plus a runnable state machine for the `beforeinstallprompt` Install button. Sources: docs/04.

## States and copy
| State | Trigger | UI | Copy |
|---|---|---|---|
| hidden | default; unsupported browser; already standalone (`display-mode: standalone`) | no button | none |
| available | `beforeinstallprompt` captured (`preventDefault`, keep event) | tonal button "Install app" in the Home top bar overflow/banner, 48 dp | "Install app" |
| prompting | click, `prompt()` pending | button disabled, `aria-busy=true` | "Install app" |
| declined | outcome `dismissed` | button hidden (event is spent; `prompt()` is once per event) | status: "Not installed. You can install any time from the browser menu." |
| installed | `appinstalled` or outcome `accepted` | button hidden | status: "Installed. Open it from your home screen." |
Rules: never auto-prompt; do not nag (do not re-show in the same session after decline; persisting a snooze is a front-end decision); the button is a real `<button>`; the status line is `role="status"`; after install, the standalone experience has no browser chrome, so in-app Back must exist (see doc 03). Offer `<install>` / `navigator.install()` first where supported (MDN advice) [verify browser support].

Files: `install.js` (state machine), `index.html`, `test.js` (Playwright; dispatches a synthetic event shaped like `BeforeInstallPromptEvent`, since a real one cannot be forced headless), `package.json`.

Verified: `cd <scratch>/demo3 && node test.js` printed `OK: install flow states hidden>available>prompting>declined>available>installed`. Not verified: real Chrome WebAPK install on a device.
