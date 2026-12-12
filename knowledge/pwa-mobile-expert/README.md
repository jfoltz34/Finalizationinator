# knowledge/pwa-mobile-expert

Research notes and verified examples for installability, the service worker and mobile quirks of the Supplement Export QA PWA. Written 2026-12-12 from sources actually read (listed below). Facts not confirmed are marked **[verify]**.

## Docs
| File | Summary |
|---|---|
| docs/01-installability-and-manifest.md | Chromium's required manifest members, `id`/`scope`/`start_url`/`display`/`icons`/`screenshots` semantics, maskable safe zone, HTTPS rule |
| docs/02-install-prompt-and-ios.md | In-app install options, `beforeinstallprompt` recipe, `display-mode`, WebAPK vs shortcut, iOS Add to Home Screen facts and the MDN/web.dev disagreement |
| docs/03-service-worker-lifecycle.md | install/waiting/activate/control, scope and registration failures, why unintercepted routes stay untouched, skipWaiting/claim, kill-switch need |
| docs/04-caching-strategies-and-offline.md | Strategy per resource class, MDN cache-first/SWR/network-first, clone and `waitUntil` rules, offline meaning for QA data |
| docs/05-updates-and-versioning.md | Byte-compare updates, versioned caches, banner flow, manifest `id` and metadata updates, removing a worker |
| docs/06-storage-eviction-and-background.md | Best-effort vs persistent storage, Safari 7-day rule, quotas, background API limits and why we use the step loop |

## Examples (all run and passing)
| Folder | Summary |
|---|---|
| examples/01-manifest-icons-check/ | Manifest + generated icons; static check plus Chromium CDP manifest and installability errors |
| examples/02-service-worker-offline/ | Versioned precache, network-first `/api/ecfr|fda|hts`, never-cache auth/agents/jobs/proposals, offline via `setOffline`, update flow |
| examples/03-install-button-flow/ | `beforeinstallprompt` controller and iOS help-card logic, node unit tests plus Chromium wiring test |

## Sources read (all on 2026-12-12)
MDN via raw.githubusercontent.com/mdn/content/main/files/en-us/...:
- web/progressive_web_apps/guides/making_pwas_installable, guides/installing, guides/caching, guides/offline_and_background_operation, how_to/trigger_install_prompt, manifest (landing) and manifest/reference/{id,icons,start_url,scope,display,screenshots,name,short_name}
- web/api/service_worker_api (fetched, only the guide below was used), service_worker_api/using_service_workers, window/beforeinstallprompt_event, beforeinstallpromptevent, clients/claim, serviceworkerglobalscope/skipwaiting, storage_api/storage_quotas_and_eviction_criteria
- web/css/reference/at-rules/@media/display-mode, web/http/reference/headers/service-worker-allowed

web.dev via raw.githubusercontent.com/GoogleChrome/web.dev/main/src/site/content/en/learn/pwa/: installation, installation-prompt, web-app-manifest, update, serving (headings), plus app-design/service-workers/caching/workbox fetched but not used for notes.

## Gaps (stay **[verify]**)
- web.dev "install-criteria" article: not found at `src/site/content/en/articles/install-criteria`; Chrome's current exact criteria therefore rest on MDN's list only. GitHub tree API is blocked for this session, so I guessed paths.
- Apple HIG / WebKit sources (optional in the brief) were not read: iOS push for Home-Screen apps, `navigator.standalone`, status-bar meta tags, safe-area details, Home Screen exemption from the 7-day eviction rule, and the iPadOS UA heuristic are **[verify]**.
- Support tables for `<install>` and `navigator.install()` (MDN browser-compat data is not in the markdown).
- Manifest-update timing for installed apps (web.dev "manifest-update" article not read).
- web.dev pages date from 2022 and partly conflict with MDN (iOS non-Safari install); MDN is treated as newer.
- Examples run on 127.0.0.1 in headless Chromium only; no WebKit/iOS or real-device runs.
