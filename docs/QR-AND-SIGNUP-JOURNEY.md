# Signup & Poker-Chip QR — The Complete Journey

What actually happens, step by step, when someone joins Copperline Golf — either by
signing up normally or by scanning a poker chip.

Companion to [`SIGNUP-AND-LOGIN.md`](./SIGNUP-AND-LOGIN.md), which covers the auth
mechanics. This document follows the two journeys end to end and names every place
they can break.

Last updated: 2026-08-10. Reflects `feat/funnel-v2-mobile-contract-parity`
(unmerged) on top of PR #2.

---

## The two paths at a glance

| | **Organic signup** | **Poker chip / QR** |
|---|---|---|
| Entry | `/signup` | `/redeem?code=COPPER-PRO-XXXXXXXX` |
| What they get | **30-day** free trial | **365-day** free year |
| Card required? | **No** | **Yes** |
| Lands on | `/onboarding?trial_started=true` | `/dashboard?promo_redeemed=true` |
| Ends how | Cancels at day 30 unless a card is added | Renews at $79.99/yr after the free year |

The asymmetry is deliberate. The trial is a no-commitment try; the chip is a gift
that converts to a paying subscription, so the card is what makes that conversion
automatic.

---

## Journey A — Organic signup

```
/signup
  ├─ Google / Apple  ──► popup ──────────────────┐
  └─ Email + password ──► "Account Created!" ──► Continue
                                                 │
                                                 ▼
                                          /start-trial
                                    (30 days free, no card)
                                                 │
                                                 ▼
                                       Stripe Checkout
                            ┌── no card fields: nothing due today ──┐
                                                 │
                                                 ▼
                              /onboarding?trial_started=true
                                                 │
                                    AppGate polls for the webhook
                                       (10 attempts, 2s apart)
                                                 │
                                                 ▼
                                    Onboarding ──► /dashboard
```

### Step by step

1. **`/signup`** — three providers. Default redirect is `/start-trial`;
   `?redirect=` overrides it (this is how the QR path returns, see Journey B).
2. **Account creation** (`services/authService.ts:28`) splits critical from
   non-critical work. Only creating the Firebase Auth user can fail the signup —
   display name, verification email, and the `users/{uid}` document are each
   independently wrapped. A Firestore hiccup cannot strand someone without an
   account, and `signIn` repairs a missing document later ("zombie-state
   recovery", `authService.ts:86`).
3. **`account_created` fires** — but only for a genuinely new account. Two guards:
   `isNewUser` from `getAdditionalUserInfo`, then the shared Firestore
   `users/{uid}.milestones.accountCreated` marker. An existing Google user
   signing in through `/signup` does not count, and a user already counted on
   mobile is not counted again.
4. **Email/password shows an interstitial** rather than auto-advancing
   (`app/signup/page.tsx:178`). One extra click; it also carries the promo branch,
   which needs an ID token before it can reach Checkout.
5. **`/start-trial`** — 30 days, no card. `payment_method_collection: 'if_required'`
   means Stripe renders no card fields because nothing is due today
   (`services/subscriptionService.ts`).
6. **Trial end behaviour is set up front** —
   `trial_settings.end_behavior.missing_payment_method: 'cancel'`. At day 30 with
   no card, Stripe cancels, `customer.subscription.deleted` fires, and
   `handleSubscriptionDeleted` downgrades both subscription documents to
   `plan: free`. Access ends; nothing is charged.
7. **Return to `/onboarding?trial_started=true`** — AppGate polls 10× at 2s
   intervals waiting for the webhook to write `subscriptions/{uid}`. Without this
   the user would bounce straight back to `/start-trial` after paying.
8. **`purchase_completed` fires once**, ref-guarded, only after the subscription is
   confirmed — so abandoned checkouts don't inflate it.
9. **Onboarding**, then `/dashboard`.

---

## Journey B — Poker chip / QR

This is the path that has caused real support tickets, so it is worth reading in
full.

### What's on the chip

Both the physical chips (`scripts/generate-poker-chip-pdf.js:182`) and the digital
QR images (`scripts/generate-digital-qr.js:108`) encode exactly:

```
https://copperlinegolf.com/redeem?code=COPPER-PRO-XXXXXXXX
```

The code is 8 random hex characters. Generation writes the Firestore document and
renders the QR in the same run, so a printed chip always has a matching record:

```
promoCodes/COPPER-PRO-XXXXXXXX
  active: true          durationDays: 365
  maxRedemptions: 1     currentRedemptions: 0
  batch: "poker-chip"   expiresAt: null
```

### The flow

```
Scan chip ──► /redeem?code=COPPER-PRO-XXXXXXXX
                        │
              ┌─────────┴─────────┐
         not signed in        signed in
              │                   │
     Google / Apple /             │
     "Sign up with email"         │
     (?redirect back to           │
      /redeem?code=…)             │
              └─────────┬─────────┘
                        ▼
              POST /api/promo/check
        (auth required; resolves the real
         document ID; echoes it back)
                        │
                        ▼
         "Valid Code!  COPPER-PRO-XXXXXXXX
          365 days of Copperline Golf Pro"
                        │
              Continue to Payment Setup
                        ▼
              POST /api/promo/redeem
         • re-validates, checks not already
           redeemed by this user
         • Stripe Checkout, trial_period_days
           = 365, card collected, $0 today
         • increments currentRedemptions
         • writes redemptions/{uid}
         • upserts Loops contact (signupSource: qr)
                        │
                        ▼
              Stripe Checkout (card entry)
                        │
                        ▼
         /dashboard?promo_redeemed=true
              AppGate polls for webhook
                        │
                        ▼
                    Dashboard
              Pro until <today + 1 year>
```

### Step by step

1. **Scan** — the QR opens `/redeem?code=…` in the phone's browser. The code is
   read from the query string and tidied (trim, uppercase, strip whitespace).
2. **Sign-in gate** — `/api/promo/check` requires a Firebase ID token, so the code
   cannot be validated anonymously. Not signed in, the page shows Google, Apple,
   and email options plus a "How it works" panel. The email links carry
   `?redirect=/redeem?code=…` so the user comes straight back.
3. **A QR drop-zone is also offered** — someone who photographed the chip instead
   of scanning it can upload the image, and `lib/qrDecode.ts` extracts the code.
4. **Validation** (`/api/promo/check`) checks the document exists, `active`,
   redemptions remaining, and not expired. It resolves the code through
   `promoCodeLookupCandidates` and **echoes back the document ID that actually
   matched**, which the confirmation step displays — so the user sees exactly what
   is about to be redeemed.
5. **Redemption** (`/api/promo/redeem`) creates a Stripe Checkout session with
   `trial_period_days: 365`, records the redemption, and attributes the contact in
   Loops as `signupSource: 'qr'`.
6. **Card entry** — unlike the 30-day trial, this path *does* ask for a card. $0 is
   charged today; the card is what auto-converts them to $79.99/yr after the free
   year.
7. **Return** to `/dashboard?promo_redeemed=true`, same webhook polling as
   Journey A. `promo_redeemed` and `purchase_completed` both fire.

### Code normalization — one contract, two prefixes

Codes are normalized identically on web and in the app. The shared spec, ported
byte-exact from mobile (`lib/promoCode.ts`, pinned by a verbatim copy of mobile's
contract test):

1. trim → 2. uppercase → 3. strip **all** whitespace (**hyphens preserved**) →
4. already `CADDY-PRO-`? return it → 5. bare 8 alphanumerics? rebuild with the
prefix → 6. otherwise pass through.

So all of these reach the same document: `COPPER-PRO-2CCAB99B`,
`copper-pro-2ccab99b`, `  COPPER-PRO- 2CCA B99B  `.

**The wrinkle:** web and mobile share one Firestore collection, and it holds

| Prefix | Count | |
|---|---|---|
| `COPPER-PRO-` | 3,581 | every chip and QR in circulation |
| `CADDY-PRO-` | 26 | legacy, pre-rebrand |

Mobile's normalizer rebuilds a bare suffix under `CADDY-PRO-`. Rather than fork the
shared normalizer, web resolves the prefix one layer out:
`promoCodeLookupCandidates` returns the ordered document IDs to try and the API
uses the first that exists. A golfer typing just the 8 characters off a small chip
therefore still lands on the right code.

---

## Where it goes wrong

Ordered by how often it actually bites.

### 1. Entering the code in Stripe's promo box — **fixed, not deployed**

The failure that cost a real redemption. A user reached the *normal* checkout,
saw Stripe's own "promotion code" field, typed `COPPER-PRO-2CCAB99B`, and got
**"This code is invalid."**

Stripe was right: our codes are Firestore documents, not Stripe promotion codes,
and the Stripe account has **zero** promotion codes configured. Every
`COPPER-PRO-*` code fails there.

Worse, the user then pushed through that checkout and landed on a **14-day trial
with a $79.99 charge pending** instead of a free year. Recovering it needed a
manual trial extension in the Stripe Dashboard plus a backfilled redemption
record.

`allow_promotion_codes` is now `false`, so the box no longer renders. **This is
committed but not deployed** — until it ships, the trap is live.

### 2. Codes entered in the mobile app

The `/redeem` page warns "Do not enter your code as a promo code inside the app."
That warning is load-bearing: mobile's callable hard-rejects anything that isn't
`CADDY-PRO-` with length 18 (`functions/src/promoRedemption.ts:119`), so **mobile
cannot redeem any of the 3,581 `COPPER-PRO-` codes**. Chips must be redeemed on
the web.

This is a mobile-side defect. Web works correctly.

### 3. Deleting an account mid-redemption

If an account is deleted while its holder is mid-flow, the promo code may already
be marked redeemed against the old UID. `scripts/record-promo-redemption.cjs`
backfills the bookkeeping when a code is honoured out of band; a code consumed by
a deleted user needs its `currentRedemptions` and `redemptions/{uid}` reviewed by
hand.

### 4. Non-English speakers

`/[locale]/redeem` **does not use translations** — it renders English regardless of
locale. A French golfer scanning a chip gets `/fr/redeem` showing "Sign in to
activate your free subscription". Same for `/[locale]/start-trial`. Both predate
the current work. Roughly 25–30 keys across 11 locales would close it.

### 5. Forgetting the password on the return trip

Previously fatal: the "Forgot password?" button set state nothing read, so no reset
UI ever rendered and the user had to contact support. `/forgot-password` now
exists, with a confirmation that is identical whether or not the account exists.

---

## What gets written, and where

After a successful chip redemption:

| Document | Contents |
|---|---|
| `users/{uid}` | profile metadata, `subscription` (webhook), `milestones.accountCreated`, onboarding flags |
| `subscriptions/{uid}` | `plan: pro`, `status: trialing`, `promoCode`, `source: promo_code`, `currentPeriodEnd` = +1 year |
| `promoCodes/{CODE}` | `currentRedemptions` incremented |
| `promoCodes/{CODE}/redemptions/{uid}` | `redeemedAt`, `durationDays`, `stripeSessionId` |
| `profiles` / `userProfiles` / `playerProfiles` | defaults, created by AppGate |
| Loops contact | `signupSource: 'qr'`, `promoCode` |

Access is granted when `getSubscriptionStatusAdmin` finds an active or trialing
subscription with a future end date on either `users/{uid}.subscription` (Stripe)
or `subscriptions/{uid}` (promo). When both exist, the later end date wins.

---

## Analytics

Both journeys emit a shared cross-platform contract
(`lib/analytics/funnelEvents.ts`), names matching mobile character-for-character:

| Event | Fires |
|---|---|
| `account_created` | genuine new account only — `isNewUser` + shared milestone marker |
| `onboarding_completed` | completion or skip, with `skipped` |
| `paywall_viewed` | trial-expired / no-subscription gate |
| `purchase_completed` | after checkout is confirmed by the webhook |
| `promo_redeemed` | successful chip redemption |
| `password_reset_requested` | forgot-password submit |
| `trial_anchor_unreadable` | trial grace fallback, once per session |

---

## Before the next chip run

1. **Deploy.** The promo-box fix, the 30-day no-card trial, and the normalization
   parity are all committed and unmerged/undeployed. Shipping the promo-box fix
   matters most — it is the failure that has already cost a redemption.
2. **Fix mobile's prefix**, or keep telling chip holders to redeem on the web.
   3,581 codes are unredeemable in-app today.
3. **Decide on the card requirement** for the chip path. It is the only remaining
   friction in that funnel, and the trade is real: dropping it removes a
   drop-off point but also removes automatic conversion after the free year.
4. **Consider localizing `/[locale]/redeem`** if chips go anywhere non-English.
