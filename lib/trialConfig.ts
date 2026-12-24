/**
 * Client-safe trial configuration.
 *
 * lib/stripe.ts holds the authoritative trial length for Stripe, but it also
 * initializes the secret-key client and so must never reach a client bundle.
 * Client components import the length from here instead. The two must agree —
 * SUBSCRIPTION_CONFIG.trialPeriodDays in lib/stripe.ts is what Stripe actually
 * applies; this is only what the copy promises.
 */

export const TRIAL_PERIOD_DAYS = 30;

/**
 * What a redeemed code renews at. /api/promo/redeem puts every code on the
 * annual price, and the renewal has to be stated before a card is asked for.
 * Must match STRIPE_PRICE_ID_PRO_ANNUAL.
 */
export const ANNUAL_RENEWAL_PRICE = '$79.99';

/**
 * No card is collected to start a trial. The subscription is created in
 * `trialing` with trial_settings.end_behavior.missing_payment_method: 'cancel',
 * so it cancels itself at trial end unless the user adds payment — the
 * customer.subscription.deleted webhook then downgrades them to the free plan.
 */
export const TRIAL_REQUIRES_CARD = false;
