/**
 * Promo code normalization — a byte-exact port of the mobile contract.
 *
 * ## Authority
 *
 * `normalizePromoCode` below is a direct port of
 * `CaddyAI_rn/src/services/promoCodeService.ts` on `main` (commit c0da5ff), whose
 * `normalizePromoCode.contract.test.ts` is the cross-surface authority. Its
 * canonical spec, in order:
 *
 *   1. trim
 *   2. uppercase
 *   3. remove ALL whitespace (`\s+` → '')   ← **hyphens are PRESERVED**
 *   4. if the result already starts with `CADDY-PRO-`, return it
 *   5. if the result is exactly 8 alphanumerics (a bare suffix), prepend
 *      `CADDY-PRO-` to rebuild the full code
 *   6. otherwise return the cleaned string unchanged (the validator rejects it)
 *
 * No character substitutions — codes are hex A-F/0-9, nothing ambiguous to fold.
 *
 * An earlier web-only version of this file did more: NFKC folding, Unicode-dash
 * mapping, percent-decoding, and stripping hyphens before re-applying canonical
 * ones. All of that is deliberately GONE. Those extras made web disagree with
 * mobile on real inputs, and the contract is worth more than the extra tolerance.
 * `promoCode.contract.test.ts` is mobile's test copied verbatim and pins this.
 *
 * ## The prefix reality — read before touching `promoCodeLookupCandidates`
 *
 * Mobile's canonical prefix is `CADDY-PRO-` and its callable hard-rejects
 * anything else (`functions/src/promoRedemption.ts:119` requires the
 * `CADDY-PRO-` prefix and length 18). But web and mobile share ONE Firestore
 * project (`caddyai-aaabd`) and ONE `promoCodes` collection, and its actual
 * contents are:
 *
 *   COPPER-PRO-*   3581 docs   (length 19)  ← every chip and QR in circulation
 *   CADDY-PRO-*      26 docs   (length 18)  ← legacy, pre-rebrand
 *
 * So step 5 above rebuilds a bare suffix into the prefix that matches only 26 of
 * 3607 codes. Rather than "improve" the shared normalizer — which would break the
 * contract and silently diverge from the app — normalization stays byte-exact and
 * the prefix problem is solved one layer out, at lookup, by
 * `promoCodeLookupCandidates`. That function is web-only by design: web queries
 * Firestore directly, whereas mobile goes through a callable that only knows
 * about `CADDY-PRO-`.
 *
 * (For the record, this means mobile currently cannot redeem the 3581
 * `COPPER-PRO-` codes at all. That is a mobile-side defect, out of scope here,
 * and flagged in the summary.)
 */

/** Prefix every poker-chip code carries, and the resulting total length. */
const CODE_PREFIX = 'CADDY-PRO-';
const CODE_LENGTH = 18; // 'CADDY-PRO-' + 8 characters — matches the callable.

/** The rebranded prefix that the live Firestore inventory actually uses. */
const CURRENT_CODE_PREFIX = 'COPPER-PRO-';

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
  // Suffix only — rebuild the full code.
  if (/^[A-Z0-9]{8}$/.test(cleaned)) return `${CODE_PREFIX}${cleaned}`;
  return cleaned;
}

/**
 * Client-side format check, mirroring the callable's own validation.
 * Ported from mobile's `isPromoCodeShaped`, widened for the current prefix since
 * web must accept the 3581 `COPPER-PRO-` codes that make up live inventory.
 */
export function isPromoCodeShaped(code: string): boolean {
  return (
    (code.startsWith(CODE_PREFIX) && code.length === CODE_LENGTH) ||
    (code.startsWith(CURRENT_CODE_PREFIX) && code.length === CURRENT_CODE_PREFIX.length + 8)
  );
}

/**
 * The ordered list of Firestore document IDs to try for a given raw input.
 *
 * Web-only. Exists because `normalizePromoCode` is pinned to mobile's
 * `CADDY-PRO-` prefix while live inventory is overwhelmingly `COPPER-PRO-`
 * (see the module docblock). Callers try each candidate in order and use the
 * first that exists.
 *
 * Order is deliberate — most specific and most likely first:
 *   1. the normalized form (what mobile would produce)
 *   2. for a bare 8-char suffix, the same suffix under `COPPER-PRO-`
 *   3. for a `CADDY-PRO-` code, the same suffix under `COPPER-PRO-`, covering a
 *      chip whose printed prefix predates the rebrand but whose code was
 *      regenerated into the current batch
 *
 * Duplicates are removed and empty strings never returned.
 */
export function promoCodeLookupCandidates(raw: unknown): string[] {
  const normalized = normalizePromoCode(raw);
  if (!normalized) return [];

  const candidates = [normalized];

  const suffix = normalized.startsWith(CODE_PREFIX)
    ? normalized.slice(CODE_PREFIX.length)
    : null;

  if (suffix && /^[A-Z0-9]{8}$/.test(suffix)) {
    candidates.push(`${CURRENT_CODE_PREFIX}${suffix}`);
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
 * Steps 1–3 of the canonical spec only: trim, uppercase, strip whitespace.
 *
 * For tidying what is displayed in an input field. It deliberately does NOT do
 * step 5 (the bare-suffix prefix rebuild), because that would rewrite a golfer's
 * `2CCAB99B` into `CADDY-PRO-2CCAB99B` in front of them — the wrong prefix for
 * the chip in their hand, since live inventory is `COPPER-PRO-`. Which prefix
 * actually resolves is settled server-side by `promoCodeLookupCandidates`, and the
 * confirmation step then displays the document ID that really matched.
 */
export function tidyPromoCodeInput(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toUpperCase().replace(/\s+/g, '');
}
