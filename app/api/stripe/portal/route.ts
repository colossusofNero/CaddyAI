/**
 * Stripe Customer Portal API Route
 *
 * Creates a Stripe customer portal session for managing subscriptions.
 * POST /api/stripe/portal
 *
 * The customer portal allows users to:
 * - Update payment methods
 * - View billing history
 * - Cancel or update subscriptions
 * - Download invoices
 */

import { NextRequest, NextResponse } from 'next/server';
import { createPortalSession } from '@/services/subscriptionService';
import { getAuth } from 'firebase-admin/auth';
import { getAdminDb, initializeFirebaseAdmin } from '@/services/firebaseAdmin';
import { findOwnCustomerId, safeReturnUrl } from '@/lib/billingAccess';
import { stripe } from '@/lib/stripe';
import type { StripePortalSession } from '@/types/subscription';

export async function POST(request: NextRequest) {
  try {
    // Verify Firebase ID token from Authorization header
    const authHeader = request.headers.get('authorization');
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
    if (!token) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    initializeFirebaseAdmin();
    let decodedToken;
    try {
      decodedToken = await getAuth().verifyIdToken(token);
    } catch {
      return NextResponse.json({ error: 'Invalid or expired token' }, { status: 401 });
    }

    // Always the signed-in person's own billing. Any user or customer number in
    // the request body is ignored.
    const uid = decodedToken.uid;
    const body = await request.json().catch(() => ({}));

    const db = getAdminDb();
    const [subscriptionDoc, userDoc] = await Promise.all([
      db.collection('subscriptions').doc(uid).get(),
      db.collection('users').doc(uid).get(),
    ]);
    const customerId = await findOwnCustomerId(stripe, uid, [
      subscriptionDoc.data()?.stripeCustomerId,
      userDoc.data()?.subscription?.stripeCustomerId,
    ]);
    if (!customerId) {
      return NextResponse.json(
        { error: 'No website subscription found for this account' },
        { status: 404 }
      );
    }

    const session = await createPortalSession(
      customerId,
      safeReturnUrl(body?.returnUrl, request.nextUrl.origin)
    );

    // Return session data
    const response: StripePortalSession = {
      url: session.url,
    };

    return NextResponse.json(response, { status: 200 });

  } catch (error) {
    console.error('Error creating portal session:', error);

    // Return error response
    return NextResponse.json(
      {
        error: 'Failed to create portal session',
        details: error instanceof Error ? error.message : 'Unknown error',
      },
      { status: 500 }
    );
  }
}

// Handle unsupported methods
export async function GET() {
  return NextResponse.json(
    { error: 'Method not allowed. Use POST to create a portal session.' },
    { status: 405 }
  );
}
