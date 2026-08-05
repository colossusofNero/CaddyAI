# Signup & Login — How It Works and What We Changed

Reference for the web account lifecycle: how someone gets in, what gets created,
what can block them, and the changes made on 2026-08-04/05 to cut friction at the
top of the funnel.

Last updated: 2026-08-05.

---

## 1. The three ways in

| Path | Entry | Lands on | Notes |
|---|---|---|---|
| **Organic** | `/signup` | `/start-trial` | Default redirect; `?redirect=` overrides |
| **Promo / QR** | `/redeem?code=X` | Stripe Checkout (365-day trial) | Poker chips, QR cards |
| **Returning** | `/login` | `/dashboard` | Honors `?redirect=` |

### Organic signup

`app/signup/page.tsx` — email/password, Google, or Apple.

- **Google / Apple** go straight through: popup → `router.push(redirectTo)`.
- **Email/password** shows an "Account Created!" interstitial with a Continue
  button rather than auto-advancing (`app/signup/page.tsx:174`). One extra click,
  but it also carries the promo branch, which needs the ID token before it can
  reach Checkout.

### Promo / QR redemption

`/redeem?code=X` → sign in → `POST /api/promo/check` → `POST /api/promo/redeem`
→ Stripe Checkout with `trial_period_days` from the promo doc (365).

Promo codes are **Firestore documents** in `promoCodes/{CODE}` — they are *not*
Stripe promotion codes. This distinction caused a live support issue; see §5.

### Returning login

`app/login/page.tsx` — same three providers. Already-signed-in users skip the
form entirely (`app/login/page.tsx:39`), which matters when returning from
Stripe Checkout.

---

## 2. Auth mechanics

Firebase Auth client SDK throughout. `services/authService.ts` wraps it,
`hooks/useAuth.tsx` exposes it as context.

**Providers:** email/password, Google (`signInWithPopup`), Apple
(`OAuthProvider('apple.com')`).

**Account creation** (`authService.ts:27`) deliberately splits critical from
non-critical work. Creating the Firebase Auth user is the only step allowed to
fail the signup. `updateProfile`, `sendEmailVerification`, and the
`users/{uid}` document are each wrapped in their own try/catch — a Firestore
hiccup can't strand someone with no account.

**Zombie-state recovery** (`authService.ts:86`): if `users/{uid}` is missing at
sign-in, it's recreated on the spot. This is what makes the split above safe.

**Email verification is sent but never enforced.** Nothing in the web app checks
`emailVerified`. Intentional for friction, worth knowing before you build
anything that assumes a verified address.

**Session handling:**

- Firebase keeps tokens in IndexedDB, not cookies. `useAuth` mirrors an
  `auth-token=1` cookie purely so Edge middleware can see auth state. It is written
  from `onIdTokenChange`, so it is refreshed on token rotation and cannot lapse
  mid-session.
- **Auto sign-out after 24 hours of inactivity** (`INACTIVITY_TIMEOUT_MS` in
  `hooks/useAuth.tsx`), reset by mouse/key/touch/scroll/click.

**Password rules are asymmetric:** signup demands 8+ chars with upper, lower,
and a digit (`app/signup/page.tsx`); login only validates 6+
(`app/login/page.tsx:23`). Correct as-is — accounts created on mobile under
older rules must still be able to log in.

---

## 3. What exists after signup

| Document | Written by | Contents |
|---|---|---|
| `users/{uid}` | `createUserMetadata` | email, displayName, `onboardingComplete`, `profileComplete`, `clubsComplete` (all false) |
| `profiles/{uid}` | AppGate | Defaults: right-handed, 18 handicap, straight |
| `userProfiles/{uid}` | AppGate | Same shape, web readers |
| `playerProfiles/{uid}` | AppGate | Mobile-app shape |
| clubs / shots / preferences | `initializeNewUser` | Defaults, first visit only |
| `subscriptions/{uid}` | Stripe webhook | Promo/Stripe subscription state |

Subscription fields on `users/{uid}` are **server-only** — Firestore rules block
client writes, so they arrive via webhook or Cloud Function.

AppGate creating three parallel profile docs is deliberate: promo and QR users
reach the app without passing through onboarding, and the mobile app reads a
different shape than the web app.

---

## 4. What can block someone

Two layers, and they enforce different things.

### Middleware (`middleware.ts`) — first line

Cookie **presence** check only; the Edge runtime can't run Firebase Admin, so no
token verification happens here.

- Unauthenticated → protected route ⇒ `/login?redirect=<path>`
- Cookie present → `/login` or `/signup` ⇒ `/dashboard` (or `?redirect`)
- Also sets CSP, HSTS, COOP, and friends

### AppGate (`app/(app)/layout.tsx`) — real enforcement

1. **Auth** — no user ⇒ `/login`
2. **Profile bootstrap** — creates any missing profile docs
3. **Onboarding** — accounts created after **2026-04-15** (measured from Auth
   `metadata.creationTime`, not Firestore `createdAt`) that have neither
   `onboardingComplete` nor `profileComplete` are forced to `/onboarding`. Older
   accounts get a dismissible banner instead. `onboardingComplete` is the shared
   cross-platform flag — mobile setting it, on completion *or* skip, unlocks the
   web dashboard. Every ambiguous case admits: read error, missing user doc, or
   pre-cutoff account.
4. **Subscription** — no active subscription ⇒ `/start-trial`

Step 4 has a race guard worth knowing about: arriving with `?trial_started=true`
or `?promo_redeemed=true` makes AppGate poll 10× at 2s intervals (20s) waiting
for the Stripe webhook to write the subscription. Without it, users would bounce
back to `/start-trial` immediately after paying.

Access is granted when `getSubscriptionStatusAdmin` finds either a Stripe
subscription on `users/{uid}.subscription` or a promo subscription on
`subscriptions/{uid}` — status `active` or `trialing`, end date in the future.
When both exist, the later end date wins.

---

## 5. Changes made in this session

### Trial: 14 → 30 days, no card required

The headline change. Stripe Checkout no longer asks for a card to start a trial.

```
services/subscriptionService.ts
  payment_method_collection: 'if_required'        ← nothing due today, so no card fields
  subscription_data.trial_settings
    .end_behavior.missing_payment_method: 'cancel' ← trial ends ⇒ subscription cancels

lib/stripe.ts        trialPeriodDays: 30
lib/trialConfig.ts   TRIAL_PERIOD_DAYS = 30       ← new, client-safe mirror
```

`lib/stripe.ts` initializes the secret-key client and must never reach a client
bundle, hence the separate `lib/trialConfig.ts` for page copy. **The two numbers
must be kept in sync.**

"Block them after the trial" needed no new code: Stripe cancels at day 30 when no
payment method is on file, `customer.subscription.deleted` fires, and
`handleSubscriptionDeleted` already downgrades both subscription documents to
`plan: free, status: canceled` and syncs Loops for win-back. It works because
`userId` is set in the subscription metadata, which that handler reads.

### The promo-code trap

`allow_promotion_codes` was `true` on the normal checkout, rendering a Stripe
promo field that **rejects every `COPPER-PRO-*` code** — those live in Firestore,
and the Stripe account has no promotion codes at all. A real user hit this, gave
up on the code, and pushed through the wrong checkout onto a 14-day trial with a
$79.99 charge pending. Now `false`.

### Promo codes are trimmed before lookup

`/api/promo/check` and `/api/promo/redeem` did `code.toUpperCase()` without
`.trim()`. A pasted code with a trailing space is a different Firestore document
ID and failed as "Invalid promo code". Normalization also moved above the empty
check, so a whitespace-only code returns a clean 400 instead of throwing a 500 on
`doc('')`.

### Copy

30 days across `app/pricing`, `app/signup`, `app/start-trial`,
`app/[locale]/start-trial`, and the six trial keys in all 11 `messages/*.json`
locales. Pages read `TRIAL_PERIOD_DAYS` rather than hardcoding; locale JSON still
carries a literal (next-intl messages are static).

Also corrected a statement that is now false: start-trial promised *"Your card
will be charged $X after your 14-day free trial ends"* when no card is collected.
The pricing page had been advertising "no credit card required" all along — the
code now matches the promise instead of contradicting it.

Seed scripts (`scripts/seed-marketing-phase2b.cjs`, `phase2c.cjs`) and
`scripts/create-stripe-products.js` were updated too — re-running them would
otherwise have quietly reverted the copy and recreated 14-day price defaults.

**23 files changed. Typecheck and `npm run build` both pass.**

---

## 6. Resolved in the 2026-08-05 roadblock pass

- **Password recovery now exists.** `/forgot-password` (both route trees) with
  logic in `components/auth/ForgotPasswordForm.tsx`. The confirmation is identical
  whether or not the account exists, so the form is not an account-existence
  oracle. Previously the "Forgot password?" button discarded the state it set and
  no reset UI ever rendered.
- **Trials anchor on Auth `creationTime`** (`lib/trialStatus.ts`), never Firestore
  `createdAt`, which zombie-state recovery can stamp days late. AppGate's
  account-age check was fixed the same way.
- **Onboarding reads the shared flag** `users/{uid}.onboardingComplete`, written by
  web or mobile, on completion or skip — and fails open on read errors.
- **The cookie/listener mismatch is fixed** — `onIdTokenChange` now refreshes the
  middleware cookie on token rotation.
- **Idle sign-out raised to 24 hours** from 30 minutes.
- **Promo codes share one normalization contract** with mobile (`lib/promoCode.ts`).
- **Funnel analytics** emit a cross-platform event contract
  (`lib/analytics/funnelEvents.ts`).

## 7. Open items

- **Onboarding is still mandatory** for accounts created after 2026-04-15 —
  `/dashboard` is unreachable until the profile is saved (though a skip now counts,
  and any read failure admits).
- **Stripe Checkout is still a redirect**, even with no card fields. True
  one-click means creating the trial subscription server-side.
- **Mobile trials are still 14 days** — Apple IAP and Google Play durations are
  store-console settings, not in this repo.
- **The promo flow still collects a card** for the 365-day free year. Same
  roadblock, but the card is what auto-converts them to paid after the year — a
  revenue call, not an oversight.
- **Email verification is sent but never enforced** (unchanged, intentional).

---

## 8. Deploy status

**Everything in §5 is committed to the working tree only — not deployed.** The
live site still shows a 14-day trial, still demands a card, and still renders the
promo field that misled the user described above. Ship before the next QR or
poker-chip distribution.

## 9. Related

- `scripts/record-promo-redemption.cjs` — backfills redemption bookkeeping when a
  code is honored out-of-band (e.g. a trial extended by hand in the Stripe
  Dashboard). Dry run by default; `--apply` to write.
- `docs/loops/EMAIL-SETUP.md` — lifecycle email wiring, including trial-ending
  and win-back automations that read the fields described in §4.
