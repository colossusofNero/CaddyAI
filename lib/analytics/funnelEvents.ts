/**
 * Funnel analytics — shared event contract with the mobile app.
 *
 * Event names are a cross-platform contract and must match mobile
 * character-for-character where they overlap (`account_created`,
 * `onboarding_completed`, `paywall_viewed`, `purchase_completed`). They are
 * declared as string literals in `FUNNEL_EVENTS` so a rename is a single edit and
 * a typo is a type error.
 *
 * Transport is GA4 via the `gtag` snippet already installed by
 * `components/GoogleAnalytics.tsx` (mounted in `app/layout.tsx:78`). Every emit is
 * fire-and-forget and guarded: analytics must never break a signup. If `gtag` is
 * absent — consent not granted, blocker, SSR, or `NEXT_PUBLIC_GA_ID` unset — the
 * call is a no-op.
 *
 * `components/analytics/Analytics.tsx` holds the older marketing-site events
 * (`signup_started`, `begin_trial`, …). Those are left untouched; this module owns
 * the cross-platform funnel contract only.
 */

'use client';

/** The cross-platform event names. Do not rename without updating mobile. */
export const FUNNEL_EVENTS = {
  ACCOUNT_CREATED: 'account_created',
  ONBOARDING_COMPLETED: 'onboarding_completed',
  PAYWALL_VIEWED: 'paywall_viewed',
  PURCHASE_COMPLETED: 'purchase_completed',
  PROMO_REDEEMED: 'promo_redeemed',
  PASSWORD_RESET_REQUESTED: 'password_reset_requested',
  TRIAL_ANCHOR_UNREADABLE: 'trial_anchor_unreadable',
} as const;

/**
 * Keys inside the Firestore `users/{uid}.milestones` map. Ported verbatim from
 * mobile's `MILESTONES` (`src/services/funnelAnalytics.ts:48`) so both platforms
 * share one dedupe record and a user can never be counted twice.
 */
export const MILESTONES = {
  ACCOUNT_CREATED: 'accountCreated',
} as const;

/** This platform's value for the `surface` / `platform` params. */
export const SURFACE = 'web' as const;

/** How the account was created. Mirrors the Firebase provider IDs we support. */
export type SignupMethod = 'email' | 'google' | 'apple';

type EventParams = Record<string, string | number | boolean | null | undefined>;

/**
 * Low-level emit. Swallows everything — an analytics failure must never surface
 * to the user or interrupt a flow.
 */
function emit(event: string, params: EventParams = {}): void {
  try {
    if (typeof window === 'undefined') return;
    const gtag = (window as unknown as { gtag?: (...args: unknown[]) => void }).gtag;
    if (typeof gtag !== 'function') return;
    gtag('event', event, params);
  } catch (err) {
    console.warn(`[Analytics] Failed to emit "${event}":`, err);
  }
}

/**
 * Fired on a genuine account creation only.
 *
 * ## The two guards, and why both
 *
 * 1. **`isNewUser`** — Firebase's `additionalUserInfo.isNewUser`, read via
 *    `getAdditionalUserInfo(credential)`, with a fallback comparing
 *    `creationTime` to `lastSignInTime`. Without this, an existing Google or
 *    Apple user signing in through `/signup` (which is a perfectly normal way to
 *    return) counts as a new account and inflates the number.
 *
 * 2. **The Firestore `milestones.accountCreated` marker** — mobile's mechanism
 *    (`funnelAnalytics.ts:82 trackMilestoneOnce`). Because both platforms write
 *    the same `users/{uid}.milestones` map, whichever surface sees the user first
 *    claims the event and the other stays silent. This is what makes the shared
 *    baseline trustworthy across devices and reinstalls, which `isNewUser` alone
 *    cannot do.
 *
 * Guard is written BEFORE the event is logged, so semantics are at-most-once: a
 * failed guard write fires nothing and the next attempt retries.
 *
 * Returns true when the event was actually emitted.
 */
export async function trackAccountCreated(
  method: SignupMethod,
  context: {
    /** From `getAdditionalUserInfo(credential)?.isNewUser`, when available. */
    isNewUser?: boolean;
    /** Firebase Auth user, for the milestone guard and the timestamp fallback. */
    user?: {
      uid?: string;
      metadata?: { creationTime?: string | null; lastSignInTime?: string | null };
    } | null;
    /** Injected in tests. Defaults to the Firestore-backed guard. */
    claimMilestone?: (uid: string, key: string) => Promise<boolean>;
  } = {}
): Promise<boolean> {
  const { isNewUser, user, claimMilestone } = context;

  // Guard 1 — genuinely new?
  let genuinelyNew: boolean;
  if (typeof isNewUser === 'boolean') {
    genuinelyNew = isNewUser;
  } else {
    // Fallback: on a brand-new account these two are the same instant.
    const created = user?.metadata?.creationTime ?? null;
    const lastSignIn = user?.metadata?.lastSignInTime ?? null;
    genuinelyNew = !!created && !!lastSignIn && created === lastSignIn;
  }

  if (!genuinelyNew) return false;

  // Guard 2 — not already claimed by this or the other platform.
  const uid = user?.uid;
  if (uid) {
    const claim = claimMilestone ?? defaultClaimMilestone;
    let claimed = false;
    try {
      claimed = await claim(uid, MILESTONES.ACCOUNT_CREATED);
    } catch (err) {
      console.warn('[Analytics] account_created milestone guard failed; not firing:', err);
      return false;
    }
    if (!claimed) return false;
  }
  // No uid — fire unguarded rather than lose an early-funnel event, matching
  // mobile's behaviour in the same situation.

  emit(FUNNEL_EVENTS.ACCOUNT_CREATED, { method });
  return true;
}

/**
 * Claim `users/{uid}.milestones.<key>` if unclaimed. Returns true when this call
 * won the claim. Dynamically imports Firestore so the module stays light for
 * callers that never touch this path.
 */
async function defaultClaimMilestone(uid: string, key: string): Promise<boolean> {
  const [{ getFirestore, doc, getDoc, setDoc, serverTimestamp }, { getApps }] = await Promise.all([
    import('firebase/firestore'),
    import('firebase/app'),
  ]);

  const db = getFirestore(getApps()[0]);
  const ref = doc(db, 'users', uid);

  const snap = await getDoc(ref);
  const milestones = (snap.exists() ? snap.data()?.milestones : null) as
    | Record<string, unknown>
    | null
    | undefined;

  if (milestones?.[key]) return false; // already recorded — never double-fire

  await setDoc(ref, { milestones: { [key]: serverTimestamp() } }, { merge: true });
  return true;
}

/** Fired when web onboarding finishes, whether completed or skipped. */
export function trackOnboardingCompleted(skipped: boolean): void {
  emit(FUNNEL_EVENTS.ONBOARDING_COMPLETED, { skipped });
}

/** Fired when a trial-expired gate or pricing wall renders. */
export function trackPaywallViewed(): void {
  emit(FUNNEL_EVENTS.PAYWALL_VIEWED, { surface: SURFACE });
}

/** Fired on Stripe checkout success. `productId` is the Stripe price ID. */
export function trackPurchaseCompleted(productId: string): void {
  emit(FUNNEL_EVENTS.PURCHASE_COMPLETED, { platform: SURFACE, product_id: productId });
}

/** Fired on a successful promo redemption. */
export function trackPromoRedeemed(): void {
  emit(FUNNEL_EVENTS.PROMO_REDEEMED, { surface: SURFACE });
}

/** Fired when the forgot-password form is submitted. No params by contract. */
export function trackPasswordResetRequested(): void {
  emit(FUNNEL_EVENTS.PASSWORD_RESET_REQUESTED);
}

/**
 * Fired when the trial grace fallback triggers because Auth `creationTime` was
 * unreadable (see `lib/trialStatus.ts`). Session-deduped by the caller.
 *
 * Mobile emits this with no params (`trialAccess.ts:192`); web includes
 * `surface` to match every other web event and to keep the two distinguishable
 * in one GA4 property.
 */
export function trackTrialAnchorUnreadable(): void {
  emit(FUNNEL_EVENTS.TRIAL_ANCHOR_UNREADABLE, { surface: SURFACE });
}
