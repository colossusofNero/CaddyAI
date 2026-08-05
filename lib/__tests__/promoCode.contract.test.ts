/**
 * Promo code normalization CONTRACT test.
 *
 * This table is the shared contract between web and mobile. Mirror this file into
 * CaddyAI_rn (as `normalizePromoCode.contract.test.ts`) against its own
 * implementation so any divergence fails CI on both sides.
 *
 * Mobile's behaviour as of 2026-08-05 is `trim().toUpperCase()`
 * (functions/src/promoRedemption.ts:108, :301). Every row tagged `mobileParity`
 * must produce the same output under that rule — those rows are the true shared
 * contract. Rows tagged `webSuperset` are inputs web additionally accepts; mobile
 * may return something else until it adopts this implementation.
 */

import { normalizePromoCode, isPlausiblePromoCode } from '../promoCode';

const CANONICAL = 'COPPER-PRO-2CCAB99B';

describe('normalizePromoCode — shared contract', () => {
  describe('mobileParity: identical under trim().toUpperCase()', () => {
    const cases: ReadonlyArray<[label: string, input: string, expected: string]> = [
      ['already canonical', 'COPPER-PRO-2CCAB99B', CANONICAL],
      ['lowercase (QR / typed)', 'copper-pro-2ccab99b', CANONICAL],
      ['mixed case', 'Copper-Pro-2ccAb99b', CANONICAL],
      ['leading whitespace', '   COPPER-PRO-2CCAB99B', CANONICAL],
      ['trailing whitespace', 'COPPER-PRO-2CCAB99B   ', CANONICAL],
      ['trailing newline (pasted)', 'COPPER-PRO-2CCAB99B\n', CANONICAL],
      ['tab wrapped (pasted from CSV)', '\tCOPPER-PRO-2CCAB99B\t', CANONICAL],
      ['CRLF wrapped', '\r\nCOPPER-PRO-2CCAB99B\r\n', CANONICAL],
      ['legacy CADDY family', 'caddy-pro-2ccab99b', 'CADDY-PRO-2CCAB99B'],
    ];

    it.each(cases)('%s', (_label, input, expected) => {
      expect(normalizePromoCode(input)).toBe(expected);
      // Assert parity with the mobile rule explicitly.
      expect(input.trim().toUpperCase()).toBe(expected);
    });
  });

  describe('webSuperset: web accepts, mobile does not yet', () => {
    const cases: ReadonlyArray<[label: string, input: string, expected: string]> = [
      ['internal spaces', 'COPPER PRO 2CCAB99B', CANONICAL],
      ['no hyphens at all', 'COPPERPRO2CCAB99B', CANONICAL],
      ['no hyphens, lowercase', 'copperpro2ccab99b', CANONICAL],
      ['en dashes', 'COPPER–PRO–2CCAB99B', CANONICAL],
      ['em dashes', 'COPPER—PRO—2CCAB99B', CANONICAL],
      ['non-breaking hyphen', 'COPPER‑PRO‑2CCAB99B', CANONICAL],
      ['minus sign', 'COPPER−PRO−2CCAB99B', CANONICAL],
      ['non-breaking spaces', 'COPPER PRO 2CCAB99B', CANONICAL],
      ['zero-width space', 'COPPER-PRO-2CCAB​99B', CANONICAL],
      ['full-width characters', 'ＣＯＰＰＥＲ-ＰＲＯ-２ＣＣＡＢ９９Ｂ', CANONICAL],
      ['percent-encoded (double-encoded QR)', 'COPPER%2DPRO%2D2CCAB99B', CANONICAL],
      ['doubled hyphens', 'COPPER--PRO--2CCAB99B', CANONICAL],
    ];

    it.each(cases)('%s', (_label, input, expected) => {
      expect(normalizePromoCode(input)).toBe(expected);
    });
  });

  describe('hyphens are re-applied, never dropped', () => {
    it('returns the hyphenated Firestore document ID, not the bare core', () => {
      // Regression guard: a naive "strip all hyphens" would return
      // COPPERPRO2CCAB99B and fail every lookup in production.
      expect(normalizePromoCode('COPPERPRO2CCAB99B')).toBe(CANONICAL);
      expect(normalizePromoCode(CANONICAL)).not.toBe('COPPERPRO2CCAB99B');
      expect(normalizePromoCode(CANONICAL)).toContain('-');
    });

    it('preserves hyphens for unrecognized code families', () => {
      expect(normalizePromoCode('test-code-123')).toBe('TEST-CODE-123');
      expect(normalizePromoCode('  partner-comp-xyz  ')).toBe('PARTNER-COMP-XYZ');
    });

    it('trims stray leading/trailing hyphens', () => {
      expect(normalizePromoCode('-TEST-CODE-')).toBe('TEST-CODE');
    });
  });

  describe('empty and invalid input', () => {
    it.each([
      ['empty string', ''],
      ['whitespace only', '   '],
      ['newline only', '\n\t'],
      ['hyphens only', '---'],
      ['null', null],
      ['undefined', undefined],
      ['number', 12345],
      ['object', { code: 'COPPER-PRO-2CCAB99B' }],
    ])('%s returns empty string', (_label, input) => {
      expect(normalizePromoCode(input as unknown)).toBe('');
    });

    it('never throws', () => {
      const nasty: unknown[] = [null, undefined, NaN, [], {}, () => {}, Symbol('x'), 0n, '%%%', '%E0%A4%A'];
      for (const input of nasty) {
        expect(() => normalizePromoCode(input)).not.toThrow();
      }
    });
  });

  describe('idempotence', () => {
    it('normalizing twice equals normalizing once', () => {
      const inputs = [
        CANONICAL,
        'copperpro2ccab99b',
        'COPPER PRO 2CCAB99B',
        'test-code-123',
        '',
      ];
      for (const input of inputs) {
        const once = normalizePromoCode(input);
        expect(normalizePromoCode(once)).toBe(once);
      }
    });
  });
});

describe('isPlausiblePromoCode', () => {
  it('accepts real codes in any shape', () => {
    expect(isPlausiblePromoCode(CANONICAL)).toBe(true);
    expect(isPlausiblePromoCode('copperpro2ccab99b')).toBe(true);
  });

  it('rejects empty and too-short input', () => {
    expect(isPlausiblePromoCode('')).toBe(false);
    expect(isPlausiblePromoCode('   ')).toBe(false);
    expect(isPlausiblePromoCode('ABC')).toBe(false);
    expect(isPlausiblePromoCode(null)).toBe(false);
  });
});
