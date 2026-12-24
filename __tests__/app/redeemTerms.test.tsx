/**
 * The renewal price has to be on screen before anyone is sent to enter a card.
 */
import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';

const en = JSON.parse(readFileSync(join(__dirname, '../../messages/en.json'), 'utf8')).marketing.redeem;
jest.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams('code=COPPER-PRO-TEST') }));
jest.mock('next-intl', () => ({
  useTranslations: () => (key: string, vars: Record<string, unknown> = {}) =>
    String(en[key]).replace(/\{(\w+)\}/g, (_, k) => String(vars[k])),
}));
jest.mock('next/image', () => ({ __esModule: true, default: () => null }));
jest.mock('@/hooks/useAuth', () => {
  const user = { email: 'a@b.c', getIdToken: async () => 't' };
  return { useAuth: () => ({ user, loading: false }) };
});
jest.mock('@/lib/firebase', () => ({ auth: { currentUser: { getIdToken: async () => 't' } } }));
jest.mock('@/lib/qrDecode', () => ({ decodeQRCodeFromFile: jest.fn() }));
jest.mock('@/components/ui/QRCodeDropZone', () => ({ QRCodeDropZone: () => null }));
jest.mock('@/lib/analytics/funnelEvents', () => ({ trackPromoRedeemed: jest.fn() }));

import RedeemPage from '@/app/redeem/page';
import LocaleRedeemPage from '@/app/[locale]/redeem/page';

beforeEach(() => {
  global.fetch = jest.fn(async () => ({
    ok: true,
    json: async () => ({ valid: true, code: 'COPPER-PRO-TEST', duration: 365, message: 'ok' }),
  })) as unknown as typeof fetch;
});

it.each([['/redeem', RedeemPage], ['/[locale]/redeem', LocaleRedeemPage]])('%s states the renewal', async (_n, Page) => {
  render(<Page />);
  const validate = screen.queryByText(en.validateCta);
  if (validate) fireEvent.click(validate);
  await waitFor(() => expect(screen.getByText(/Free for 365 days, then \$79\.99 a year/)).toBeTruthy());
  expect(screen.getByText(/unless you cancel before the free time ends/)).toBeTruthy();
});

it.each(readdirSync(join(__dirname, '../../messages')))('%s has the renewal wording', (file) => {
  const text = JSON.parse(readFileSync(join(__dirname, '../../messages', file), 'utf8')).marketing.redeem.renewalTerms;
  expect(text).toContain('{days}');
  expect(text).toContain('{price}');
});
