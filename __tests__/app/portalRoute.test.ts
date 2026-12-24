// next/server needs web globals that jsdom doesn't have, so it's stubbed here.
jest.mock('next/server', () => ({
  NextResponse: {
    json: (body: unknown, init?: { status?: number }) => ({ status: init?.status ?? 200, json: async () => body }),
  },
}));
const docs: Record<string, any> = {};
const create = jest.fn(async (args: any) => ({ url: `https://billing.example/${args.customer}` }));
jest.mock('firebase-admin/auth', () => ({
  getAuth: () => ({
    verifyIdToken: async (t: string) => {
      if (!t.startsWith('ok-')) throw new Error('bad');
      return { uid: t.slice(3) };
    },
  }),
}));
jest.mock('@/services/firebaseAdmin', () => ({
  initializeFirebaseAdmin: () => {},
  getAdminDb: () => ({
    collection: (c: string) => ({ doc: (d: string) => ({ get: async () => ({ data: () => docs[`${c}/${d}`] }) }) }),
  }),
}));
jest.mock('@/lib/stripe', () => ({
  stripe: {
    subscriptions: {
      list: async ({ customer }: any) => ({ data: [{ metadata: { userId: customer.replace('cus_', '') } }] }),
    },
  },
}));
jest.mock('@/services/subscriptionService', () => ({
  createPortalSession: (customer: string, return_url: string) => create({ customer, return_url }),
}));

import { POST } from '@/app/api/stripe/portal/route';

const call = (body: unknown, token?: string) =>
  POST({
    headers: { get: () => (token ? `Bearer ${token}` : null) },
    json: async () => body,
    nextUrl: { origin: 'https://www.copperlinegolf.com' },
  } as unknown as Parameters<typeof POST>[0]);

beforeEach(() => {
  create.mockClear();
  Object.keys(docs).forEach((k) => delete docs[k]);
  docs['subscriptions/me'] = { stripeCustomerId: 'cus_me' };
});

it('needs a valid sign-in', async () => {
  expect((await call({})).status).toBe(401);
  expect((await call({}, 'nope')).status).toBe(401);
});

it('opens the signed-in person’s own billing page', async () => {
  const res = await call({ returnUrl: 'https://www.copperlinegolf.com/settings/subscription' }, 'ok-me');
  expect(await res.json()).toEqual({ url: 'https://billing.example/cus_me' });
});

it('ignores a customer or user number sent in the request', async () => {
  await call({ customerId: 'cus_other', userId: 'other', returnUrl: 'https://evil.example' }, 'ok-me');
  expect(create).toHaveBeenCalledWith({
    customer: 'cus_me',
    return_url: 'https://www.copperlinegolf.com/settings/subscription',
  });
});

it('refuses a saved customer number that Stripe says is someone else’s', async () => {
  docs['subscriptions/me'] = undefined;
  docs['users/me'] = { subscription: { stripeCustomerId: 'cus_other' } };
  expect((await call({}, 'ok-me')).status).toBe(404);
  expect(create).not.toHaveBeenCalled();
});
