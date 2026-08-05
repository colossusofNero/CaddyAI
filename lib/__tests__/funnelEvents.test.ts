/**
 * Funnel event contract tests.
 *
 * Event names are pinned as literals here. If a name changes, this fails — which
 * is the point: the names are a cross-platform contract with mobile.
 */

import {
  FUNNEL_EVENTS,
  SURFACE,
  trackAccountCreated,
  trackOnboardingCompleted,
  trackPaywallViewed,
  trackPurchaseCompleted,
  trackPromoRedeemed,
  trackPasswordResetRequested,
} from '../analytics/funnelEvents';

type Gtag = jest.Mock;

function installGtag(): Gtag {
  const gtag = jest.fn();
  (window as unknown as { gtag?: unknown }).gtag = gtag;
  return gtag;
}

afterEach(() => {
  delete (window as unknown as { gtag?: unknown }).gtag;
  jest.restoreAllMocks();
});

describe('event names match the mobile contract character-for-character', () => {
  it('pins the shared names', () => {
    expect(FUNNEL_EVENTS.ACCOUNT_CREATED).toBe('account_created');
    expect(FUNNEL_EVENTS.ONBOARDING_COMPLETED).toBe('onboarding_completed');
    expect(FUNNEL_EVENTS.PAYWALL_VIEWED).toBe('paywall_viewed');
    expect(FUNNEL_EVENTS.PURCHASE_COMPLETED).toBe('purchase_completed');
  });

  it('pins the web-only names', () => {
    expect(FUNNEL_EVENTS.PROMO_REDEEMED).toBe('promo_redeemed');
    expect(FUNNEL_EVENTS.PASSWORD_RESET_REQUESTED).toBe('password_reset_requested');
  });

  it('uses "web" as the surface/platform value', () => {
    expect(SURFACE).toBe('web');
  });
});

describe('emitted payloads', () => {
  it('account_created carries method', () => {
    const gtag = installGtag();
    trackAccountCreated('google');
    expect(gtag).toHaveBeenCalledWith('event', 'account_created', { method: 'google' });
  });

  it.each(['email', 'google', 'apple'] as const)('account_created supports %s', (method) => {
    const gtag = installGtag();
    trackAccountCreated(method);
    expect(gtag).toHaveBeenCalledWith('event', 'account_created', { method });
  });

  it('onboarding_completed carries skipped as a boolean', () => {
    const gtag = installGtag();
    trackOnboardingCompleted(true);
    expect(gtag).toHaveBeenCalledWith('event', 'onboarding_completed', { skipped: true });

    gtag.mockClear();
    trackOnboardingCompleted(false);
    expect(gtag).toHaveBeenCalledWith('event', 'onboarding_completed', { skipped: false });
  });

  it('paywall_viewed carries surface', () => {
    const gtag = installGtag();
    trackPaywallViewed();
    expect(gtag).toHaveBeenCalledWith('event', 'paywall_viewed', { surface: 'web' });
  });

  it('purchase_completed carries platform and product_id', () => {
    const gtag = installGtag();
    trackPurchaseCompleted('price_1SMcOCBBBTFK5dTOd5xhkJvR');
    expect(gtag).toHaveBeenCalledWith('event', 'purchase_completed', {
      platform: 'web',
      product_id: 'price_1SMcOCBBBTFK5dTOd5xhkJvR',
    });
  });

  it('promo_redeemed carries surface', () => {
    const gtag = installGtag();
    trackPromoRedeemed();
    expect(gtag).toHaveBeenCalledWith('event', 'promo_redeemed', { surface: 'web' });
  });

  it('password_reset_requested carries no params', () => {
    const gtag = installGtag();
    trackPasswordResetRequested();
    expect(gtag).toHaveBeenCalledWith('event', 'password_reset_requested', {});
  });
});

describe('analytics never breaks a flow', () => {
  it('is a no-op when gtag is absent (blocked, no consent, GA_ID unset)', () => {
    expect(() => {
      trackAccountCreated('email');
      trackOnboardingCompleted(false);
      trackPaywallViewed();
      trackPurchaseCompleted('price_x');
      trackPromoRedeemed();
      trackPasswordResetRequested();
    }).not.toThrow();
  });

  it('swallows an exception thrown by gtag itself', () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    (window as unknown as { gtag: unknown }).gtag = () => {
      throw new Error('GA blew up');
    };
    expect(() => trackAccountCreated('email')).not.toThrow();
  });

  it('is a no-op when gtag is present but not a function', () => {
    (window as unknown as { gtag: unknown }).gtag = 'not-a-function';
    expect(() => trackPaywallViewed()).not.toThrow();
  });
});
