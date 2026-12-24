import { findOwnCustomerId, safeReturnUrl } from '@/lib/billingAccess';

const customers: Record<string, Array<{ metadata?: Record<string, string> | null }>> = {
  cus_mine: [{ metadata: { userId: 'me' } }],
  cus_theirs: [{ metadata: { userId: 'them' } }],
  cus_nometa: [{ metadata: null }, {}],
};
const list = jest.fn(async ({ customer }: { customer: string }) => {
  if (!customers[customer]) throw new Error('No such customer');
  return { data: customers[customer] };
});
const stripe = { subscriptions: { list } };

describe('findOwnCustomerId', () => {
  it('returns the customer whose subscription names this person', async () => {
    expect(await findOwnCustomerId(stripe, 'me', ['cus_mine'])).toBe('cus_mine');
  });
  it.each([['cus_theirs'], ['cus_nometa'], ['cus_missing'], [''], [undefined], [{ id: 'cus_mine' }]])(
    'refuses %p',
    async (id) => {
      expect(await findOwnCustomerId(stripe, 'me', [id])).toBeNull();
    }
  );
  it('keeps looking past a candidate that is not theirs', async () => {
    expect(await findOwnCustomerId(stripe, 'me', ['cus_missing', 'cus_theirs', 'cus_mine'])).toBe('cus_mine');
  });
});

describe('safeReturnUrl', () => {
  const origin = 'https://www.copperlinegolf.com';
  const fallback = `${origin}/settings/subscription`;
  it('keeps a page on this site', () => {
    expect(safeReturnUrl(`${origin}/dashboard?a=1`, origin)).toBe(`${origin}/dashboard?a=1`);
    expect(safeReturnUrl('/pricing', origin)).toBe(`${origin}/pricing`);
  });
  it.each([['https://evil.example/x'], ['//evil.example'], ['javascript:alert(1)'], ['http://['], [undefined], [5]])(
    'sends %p to the subscription page',
    (url) => {
      expect(safeReturnUrl(url, origin)).toBe(fallback);
    }
  );
});
