/**
 * Promo code normalization — shared contract with the mobile app.
 *
 * ## Why this exists
 *
 * A code printed on a poker chip can reach us in many shapes: scanned from a QR
 * (`/redeem?code=X`), typed by hand, pasted from an email or SMS, or read aloud
 * and transcribed. All of those must resolve to one Firestore document ID.
 *
 * ## The rules shipped here
 *
 * 1. Unicode-normalize (NFKC) — folds full-width characters that mobile keyboards
 *    and some QR encoders emit.
 * 2. Map every Unicode dash variant to ASCII `-` (en/em dash, non-breaking and
 *    figure dashes, minus sign). Copy-paste out of Word or a PDF produces these.
 * 3. Uppercase.
 * 4. Strip **all** whitespace and hyphens to get the bare "core".
 * 5. If the core matches a known code family, re-emit it in that family's
 *    canonical hyphenated form. Otherwise return the whitespace-stripped,
 *    dash-normalized value with its hyphens intact.
 *
 * ## IMPORTANT — why hyphens are re-applied rather than dropped
 *
 * The brief for this work specified "strip all whitespace and hyphens". Taken
 * literally that breaks every code in production: Firestore document IDs are the
 * hyphenated strings (`promoCodes/COPPER-PRO-2CCAB99B`), so a lookup for
 * `COPPERPRO2CCAB99B` matches nothing and all ~3,607 issued codes would fail.
 *
 * So input hyphens are treated as untrusted noise (stripped in step 4, exactly as
 * asked) and the canonical separators are re-inserted in step 5. The practical
 * gain over a naive strip is that hyphen-less input now works too:
 * `copperpro2ccab99b` resolves to `COPPER-PRO-2CCAB99B`.
 *
 * ## Mobile parity
 *
 * The mobile implementation is `data.code?.trim().toUpperCase()`
 * (CaddyAI_rn `functions/src/promoRedemption.ts:108` and `:301`). There is no
 * `normalizePromoCode` export, no substitution docblock, and no
 * `normalizePromoCode.contract.test.ts` in that repo as of 2026-08-05 — the
 * parallel mobile agent had not landed them when this shipped.
 *
 * This implementation is a strict **superset**: for any well-formed code it
 * produces byte-identical output to `trim().toUpperCase()`, so the two agree on
 * every real code today. It additionally accepts inputs mobile would reject.
 * There are therefore **no character substitutions to replicate** — their absence
 * is replicated deliberately. `promoCode.contract.test.ts` is the contract; mirror
 * it into mobile so drift fails CI on both sides.
 */

/** Unicode dash variants that should all collapse to ASCII hyphen-minus. */
const DASH_VARIANTS = /[‐‑‒–—―−﹘﹣－]/g;

/** Any whitespace, including the non-breaking and zero-width kinds. */
const WHITESPACE = /[\s ​‌‍﻿]/g;

/**
 * Known code families, tried in order. `core` matches the bare alphanumeric
 * string (no hyphens); `canonical` rebuilds the document-ID form.
 *
 * `CADDY-PRO-*` is the pre-rebrand family and is still honored on read.
 */
const CODE_FAMILIES: ReadonlyArray<{
  readonly core: RegExp;
  readonly canonical: (m: RegExpMatchArray) => string;
}> = [
  { core: /^COPPERPRO([0-9A-Z]{8})$/, canonical: (m) => `COPPER-PRO-${m[1]}` },
  { core: /^CADDYPRO([0-9A-Z]{8})$/, canonical: (m) => `CADDY-PRO-${m[1]}` },
];

/**
 * Normalize a promo code to its canonical Firestore document ID.
 *
 * Total function: never throws, always returns a string. Non-string and empty
 * input yields `''`, which callers treat as "no code provided".
 */
export function normalizePromoCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';

  // A code arriving via QR may still be percent-encoded if the generator
  // double-encoded the URL. `searchParams.get()` decodes once; this catches the
  // second layer. Malformed sequences are left alone rather than thrown.
  let value = raw;
  if (value.includes('%')) {
    try {
      value = decodeURIComponent(value);
    } catch {
      /* keep the original — a stray % is not fatal */
    }
  }

  const cleaned = value
    .normalize('NFKC')
    .replace(DASH_VARIANTS, '-')
    .toUpperCase()
    .replace(WHITESPACE, '');

  const core = cleaned.replace(/-/g, '');
  if (!core) return '';

  for (const family of CODE_FAMILIES) {
    const match = core.match(family.core);
    if (match) return family.canonical(match);
  }

  // Unrecognized family — keep hyphens so hand-made codes (e.g. TEST-CODE-1)
  // still resolve to their own document ID.
  return cleaned.replace(/^-+|-+$/g, '');
}

/**
 * True when the value normalizes to something that could be a promo code.
 * Used to gate submit buttons without hitting the network.
 */
export function isPlausiblePromoCode(raw: unknown): boolean {
  const normalized = normalizePromoCode(raw);
  return normalized.length >= 6;
}
