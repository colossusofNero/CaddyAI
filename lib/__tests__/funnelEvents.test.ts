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
  trackTrialAnchorUnreadable,
  MILESTONES,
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

  it('pins trial_anchor_unreadable, shared with mobile', () => {
    expect(FUNNEL_EVENTS.TRIAL_ANCHOR_UNREADABLE).toBe('trial_anchor_unreadable');
  });

  it('pins the milestone key mobile uses for the shared dedupe', () => {
    expect(MILESTONES.ACCOUNT_CREATED).toBe('accountCreated');
  });

  it('uses "web" as the surface/platform value', () => {
    expect(SURFACE).toBe('web');
  });
});

describe('emitted payloads', () => {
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

  it('trial_anchor_unreadable carries surface', () => {
    const gtag = installGtag();
    trackTrialAnchorUnreadable();
    expect(gtag).toHaveBeenCalledWith('event', 'trial_anchor_unreadable', { surface: 'web' });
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
    expect(() => trackPromoRedeemed()).not.toThrow();
  });

  it('is a no-op when gtag is present but not a function', () => {
    (window as unknown as { gtag: unknown }).gtag = 'not-a-function';
    expect(() => trackPaywallViewed()).not.toThrow();
  });
});

// ─── account_created: the two guards ────────────────────────────────────────

describe('trackAccountCreated — isNewUser guard', () => {
  const newUser = {
    uid: 'u1',
    metadata: { creationTime: 'Tue, 04 Aug 2026 19:13:06 GMT', lastSignInTime: 'Tue, 04 Aug 2026 19:13:06 GMT' },
  };
  const returningUser = {
    uid: 'u2',
    metadata: { creationTime: 'Tue, 04 Aug 2026 19:13:06 GMT', lastSignInTime: 'Fri, 07 Aug 2026 09:00:00 GMT' },
  };
  const claimOk = jest.fn(async () => true);

  beforeEach(() => claimOk.mockClear());

  it('fires for a genuinely new user', async () => {
    const gtag = installGtag();
    const fired = await trackAccountCreated('google', {
      isNewUser: true,
      user: newUser,
      claimMilestone: claimOk,
    });

    expect(fired).toBe(true);
    expect(gtag).toHaveBeenCalledWith('event', 'account_created', { method: 'google' });
  });

  it.each(['email', 'google', 'apple'] as const)('supports method %s', async (method) => {
    const gtag = installGtag();
    await trackAccountCreated(method, { isNewUser: true, user: newUser, claimMilestone: claimOk });
    expect(gtag).toHaveBeenCalledWith('event', 'account_created', { method });
  });

  it('does NOT fire when an existing Google user signs in via /signup', async () => {
    const gtag = installGtag();
    const fired = await trackAccountCreated('google', {
      isNewUser: false,
      user: returningUser,
      claimMilestone: claimOk,
    });

    expect(fired).toBe(false);
    expect(gtag).not.toHaveBeenCalled();
    // Cheap local guard — never even reaches Firestore.
    expect(claimOk).not.toHaveBeenCalled();
  });

  it('falls back to creationTime === lastSignInTime when isNewUser is absent', async () => {
    const gtag = installGtag();

    const firedNew = await trackAccountCreated('apple', { user: newUser, claimMilestone: claimOk });
    expect(firedNew).toBe(true);

    gtag.mockClear();
    const firedReturning = await trackAccountCreated('apple', {
      user: returningUser,
      claimMilestone: claimOk,
    });
    expect(firedReturning).toBe(false);
    expect(gtag).not.toHaveBeenCalled();
  });

  it('does not fire when neither isNewUser nor usable timestamps are available', async () => {
    const gtag = installGtag();
    const fired = await trackAccountCreated('email', { user: { uid: 'u3' }, claimMilestone: claimOk });
    expect(fired).toBe(false);
    expect(gtag).not.toHaveBeenCalled();
  });
});

describe('trackAccountCreated — shared milestone guard', () => {
  const newUser = {
    uid: 'u1',
    metadata: { creationTime: 'X', lastSignInTime: 'X' },
  };

  it('does not fire when the milestone was already claimed (e.g. by mobile)', async () => {
    const gtag = installGtag();
    const claimed = jest.fn(async () => false);

    const fired = await trackAccountCreated('email', {
      isNewUser: true,
      user: newUser,
      claimMilestone: claimed,
    });

    expect(fired).toBe(false);
    expect(gtag).not.toHaveBeenCalled();
    expect(claimed).toHaveBeenCalledWith('u1', 'accountCreated');
  });

  it('does not fire when the guard write fails — retries next time instead', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    const gtag = installGtag();
    const boom = jest.fn(async () => {
      throw new Error('offline');
    });

    const fired = await trackAccountCreated('email', {
      isNewUser: true,
      user: newUser,
      claimMilestone: boom,
    });

    expect(fired).toBe(false);
    expect(gtag).not.toHaveBeenCalled();
  });

  it('fires unguarded when there is no uid, rather than losing the event', async () => {
    const gtag = installGtag();
    const claim = jest.fn(async () => true);

    const fired = await trackAccountCreated('email', {
      isNewUser: true,
      user: { metadata: { creationTime: 'X', lastSignInTime: 'X' } },
      claimMilestone: claim,
    });

    expect(fired).toBe(true);
    expect(claim).not.toHaveBeenCalled();
    expect(gtag).toHaveBeenCalledWith('event', 'account_created', { method: 'email' });
  });

  it('never throws even with no gtag and no user', async () => {
    await expect(trackAccountCreated('email', { isNewUser: true })).resolves.toBe(true);
  });
});
