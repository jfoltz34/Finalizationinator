---
name: accessibility-testing
description: Test accessibility with axe-core in Playwright plus VoiceOver, TalkBack, keyboard and zoom checks. Use before releases and when reviewing UI changes.
---
# Accessibility testing

- Automated: `@axe-core/playwright` on every route and key state (dialog open, error shown, chat streaming). Zero serious or critical violations.
- Keyboard pass: tab through every screen; focus visible and logical; dialogs trap and restore focus; Escape works.
- Screen readers: VoiceOver on iOS (Safari and installed PWA), TalkBack on Android Chrome. Check the chat log announcements are not per token, job status is announced, and diff lines say added/removed.
- Visual: 200 % zoom and 320 px reflow; forced colours; reduced motion and reduced transparency (glass falls back to solid).
- Contrast spot-checks on glass surfaces over light, dark and busy backgrounds.
- Log findings with WCAG criterion, severity, screen and fix owner.
