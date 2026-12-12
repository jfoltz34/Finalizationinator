Source: https://developer.android.com/design/ui/mobile/guides/foundations/accessibility ; https://developer.android.com/develop/ui/compose/accessibility/api-defaults
Read from: the same URLs with `.md.txt` appended
Read on: 2026-12-12

# Accessibility rules from Android docs

- Touch targets at least **48 dp**, "even if this extends past the UI element visual" (visual may be smaller; hit area padded). Material components set this internally; custom clickables need `minimumInteractiveComponentSize`-like padding. In CSS: `min-width/min-height: 48px` (or padding/pseudo-element hit area).
- Text contrast >= 4.5:1; non-text (icons vs surface) >= 3:1; use more than one affordance for links/actions (not colour alone).
- Font sizes in sp (scalable); body no smaller than 12 sp. In web: rem units, test 200% font scale / large Android font size.
- Describe icons and images; set decorative ones to null (web: `alt=""`, `aria-hidden`). Group elements so TalkBack users can skip blocks (granularity).
- Do not depend on gestures alone: provide an equivalent control (e.g. swipe-to-delete needs a visible delete button).
- Test with TalkBack, Switch Access and Voice Access (labels must match visible text for voice control).
- Project tie-ins: dialogs and sheets are modal with focus restored (skill accessibility-wcag); WCAG target minimum is 24 px, our Android target is 48.
