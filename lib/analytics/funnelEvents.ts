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

/** Fired once on first successful signup, for any provider. */
export function trackAccountCreated(method: SignupMethod): void {
  emit(FUNNEL_EVENTS.ACCOUNT_CREATED, { method });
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
