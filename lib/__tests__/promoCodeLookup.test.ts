/**
 * Web-only tests for the lookup layer that sits on top of the shared normalizer.
 *
 * `normalizePromoCode` is pinned byte-exact to mobile (see
 * `promoCode.contract.test.ts`). Since both repos now treat `COPPER-PRO-` as
 * canonical, a bare suffix already rebuilds into live inventory — so
 * `promoCodeLookupCandidates` is only a fallback for the 26 surviving pre-rebrand
 * codes. These tests cover that layer and must NOT be merged into the contract file.
 */

import {
  normalizePromoCode,
  promoCodeLookupCandidates,
  isPromoCodeShaped,
  isPlausiblePromoCode,
} from '../promoCode';

describe('promoCodeLookupCandidates', () => {
  it('resolves a full COPPER-PRO- code on the first candidate', () => {
    // The dominant real-world path: QR scan of a chip in circulation.
    expect(promoCodeLookupCandidates('COPPER-PRO-2CCAB99B')).toEqual([
      'COPPER-PRO-2CCAB99B',
    ]);
    expect(promoCodeLookupCandidates('copper-pro-2ccab99b')).toEqual([
      'COPPER-PRO-2CCAB99B',
    ]);
  });

  it('resolves a full legacy CADDY-PRO- code on the first candidate', () => {
    expect(promoCodeLookupCandidates('CADDY-PRO-2CCAB99B')).toEqual([
      'CADDY-PRO-2CCAB99B',
    ]);
  });

  it('rebuilds a bare suffix as canonical, with the legacy prefix as fallback', () => {
    expect(promoCodeLookupCandidates('2ccab99b')).toEqual([
      'COPPER-PRO-2CCAB99B',
      'CADDY-PRO-2CCAB99B',
    ]);
  });

  it('normalizes whitespace and case before building candidates', () => {
    expect(promoCodeLookupCandidates('  copper-pro- 2CCA B99B  ')).toEqual([
      'COPPER-PRO-2CCAB99B',
    ]);
  });

  it('returns an empty list for empty or non-string input', () => {
    for (const bad of ['', '   ', null, undefined, 42, {}, []]) {
      expect(promoCodeLookupCandidates(bad)).toEqual([]);
    }
  });

  it('never returns duplicates', () => {
    for (const input of ['2ccab99b', 'CADDY-PRO-2CCAB99B', 'COPPER-PRO-2CCAB99B', 'junk']) {
      const out = promoCodeLookupCandidates(input);
      expect(out).toEqual([...new Set(out)]);
    }
  });

  it('passes unrecognized input through as a single candidate', () => {
    expect(promoCodeLookupCandidates('not-a-code')).toEqual(['NOT-A-CODE']);
  });

  it('always leads with exactly what normalizePromoCode produced', () => {
    for (const input of ['2ccab99b', 'copper-pro-2ccab99b', 'CADDY-PRO-DEADBEEF', 'junk-1']) {
      expect(promoCodeLookupCandidates(input)[0]).toBe(normalizePromoCode(input));
    }
  });

  it('leads with the prefix that holds live inventory', () => {
    // Regression guard: before mobile was fixed, a bare suffix resolved to
    // CADDY-PRO- first — a prefix holding 26 of 3607 codes.
    expect(promoCodeLookupCandidates('2ccab99b')[0]).toMatch(/^COPPER-PRO-/);
  });
});

describe('isPromoCodeShaped', () => {
  it('accepts both prefixes at their correct lengths', () => {
    expect(isPromoCodeShaped('COPPER-PRO-2CCAB99B')).toBe(true);  // 19
    expect(isPromoCodeShaped('CADDY-PRO-2CCAB99B')).toBe(true);   // 18
  });

  it('rejects wrong lengths and unknown prefixes', () => {
    expect(isPromoCodeShaped('CADDY-PRO-2CCAB99')).toBe(false);
    expect(isPromoCodeShaped('COPPER-PRO-2CCAB99BX')).toBe(false);
    expect(isPromoCodeShaped('OTHER-PRO-2CCAB99B')).toBe(false);
    expect(isPromoCodeShaped('')).toBe(false);
  });
});

describe('isPlausiblePromoCode', () => {
  it('accepts real codes in either shape', () => {
    expect(isPlausiblePromoCode('COPPER-PRO-2CCAB99B')).toBe(true);
    expect(isPlausiblePromoCode('2ccab99b')).toBe(true);
  });

  it('rejects empty and too-short input', () => {
    expect(isPlausiblePromoCode('')).toBe(false);
    expect(isPlausiblePromoCode('   ')).toBe(false);
    expect(isPlausiblePromoCode('ABC')).toBe(false);
    expect(isPlausiblePromoCode(null)).toBe(false);
  });
});
