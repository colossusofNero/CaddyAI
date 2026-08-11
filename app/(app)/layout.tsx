'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/hooks/useAuth';
import { useSubscription } from '@/hooks/useSubscription';
import { doc, getDoc, setDoc, getFirestore } from 'firebase/firestore';
import { getApps } from 'firebase/app';
import { firebaseService } from '@/services/firebaseService';
import { initializeNewUser } from '@/services/initializationService';
import { getUserMetadata } from '@/services/authService';
import { resolveTrialAnchor } from '@/lib/trialStatus';
import { createFirestoreAnchorStore } from '@/lib/trialAnchorStore';
import {
  trackPaywallViewed,
  trackPurchaseCompleted,
  trackTrialAnchorUnreadable,
} from '@/lib/analytics/funnelEvents';
import type { UserProfile } from '@/src/types/user';

const POLL_INTERVAL_MS = 2000;
const MAX_POLL_ATTEMPTS = 10;

// Users created on/after this cutoff must complete the profile walkthrough
// before accessing the app. Older accounts see a dismissible reminder banner
// instead, so we don't disrupt existing users who signed up before the
// walkthrough existed.
//
// Account age is measured from Firebase Auth `metadata.creationTime`, never the
// Firestore `createdAt` — zombie-state recovery (services/authService.ts:86) can
// stamp the Firestore value days late, which would flip this decision for an
// account that is actually old. See lib/trialStatus.ts for the same reasoning
// applied to trials.
const ONBOARDING_REQUIRED_AFTER = new Date('2026-04-15T00:00:00Z').getTime();
const BANNER_DISMISS_KEY = 'onboarding-banner-dismissed';

function Spinner() {
  return (
    <div className="min-h-screen flex items-center justify-center">
      <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
    </div>
  );
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<Spinner />}>
      <AppGate>{children}</AppGate>
    </Suspense>
  );
}

function AppGate({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { user, loading: authLoading } = useAuth();
  const { subscription, isLoading: subLoading, getSubscriptionStatus } = useSubscription();
  const [subscriptionChecked, setSubscriptionChecked] = useState(false);
  const [profileEnsured, setProfileEnsured] = useState(false);
  const [profileStatus, setProfileStatus] = useState<{ complete: boolean; isNewAccount: boolean } | null>(null);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const pollCount = useRef(0);
  const pollingRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const purchaseTracked = useRef(false);

  const onOnboardingRoute = pathname === '/onboarding' || pathname?.startsWith('/onboarding/');

  const trialStarted = searchParams.get('trial_started') === 'true' || searchParams.get('promo_redeemed') === 'true';

  // Any of the three markers Stripe Checkout can return with.
  const returnedFromCheckout = trialStarted || searchParams.get('success') === 'true';

  // Fetch subscription once user is available
  useEffect(() => {
    if (!user) return;

    getSubscriptionStatus().then(() => {
      setSubscriptionChecked(true);
    });
  }, [user]); // eslint-disable-line react-hooks/exhaustive-deps

  // Polling logic when trial_started=true and no active subscription yet
  useEffect(() => {
    if (!subscriptionChecked) return;
    if (!user) return;
    if (subscription?.hasActiveSubscription) return;
    if (!trialStarted) return;
    if (pollCount.current >= MAX_POLL_ATTEMPTS) return;

    pollingRef.current = setTimeout(async () => {
      pollCount.current += 1;
      await getSubscriptionStatus();
      setSubscriptionChecked(true);
    }, POLL_INTERVAL_MS);

    return () => {
      if (pollingRef.current) clearTimeout(pollingRef.current);
    };
  }, [subscriptionChecked, subscription, user, trialStarted]); // eslint-disable-line react-hooks/exhaustive-deps

  // Emit purchase_completed once, when the user lands back from Stripe Checkout
  // and the subscription has actually been confirmed by the webhook. Firing on
  // arrival alone would over-count abandoned or failed checkouts.
  useEffect(() => {
    if (purchaseTracked.current) return;
    if (!returnedFromCheckout) return;
    if (!subscription?.hasActiveSubscription) return;

    purchaseTracked.current = true;
    // Mobile identifies products as e.g. "pro_annual"; match that rather than
    // exposing a Stripe price ID, which mobile has no equivalent for.
    trackPurchaseCompleted(`${subscription.plan}_${subscription.billingPeriod}`);
  }, [returnedFromCheckout, subscription]);

  // Ensure a default profile exists so the app is functional.
  // QR code / promo users land here without having gone through onboarding.
  useEffect(() => {
    if (!user) return;
    if (profileEnsured) return;

    const ensureProfile = async () => {
      try {
        const db = getFirestore(getApps()[0]);
        const now = Date.now();

        // Check all three profile collections the mobile + web apps may read from
        const [profilesSnap, userProfilesSnap, playerProfilesSnap] = await Promise.all([
          getDoc(doc(db, 'profiles', user.uid)),
          getDoc(doc(db, 'userProfiles', user.uid)),
          getDoc(doc(db, 'playerProfiles', user.uid)),
        ]);

        const needsAnyProfile = !profilesSnap.exists() || !userProfilesSnap.exists() || !playerProfilesSnap.exists();

        if (needsAnyProfile) {
          console.log('[AppGate] Missing profile doc(s) — creating defaults for', user.uid);

          const defaults = {
            userId: user.uid,
            dominantHand: 'right',
            handicap: 18,
            typicalShotShape: 'straight',
            height: 70,
            curveTendency: 0,
            createdAt: now,
            updatedAt: now,
          };

          // Also build the PlayerProfile shape the mobile app expects
          const playerProfileDefaults = {
            userId: user.uid,
            dominantHand: 'Right',
            handicap: 18,
            naturalShot: 'Straight',
            shotHeight: 'Medium',
            yardsOfCurve5i: 0,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          };

          // Write to all collections in parallel — only those that are missing
          const writes: Promise<void>[] = [];
          if (!profilesSnap.exists()) {
            writes.push(setDoc(doc(db, 'profiles', user.uid), defaults));
          }
          if (!userProfilesSnap.exists()) {
            writes.push(setDoc(doc(db, 'userProfiles', user.uid), defaults));
          }
          if (!playerProfilesSnap.exists()) {
            writes.push(setDoc(doc(db, 'playerProfiles', user.uid), playerProfileDefaults));
          }
          await Promise.all(writes);

          // Initialize clubs/shots/preferences if this is a brand new user
          if (!profilesSnap.exists()) {
            await initializeNewUser(user.uid, defaults as UserProfile);
          }

          console.log('[AppGate] Default profile(s) + clubs/shots created');
        }
      } catch (err) {
        console.error('[AppGate] Failed to ensure profile:', err);
      } finally {
        setProfileEnsured(true);
      }
    };

    ensureProfile();
  }, [user, profileEnsured]);

  // Auth redirect
  useEffect(() => {
    if (!authLoading && !user) {
      router.replace('/login');
    }
  }, [authLoading, user, router]);

  // Hydrate banner-dismissed state from localStorage
  useEffect(() => {
    if (typeof window === 'undefined' || !user) return;
    setBannerDismissed(window.localStorage.getItem(`${BANNER_DISMISS_KEY}:${user.uid}`) === '1');
  }, [user]);

  // Fetch users/{uid} metadata on every pathname change AND make the redirect
  // decision inside the same closure with the fresh data. We can't split fetch
  // and redirect into separate effects: when pathname flips from /onboarding to
  // /dashboard, both effects fire in the same phase and the redirect effect
  // reads stale profileStatus (still showing complete=false from before save),
  // bouncing the user back to /onboarding right after they finish setup.
  useEffect(() => {
    if (!user) return;
    if (!profileEnsured) return;
    setProfileStatus(null);
    let cancelled = false;
    (async () => {
      // Anchor account age on Auth, not Firestore. resolveTrialAnchor owns the
      // Auth-first precedence, records the shared `firstSeenAt` fallback, and
      // emits trial_anchor_unreadable (once per session) when Auth is unreadable.
      const anchor = await resolveTrialAnchor(user, createFirestoreAnchorStore(), {
        onAnchorUnreadable: trackTrialAnchorUnreadable,
      });

      // Only an 'auth' anchor says anything about account AGE. A firstSeenAt
      // anchor records when we first saw this browser, which for an old account
      // is today — using it would wrongly classify them as new and wall them.
      // So treat a fallback anchor as "age unknown" and fall through to
      // Firestore, then to admit.
      const authCreatedMs = anchor.source === 'auth' ? anchor.anchorMs : null;

      let meta: Awaited<ReturnType<typeof getUserMetadata>> = null;
      let readFailed = false;
      try {
        meta = await getUserMetadata(user.uid);
      } catch (err) {
        // Fail open: a transient read failure must never wall a paying or
        // trialing user out of the dashboard.
        readFailed = true;
        console.error('[AppGate] users/{uid} read failed — admitting (fail open):', err);
      }
      if (cancelled) return;

      const createdMs =
        authCreatedMs ??
        (meta?.createdAt ? new Date(meta.createdAt).getTime() : null);
      const isNewAccount =
        createdMs !== null && Number.isFinite(createdMs) && createdMs >= ONBOARDING_REQUIRED_AFTER;

      // The shared cross-platform flag. `onboardingComplete` is true when
      // onboarding was completed OR skipped, on web OR mobile — any of those
      // unlocks the dashboard. `profileComplete` is still honoured so accounts
      // that finished setup before the shared flag existed aren't re-walled.
      const complete = !!meta?.onboardingComplete || !!meta?.profileComplete;

      setProfileStatus({ complete, isNewAccount });

      // Fail open in every ambiguous case:
      //  - the read errored            → admit
      //  - the user doc is missing     → admit (zombie recovery will repair it)
      //  - account predates the cutoff → admit (banner instead of wall)
      const shouldWall = !readFailed && meta !== null && isNewAccount && !complete;

      // Redirect happens here — with fresh data, never stale — so a user who
      // just wrote the flag and routed to /dashboard won't get bounced back.
      if (!onOnboardingRoute && shouldWall) {
        router.replace('/onboarding');
      }
    })();
    return () => { cancelled = true; };
  }, [user, profileEnsured, pathname, onOnboardingRoute, router]);

  const dismissBanner = () => {
    if (typeof window !== 'undefined' && user) {
      window.localStorage.setItem(`${BANNER_DISMISS_KEY}:${user.uid}`, '1');
    }
    setBannerDismissed(true);
  };

  const showLegacyBanner =
    !!profileStatus &&
    !profileStatus.complete &&
    !profileStatus.isNewAccount &&
    !bannerDismissed &&
    !onOnboardingRoute;

  // Subscription redirect (after exhausting polls or no trial_started)
  useEffect(() => {
    if (!subscriptionChecked) return;
    if (!user) return;
    if (subscription?.hasActiveSubscription) return;

    const exhaustedPolling = trialStarted && pollCount.current >= MAX_POLL_ATTEMPTS;
    const noPollingNeeded = !trialStarted;

    if (exhaustedPolling || noPollingNeeded) {
      // This is the trial-expired / no-subscription gate — the paywall.
      trackPaywallViewed();
      router.replace('/start-trial');
    }
  }, [subscriptionChecked, subscription, user, trialStarted, router]);

  // Show spinner while auth is loading
  if (authLoading) return <Spinner />;

  // Show spinner while we wait for the user (pre-redirect)
  if (!user) return <Spinner />;

  // Show spinner while subscription is loading or not yet checked
  if (!subscriptionChecked || subLoading) return <Spinner />;

  // Show spinner while polling after trial_started
  if (trialStarted && !subscription?.hasActiveSubscription && pollCount.current < MAX_POLL_ATTEMPTS) {
    return <Spinner />;
  }

  // Active subscription — render app (with legacy reminder banner if applicable)
  if (subscription?.hasActiveSubscription) {
    return (
      <>
        {showLegacyBanner && (
          <div className="w-full bg-primary/10 border-b border-primary/40 text-text-primary">
            <div className="max-w-6xl mx-auto px-4 py-2 flex items-center justify-between gap-3 text-sm">
              <span>
                Finish your golf profile so Copperline can give you accurate recommendations.{' '}
                <Link href="/onboarding" className="underline font-medium text-primary">Complete setup</Link>
              </span>
              <button
                type="button"
                onClick={dismissBanner}
                aria-label="Dismiss"
                className="text-text-muted hover:text-text-primary px-2"
              >
                ✕
              </button>
            </div>
          </div>
        )}
        {children}
      </>
    );
  }

  // Redirecting — show spinner
  return <Spinner />;
}
