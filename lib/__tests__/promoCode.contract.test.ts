/**
 * CONTRACT TEST for normalizePromoCode — copied VERBATIM from the mobile repo.
 *
 * Source: CaddyAI_rn/src/services/normalizePromoCode.contract.test.ts on `main`
 * (commit c0da5ff). The `cases` table and the idempotence assertion below are
 * byte-for-byte the mobile ones. Only two things were adapted, neither of which
 * touches a case or an expectation:
 *
 *   - the import path (`./promoCodeService` → `../promoCode`)
 *   - mobile's `jest.mock('@react-native-firebase/functions')` is dropped; the
 *     web module has no native dependency to stub
 *
 * DO NOT edit the cases to make web pass. If web and mobile disagree, one of the
 * implementations is wrong — fix the implementation, in both repos.
 *
 * Canonical spec (in order):
 *   1. trim
 *   2. uppercase
 *   3. remove ALL whitespace (\s+ → '')  [note: hyphens are preserved]
 *   4. if the result already starts with "CADDY-PRO-", return it
 *   5. if the result is exactly 8 alphanumerics (a bare suffix), prepend
 *      "CADDY-PRO-" to rebuild the full code
 *   6. otherwise return the cleaned string unchanged (the validator rejects it)
 *
 * No character substitutions (codes are hex A-F/0-9; nothing ambiguous to fold).
 */

import { normalizePromoCode } from '../promoCode';

describe('normalizePromoCode (contract)', () => {
  type Case = { name: string; input: string; expected: string };

  const cases: Case[] = [
    // canonical full code: case + whitespace normalized, hyphens preserved
    { name: 'full lowercase code → uppercased', input: 'copper-pro-1234abcd', expected: 'COPPER-PRO-1234ABCD' },
    { name: 'full code unchanged', input: 'COPPER-PRO-DEADBEEF', expected: 'COPPER-PRO-DEADBEEF' },
    { name: 'full code with surrounding whitespace trimmed', input: '  COPPER-PRO-DEADBEEF  ', expected: 'COPPER-PRO-DEADBEEF' },
    { name: 'full code with interior spaces stripped', input: 'COPPER-PRO- DEAD BEEF', expected: 'COPPER-PRO-DEADBEEF' },

    // legacy pre-rebrand prefix still honoured on read
    { name: 'legacy full code unchanged', input: 'CADDY-PRO-DEADBEEF', expected: 'CADDY-PRO-DEADBEEF' },
    { name: 'legacy full lowercase code → uppercased', input: 'caddy-pro-1234abcd', expected: 'CADDY-PRO-1234ABCD' },

    // bare 8-char suffix → rebuilt under the CANONICAL prefix
    { name: 'bare suffix lowercase → prefixed', input: '1234abcd', expected: 'COPPER-PRO-1234ABCD' },
    { name: 'bare suffix with whitespace → stripped then prefixed', input: '  dead beef  ', expected: 'COPPER-PRO-DEADBEEF' },

    // empty-ish → empty string
    { name: 'empty string', input: '', expected: '' },
    { name: 'whitespace only', input: '   ', expected: '' },

    // NO character substitutions
    { name: 'letter O and zero left as typed (suffix)', input: 'o0o0o0o0', expected: 'COPPER-PRO-O0O0O0O0' },

    // non-matching input passes through cleaned (validator rejects downstream)
    { name: 'garbage passes through uppercased', input: 'not-a-code', expected: 'NOT-A-CODE' },
    { name: 'wrong-length suffix passes through (not rebuilt)', input: 'abc123', expected: 'ABC123' },
  ];

  it.each(cases)('$name', ({ input, expected }) => {
    expect(normalizePromoCode(input)).toBe(expected);
  });

  it('is idempotent for already-normalized full codes', () => {
    const full = 'COPPER-PRO-1234ABCD';
    expect(normalizePromoCode(full)).toBe(full);
    expect(normalizePromoCode('CADDY-PRO-1234ABCD')).toBe('CADDY-PRO-1234ABCD');
    expect(normalizePromoCode(normalizePromoCode('  copper pro '))).toBe(normalizePromoCode('  copper pro '));
  });
});
