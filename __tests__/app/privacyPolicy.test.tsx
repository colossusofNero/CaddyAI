/**
 * Both privacy addresses show the same policy, and it names every company that
 * gets user data. Add to this list when a new one is switched on.
 */
import { render } from '@testing-library/react';

jest.mock('@/components/Navigation', () => ({ Navigation: () => null }));
jest.mock('@/components/Footer', () => ({ Footer: () => null }));
beforeAll(() => {
  (globalThis as any).IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
});

import PrivacyPage from '@/app/privacy/page';
import LocalePrivacyPage from '@/app/[locale]/privacy/page';

const text = (Page: () => React.ReactNode) => render(<>{Page()}</>).container.textContent!.replace(/\s+/g, ' ');

it('is the same text on both pages', () => {
  expect(text(PrivacyPage)).toBe(text(LocalePrivacyPage));
});

it.each([
  'Google', 'Apple', 'ElevenLabs', 'Anthropic', 'RevenueCat', 'Stripe', 'Loops', 'SendGrid', 'Twilio', 'iGolf',
  'OpenWeather', 'Open-Meteo', 'Vercel', 'Render',
  'artificial intelligence', 'Your voice', 'signature', 'Photos of paper scorecards', 'SMS / Text Messaging',
])('mentions %s', (word) => {
  expect(text(PrivacyPage)).toContain(word);
});
