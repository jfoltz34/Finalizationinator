---
name: web-performance
description: 'Keep the PWA fast on mid-range phones: bundle size, Core Web Vitals and caching. Use when adding dependencies or heavy UI, or when pages feel slow.'
---
# Web performance

- Budgets: initial JS ≤ 150 KB gzip, LCP ≤ 2.5 s and INP ≤ 200 ms on a mid-range Android over 4G, CLS ≤ 0.1.
- Code-split the Agent Console and document generator; lazy-load CJK fonts and PDF libraries.
- Precache the shell; long-cache hashed assets (`immutable`); `no-cache` HTML and `sw.js`.
- Avoid layout shift: reserve space for streamed chat and install banners.
- `backdrop-filter` (glass) is expensive: limit blurred layers, test scrolling on low-end devices, drop the blur under reduced transparency or low power.
- Measure with Lighthouse in CI on the Deploy Preview and with real-device traces.
