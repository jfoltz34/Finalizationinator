---
name: cross-platform-design
description: Reconcile the Apple-style and Android-style designs into one platform-adaptive web codebase. Use when Apple and Android design guidance conflict or when adding a component used on both.
---
# Cross-platform design reconciliation

- **One app, one codebase, one information architecture.** Platform styling adapts; flows, data and features don't fork.
- Shared: content, flow order, labels, tokens' semantic roles, accessibility behaviour.
- Platform-specific (via `data-platform`): navigation chrome (iOS tab bar vs Android navigation bar/rail), back affordance, surface treatment (Liquid Glass vs M3 tonal surfaces), corner radii, type ramp, sheet vs dialog for confirmation, system fonts.
- Desktop/other platforms get the neutral variant.
- When guidelines conflict, choose by (1) accessibility, (2) user's platform expectations, (3) simplicity of build. Record the decision in `docs/design/decisions.md`.
- Every component spec lists: shared behaviour, iOS variant, Android variant, states (default, hover, focus, active, disabled, loading, error), and a11y notes.
