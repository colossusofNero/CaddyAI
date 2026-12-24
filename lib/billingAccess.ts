/**
 * Whose billing page may this person open?
 *
 * Every subscription sold on this site carries the buyer's uid in its Stripe
 * metadata (set in /api/stripe/checkout and /api/promo/redeem). That metadata is
 * the proof used here. Customer numbers saved in Firestore only say where to look.
 */

/** The slice of Stripe this needs, so it can be tested without the SDK. */
export interface SubscriptionLister {
  subscriptions: {
    list(params: { customer: string; status: 'all'; limit: number }): Promise<{
      data: Array<{ metadata?: Record<string, string> | null }>;
    }>;
  };
}

/** The first candidate customer that Stripe confirms belongs to this uid. */
export async function findOwnCustomerId(
  stripe: SubscriptionLister,
  uid: string,
  candidates: unknown[]
): Promise<string | null> {
  const ids = new Set(
    candidates.filter((id): id is string => typeof id === 'string' && id.startsWith('cus_'))
  );
  for (const customer of ids) {
    try {
      const { data } = await stripe.subscriptions.list({ customer, status: 'all', limit: 100 });
      if (data.some((sub) => sub.metadata?.userId === uid)) return customer;
    } catch (error) {
      // A deleted or test-mode customer: try the next one.
      console.warn('[billing] Could not check a saved customer:', error);
    }
  }
  return null;
}

/** Keep the way back on this site, whatever address was asked for. */
export function safeReturnUrl(requested: unknown, origin: string): string {
  const fallback = `${origin}/settings/subscription`;
  if (typeof requested !== 'string') return fallback;
  try {
    const url = new URL(requested, origin);
    return url.origin === origin ? url.toString() : fallback;
  } catch {
    return fallback;
  }
}
