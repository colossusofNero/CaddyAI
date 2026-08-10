/**
 * Promo code normalization — a byte-exact port of the mobile contract.
 *
 * ## Authority
 *
 * `normalizePromoCode` below is a direct port of
 * `CaddyAI_rn/src/services/promoCodeService.ts`, whose
 * `normalizePromoCode.contract.test.ts` is the cross-surface authority. The
 * canonical spec, in order:
 *
 *   1. trim
 *   2. uppercase
 *   3. remove ALL whitespace   <-- hyphens are PRESERVED
 *   4. if the result already starts with `COPPER-PRO-`, return it
 *   5. if the result already starts with `CADDY-PRO-` (pre-rebrand), return it
 *   6. if the result is exactly 8 alphanumerics (a bare suffix), prepend
 *      `COPPER-PRO-` — the canonical prefix — to rebuild the full code
 *   7. otherwise return the cleaned string unchanged (the validator rejects it)
 *
 * No character substitutions — codes are hex A-F/0-9, nothing ambiguous to fold.
 *
 * `lib/__tests__/promoCode.contract.test.ts` is mobile's contract test with a
 * byte-identical `cases` table. Do not edit the cases to make web pass — if the
 * two disagree, one implementation is wrong, and both repos need the fix.
 *
 * An earlier web-only version of this file did more: NFKC folding, Unicode-dash
 * mapping, percent-decoding, and stripping hyphens before re-applying canonical
 * ones. All of that is deliberately GONE. Those extras made web disagree with
 * mobile on real inputs, and the contract is worth more than the extra tolerance.
 *
 * ## Why COPPER-PRO- is canonical
 *
 * Web and mobile share ONE Firestore project (`caddyai-aaabd`) and ONE
 * `promoCodes` collection. Counted 2026-08-10:
 *
 *   COPPER-PRO-*   3581 docs   <-- every chip and QR in circulation
 *   CADDY-PRO-*      26 docs   <-- legacy, pre-rebrand
 *
 * Both prefixes resolve on read; a bare suffix rebuilds under `COPPER-PRO-`
 * because that is where live inventory lives. Mobile previously treated
 * `CADDY-PRO-` as the only prefix and its callable hard-rejected everything else,
 * so the app could not redeem any printed chip. Both sides now accept both.
 */

/**
 * Poker-chip code prefixes.
 *
 * `COPPER-PRO-` is canonical — what every chip and QR in circulation carries.
 * `CADDY-PRO-` is the pre-rebrand form, still honoured on read.
 * Counted in Firestore `promoCodes` on 2026-08-10: COPPER-PRO- 3581, CADDY-PRO- 26.
 */
const CODE_PREFIX = 'COPPER-PRO-';
const LEGACY_CODE_PREFIX = 'CADDY-PRO-';
const SUFFIX_LENGTH = 8;

/**
 * Tidy up what someone typed off a physical chip.
 *
 * Ported verbatim from mobile. The only addition is the non-string guard: web
 * receives this value straight off a JSON request body and an API route must not
 * throw on `{code: 123}`. Mobile's signature is `(raw: string)`, so this can only
 * widen behaviour, never change it for any string input.
 */
export function normalizePromoCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';

  const cleaned = raw.trim().toUpperCase().replace(/\s+/g, '');
  if (!cleaned) return '';
  if (cleaned.startsWith(CODE_PREFIX)) return cleaned;
  if (cleaned.startsWith(LEGACY_CODE_PREFIX)) return cleaned;
  // Suffix only — rebuild the full code under the canonical prefix.
  if (/^[A-Z0-9]{8}$/.test(cleaned)) return `${CODE_PREFIX}${cleaned}`;
  return cleaned;
}

/**
 * Client-side format check, mirroring the callable's own validation.
 * Ported from mobile's `isPromoCodeShaped`. Accepts both prefixes at their
 * respective lengths (COPPER-PRO- is 19 chars, CADDY-PRO- is 18).
 */
export function isPromoCodeShaped(code: string): boolean {
  return (
    (code.startsWith(CODE_PREFIX) && code.length === CODE_PREFIX.length + SUFFIX_LENGTH) ||
    (code.startsWith(LEGACY_CODE_PREFIX) &&
      code.length === LEGACY_CODE_PREFIX.length + SUFFIX_LENGTH)
  );
}

/**
 * The ordered list of Firestore document IDs to try for a given raw input.
 *
 * Web-only, and now a narrow safety net rather than a workaround: a bare 8-char
 * suffix rebuilds under `COPPER-PRO-`, which is right for 3581 of 3607 codes. If
 * that particular suffix happens to belong to one of the 26 surviving pre-rebrand
 * codes, the legacy `CADDY-PRO-` form is tried second.
 *
 * A full code of either prefix resolves on the first candidate. Callers try each
 * in order and use the first that exists.
 */
export function promoCodeLookupCandidates(raw: unknown): string[] {
  const normalized = normalizePromoCode(raw);
  if (!normalized) return [];

  const candidates = [normalized];

  // Add the legacy fallback ONLY when the prefix was inferred — i.e. the user gave
  // a bare 8-character suffix. Someone who typed a full `COPPER-PRO-…` code stated
  // the prefix, so there is nothing to guess and no reason to spend a second read.
  const bareSuffix = tidyPromoCodeInput(raw);
  const prefixWasInferred = /^[A-Z0-9]{8}$/.test(bareSuffix);

  if (prefixWasInferred) {
    candidates.push(`${LEGACY_CODE_PREFIX}${bareSuffix}`);
  }

  return [...new Set(candidates)];
}

/**
 * True when the value normalizes to something worth a lookup.
 * Used to gate submit buttons without hitting the network.
 */
export function isPlausiblePromoCode(raw: unknown): boolean {
  return normalizePromoCode(raw).length >= 6;
}

/**
 * Steps 1-3 of the canonical spec only: trim, uppercase, strip whitespace.
 *
 * For tidying what is displayed in an input field. It deliberately does NOT do the
 * bare-suffix prefix rebuild, so a golfer part-way through typing `2CCAB99B` does
 * not watch the field rewrite itself. The canonical document ID is resolved
 * server-side and echoed back for the confirmation step to display.
 */
export function tidyPromoCodeInput(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toUpperCase().replace(/\s+/g, '');
}
