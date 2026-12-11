---
name: native-wrapper-judgment
description: Decide whether the PWA is enough or a native wrapper (Capacitor) is needed. Use when a requirement mentions app stores, native APIs, background work or push reliability.
---
# Native wrapper judgment

Default: **PWA only.** Consider Capacitor only if a real requirement needs:
- an App Store / Play Store listing or MDM distribution;
- reliable background tasks or sync;
- NFC, Bluetooth, HealthKit, or advanced file-system access on iOS;
- dependable push on iOS outside Home-Screen apps;
- in-app purchases.

Keep the code wrapper-ready: no hard-coded origins, feature-detect APIs, relative URLs, no reliance on browser-only install UI. A thin wrapper around a website can be rejected by App Store review (guideline 4.2), so a wrapper needs real native value. Record any change of course as an ADR.
