/**
 * Redeem Promo Code API Route
 * POST /api/promo/redeem
 *
 * Validates the promo code, then creates a Stripe Checkout session with
 * trial_period_days equal to the promo duration. This collects a credit card
 * upfront (charges $0 today) and starts billing automatically when the
 * promo period ends.
 */

import { NextRequest, NextResponse } from 'next/server';
import { getAuth } from 'firebase-admin/auth';
import { initializeFirebaseAdmin } from '@/services/firebaseAdmin';
import { FieldValue } from 'firebase-admin/firestore';
import { stripe, STRIPE_PRICE_IDS } from '@/lib/stripe';
import { upsertLoopsContact } from '@/services/loopsService';
import { promoCodeLookupCandidates } from '@/lib/promoCode';

export async function POST(request: NextRequest) {
  try {
    // Verify Firebase ID token
    const authHeader = request.headers.get('authorization');
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
    if (!token) {
      return NextResponse.json({ success: false, message: 'Not authenticated' }, { status: 401 });
    }

    initializeFirebaseAdmin();
    let decodedToken;
    try {
      decodedToken = await getAuth().verifyIdToken(token);
    } catch {
      return NextResponse.json({ success: false, message: 'Invalid token' }, { status: 401 });
    }

    const userId = decodedToken.uid;
    const { code, billingPeriod, successUrl, cancelUrl, customerEmail } = await request.json();

    // Normalization is byte-exact with the mobile app (lib/promoCode.ts). Because
    // that shared normalizer is pinned to the legacy CADDY-PRO- prefix while live
    // inventory is COPPER-PRO-, try each candidate document ID in order.
    const candidates = promoCodeLookupCandidates(code);
    if (candidates.length === 0) {
      return NextResponse.json({ success: false, message: 'No code provided' }, { status: 400 });
    }

    const { getAdminDb } = await import('@/services/firebaseAdmin');
    const db = getAdminDb();

    // Look up and validate promo code — first candidate that exists wins.
    let promoRef = db.collection('promoCodes').doc(candidates[0]);
    let promoDoc = null;
    for (const candidate of candidates) {
      const ref = db.collection('promoCodes').doc(candidate);
      const snap = await ref.get();
      if (snap.exists) {
        promoRef = ref;
        promoDoc = snap;
        break;
      }
    }

    if (!promoDoc) {
      return NextResponse.json({ success: false, message: 'Invalid promo code' }, { status: 400 });
    }

    // Everything downstream (redemption record, Stripe metadata, Loops) keys off
    // the document ID that actually resolved, never the raw input.
    const upperCode = promoRef.id;

    const promo = promoDoc.data()!;

    if (!promo.active) {
      return NextResponse.json({ success: false, message: 'This code is no longer active' }, { status: 400 });
    }

    if (promo.maxRedemptions > 0 && promo.currentRedemptions >= promo.maxRedemptions) {
      return NextResponse.json({ success: false, message: 'This code has been fully redeemed' }, { status: 400 });
    }

    // Check if user already redeemed this code
    const redemptionRef = db.collection('promoCodes').doc(upperCode).collection('redemptions').doc(userId);
    const existingRedemption = await redemptionRef.get();
    if (existingRedemption.exists) {
      return NextResponse.json({ success: false, message: 'You have already redeemed this code' }, { status: 400 });
    }

    // Determine trial days from promo code
    const trialDays = promo.durationDays || 365;

    // Get the price ID (default to annual)
    const period = billingPeriod === 'monthly' ? 'monthly' : 'annual';
    const priceId = STRIPE_PRICE_IDS.pro[period];

    // Create Stripe Checkout session with promo trial period
    const session = await stripe.checkout.sessions.create({
      customer_email: customerEmail || decodedToken.email,
      line_items: [
        {
          price: priceId,
          quantity: 1,
        },
      ],
      mode: 'subscription',
      success_url: successUrl || `${request.nextUrl.origin}/dashboard?promo_redeemed=true`,
      cancel_url: cancelUrl || `${request.nextUrl.origin}/redeem?code=${upperCode}&canceled=true`,
      subscription_data: {
        trial_period_days: trialDays,
        metadata: {
          userId,
          plan: 'pro',
          billingPeriod: period,
          promoCode: upperCode,
          source: 'promo_code',
        },
      },
      metadata: {
        userId,
        plan: 'pro',
        billingPeriod: period,
        promoCode: upperCode,
        source: 'promo_code',
      },
      payment_method_types: ['card'],
      // Said again next to the button that saves the card.
      custom_text: {
        submit: {
          message:
            `Free for ${trialDays} days, then your plan renews automatically at the price shown ` +
            'unless you cancel before then. Cancel any time on copperlinegolf.com in Settings, Subscription.',
        },
      },
    });

    // Mark the promo code as used (increment count + record redemption)
    const batch = db.batch();
    batch.update(promoRef, {
      currentRedemptions: FieldValue.increment(1),
    });
    batch.set(redemptionRef, {
      userId,
      redeemedAt: new Date(),
      stripeSessionId: session.id,
      durationDays: trialDays,
    });
    await batch.commit();

    // Attribute this contact in Loops so QR/promo signups can be segmented and
    // welcomed differently. A promo doc can set signupSource:'qr' for QR-
    // distributed codes; everything else counts as 'promo'. Best-effort.
    await upsertLoopsContact(customerEmail || decodedToken.email, {
      signupSource: promo.signupSource === 'qr' ? 'qr' : 'promo',
      promoCode: upperCode,
    });

    return NextResponse.json({
      success: true,
      url: session.url,
      sessionId: session.id,
    });
  } catch (error: any) {
    console.error('[Promo Redeem] Error:', error);
    return NextResponse.json(
      { success: false, message: error.message || 'Something went wrong. Please try again.' },
      { status: 500 }
    );
  }
}
