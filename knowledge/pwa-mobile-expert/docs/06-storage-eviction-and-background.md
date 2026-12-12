# 06. Storage eviction, background APIs and their limits (what we can rely on)

Source: https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria ; https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Offline_and_background_operation ; web.dev https://web.dev/learn/pwa/update (background API availability)
Read from: https://raw.githubusercontent.com/mdn/content/main/files/en-us/web/api/storage_api/storage_quotas_and_eviction_criteria/index.md ; https://raw.githubusercontent.com/mdn/content/main/files/en-us/web/progressive_web_apps/guides/offline_and_background_operation/index.md ; https://raw.githubusercontent.com/GoogleChrome/web.dev/main/src/site/content/en/learn/pwa/update/index.md
Read on: 2026-12-12

## Storage
- Default storage is **best-effort**: kept while under quota and while the device has space; the user can clear it. `navigator.storage.persist()` opts into **persistent** storage, evicted only by the user. Safari and Chromium decide persist requests silently from engagement; Firefox prompts (MDN).
- Eviction triggers (MDN): storage pressure (least-recently-used origin first, skipping persistent ones); a browser-wide cap; and **proactive eviction in Safari**: with cross-site tracking prevention on, an origin with **no user interaction in 7 days of browser use** loses its script-written data (cookies set by the server are exempt).
- Quota in Safari: Home Screen / Dock web apps use the same per-origin quota as the browser app (about 60 % of disk), versus about 15 % for other WebKit embedded views. Third-party iOS browsers used WebKit rules historically; in the EU (iOS 17.4+) alternative engines follow their own policies (MDN).
- Exceeding quota throws `QuotaExceededError` for IndexedDB/Cache/OPFS: wrap writes in `try/catch`.
- MDN Caching guide: eviction of cache data is "a very rare event" in practice; the user can still clear it, so precached files need a network fallback.
- **Home Screen apps and the 7-day rule**: MDN's text covers Safari the browser; whether an installed Home Screen web app is exempt is **[verify]** (not stated in the page I read). Project docs already treat the server (Blobs/GitHub) as the source of truth and the device as a cache: keep that.

## Background APIs
| API | Permission and limits (MDN offline guide) | Web.dev (2022) availability | Our use |
|---|---|---|---|
| Background Sync | no prompt; request only while app is open; retries and duration limited by browser | Chromium (Android + desktop) | do not depend on it; project notes say iOS has none **[verify]** |
| Background Fetch | needs `background-fetch` permission; browser shows progress | Chromium | not needed |
| Periodic Background Sync | needs `periodic-background-sync`; frequency tied to how much the user uses the app; may be zero | Chromium | not needed |
| Push | needs `push` permission; every push must show a user-visible notification | Chromium (web.dev lists Web Push with the others, only on Chromium **as of 2022**) | out of scope; iOS Home-Screen push rule is in project notes **[verify]** |

Browsers may stop an idle worker and restart it for events (MDN), so background work cannot be assumed to run. Our agent jobs therefore use the **browser-driven step loop** (ADR-002) and resume on `visibilitychange`, not worker background sync.

## Project implications
- Never store anything only on the device that a QA lead cannot recreate (drafts excepted and labelled).
- On start, detect an empty cache (shell or data evicted) and recover via network; show offline state if both fail.
- Consider calling `navigator.storage.persist()` after install as a hint, but do not rely on the answer **[verify behaviour on iOS]**.
