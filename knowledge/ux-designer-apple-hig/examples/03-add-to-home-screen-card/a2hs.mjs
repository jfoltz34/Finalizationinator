// Decision logic for the iOS "Add to Home Screen" help card. Pure functions, no DOM, so it is unit-testable.
export const SNOOZE_DAYS = 14;
export const MAX_SNOOZES = 3;
const DAY = 86_400_000;

/** env: { userAgent, platform, maxTouchPoints, navigatorStandalone, displayModeStandalone } */
export function isIOS({ userAgent = '', platform = '', maxTouchPoints = 0 }) {
  if (/iPhone|iPad|iPod/.test(userAgent)) return true;
  // iPadOS can report a Mac user agent; touch support tells them apart. [verify on device]
  return platform === 'MacIntel' && maxTouchPoints > 1;
}

export function isStandalone({ navigatorStandalone, displayModeStandalone }) {
  return navigatorStandalone === true || displayModeStandalone === true;
}

/**
 * state: { dismissedForever, snoozeUntil (ms epoch), snoozeCount, packsOpened, visits }
 * ctx:   { modalOpen, route }
 */
export function shouldShowCard(env, state = {}, ctx = {}, now = Date.now()) {
  if (!isIOS(env)) return false;
  if (isStandalone(env)) return false;                       // already installed and open from the Home Screen
  if (state.dismissedForever) return false;                  // HIG onboarding: don't present again once skipped
  if (state.snoozeUntil && now < state.snoozeUntil) return false;
  const engaged = (state.packsOpened ?? 0) >= 1 || (state.visits ?? 0) >= 2; // not part of launch
  if (!engaged) return false;
  if (ctx.modalOpen) return false;                           // never stack on a sheet
  if (['console', 'approve'].includes(ctx.route)) return false; // never near the high-stakes flow
  return true;
}

export function dismiss(state, kind, now = Date.now()) {
  const s = { ...state };
  if (kind === 'never') { s.dismissedForever = true; return s; }
  s.snoozeCount = (s.snoozeCount ?? 0) + 1;
  if (s.snoozeCount >= MAX_SNOOZES) s.dismissedForever = true; // third "Not now" is final
  else s.snoozeUntil = now + SNOOZE_DAYS * DAY;
  return s;
}

/** Called when the app is seen running standalone: the card should never return, even if storage survives. */
export function markInstalled(state) { return { ...state, dismissedForever: true, installed: true }; }
