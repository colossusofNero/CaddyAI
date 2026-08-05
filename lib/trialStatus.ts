/**
 * Trial anchoring — Firebase Auth `creationTime` is the single source of truth.
 *
 * ## Why not Firestore `createdAt`
 *
 * `services/authService.ts:27` deliberately splits signup into a critical step
 * (create the Auth user) and non-critical steps (profile, verification email,
 * `users/{uid}` document). If the Firestore write fails, the account still works
 * and `signIn` repairs the document later (`authService.ts:86`, "zombie-state
 * recovery"). That repair stamps `createdAt` with `serverTimestamp()` at repair
 * time — which can be **days** after the account was actually created.
 *
 * Anchoring a trial on that timestamp would hand zombie-recovered users a fresh
 * 30-day clock on the web while the mobile app — which anchors on Auth
 * `creationTime` — showed them as expired. The two platforms would disagree about
 * the same account. So: Auth `creationTime`, exclusively.
 *
 * ## Fallback
 *
 * When `creationTime` is unreadable (missing, malformed, or the SDK hasn't
 * hydrated the user yet), fall back to `users/{uid}.firstSeenAt` — a
 * `serverTimestamp()` written exactly once, and shared with the mobile app under
 * the same field name. That grants `TRIAL_GRACE_DAYS`, not a full trial. After the
 * grace window the user is gated as expired. Access is never unlimited.
 *
 * The pure functions here (`parseAuthCreationTime`, `computeTrialStatus`) hold all
 * the logic and are directly unit-testable. Only `resolveTrialAnchor` touches
 * Firebase.
 */

import { TRIAL_PERIOD_DAYS } from './trialConfig';

// ─── Thresholds ──────────────────────────────────────────────────────────────

/**
 * Days of access granted when the Auth anchor is unreadable and we fall back to
 * `firstSeenAt`. Deliberately shorter than a full trial: this is a safety net for
 * a broken read, not a second trial.
 */
export const TRIAL_GRACE_DAYS = 7;

/** Firestore field holding the fallback anchor. Shared verbatim with mobile. */
export const FIRST_SEEN_FIELD = 'firstSeenAt';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

// ─── Types ───────────────────────────────────────────────────────────────────

/** Where the trial clock was anchored. `none` means no anchor was obtainable. */
export type TrialAnchorSource = 'auth' | 'firstSeenAt' | 'none';

export interface TrialAnchor {
  /** Epoch ms the trial clock starts from, or null when unobtainable. */
  anchorMs: number | null;
  source: TrialAnchorSource;
}

export interface TrialStatus {
  /** True when the user still has trial access. */
  isActive: boolean;
  /** Whole days left, floored at 0. */
  daysRemaining: number;
  /** Epoch ms the window closes, or null when there is no anchor. */
  expiresAtMs: number | null;
  /** Which anchor produced this verdict. */
  source: TrialAnchorSource;
  /** True when running on the shortened grace window rather than a full trial. */
  isGrace: boolean;
  /** Window length actually applied, in days. */
  windowDays: number;
}

// ─── Pure logic ──────────────────────────────────────────────────────────────

/**
 * Parse Firebase Auth's `metadata.creationTime`, an RFC-1123 string such as
 * `"Tue, 04 Aug 2026 19:13:06 GMT"`.
 *
 * Returns null for anything unparseable so callers fall through to the grace
 * path rather than treating `NaN` as epoch 0 (which would read as long expired).
 */
export function parseAuthCreationTime(creationTime: unknown): number | null {
  if (typeof creationTime === 'number' && Number.isFinite(creationTime)) {
    return creationTime;
  }
  if (typeof creationTime !== 'string' || !creationTime.trim()) return null;

  const ms = new Date(creationTime).getTime();
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Decide trial status from an anchor. Pure — inject `nowMs` in tests.
 *
 * An `auth` anchor gets the full `TRIAL_PERIOD_DAYS`; a `firstSeenAt` anchor gets
 * `TRIAL_GRACE_DAYS`. No anchor means no access — never unlimited.
 */
export function computeTrialStatus(
  anchor: TrialAnchor,
  nowMs: number = Date.now()
): TrialStatus {
  const { anchorMs, source } = anchor;

  if (anchorMs === null || source === 'none') {
    return {
      isActive: false,
      daysRemaining: 0,
      expiresAtMs: null,
      source: 'none',
      isGrace: false,
      windowDays: 0,
    };
  }

  const isGrace = source === 'firstSeenAt';
  const windowDays = isGrace ? TRIAL_GRACE_DAYS : TRIAL_PERIOD_DAYS;
  const expiresAtMs = anchorMs + windowDays * MS_PER_DAY;
  const msRemaining = expiresAtMs - nowMs;

  return {
    isActive: msRemaining > 0,
    daysRemaining: msRemaining > 0 ? Math.ceil(msRemaining / MS_PER_DAY) : 0,
    expiresAtMs,
    source,
    isGrace,
    windowDays,
  };
}

/**
 * Pick the anchor from raw inputs, preferring Auth. Pure, so the precedence rule
 * — the crux of the zombie-recovery bug — is directly testable.
 *
 * `firestoreCreatedAt` is accepted **only** so tests can prove it is ignored. It
 * is never used to anchor a trial.
 */
export function selectTrialAnchor(inputs: {
  authCreationTime?: unknown;
  firstSeenAtMs?: number | null;
  /** Ignored by design. Present to document and test the exclusion. */
  firestoreCreatedAt?: unknown;
}): TrialAnchor {
  const authMs = parseAuthCreationTime(inputs.authCreationTime);
  if (authMs !== null) return { anchorMs: authMs, source: 'auth' };

  const firstSeen = inputs.firstSeenAtMs;
  if (typeof firstSeen === 'number' && Number.isFinite(firstSeen)) {
    return { anchorMs: firstSeen, source: 'firstSeenAt' };
  }

  return { anchorMs: null, source: 'none' };
}

// ─── Firebase-facing resolver ────────────────────────────────────────────────

/** Minimal shape of what we need from a Firebase user — keeps this testable. */
export interface AnchorUserLike {
  uid: string;
  metadata?: { creationTime?: string | null };
}

/** Injected Firestore operations, so the resolver can be tested without Firebase. */
export interface AnchorStore {
  /** Read `users/{uid}.firstSeenAt` as epoch ms, or null when absent. */
  readFirstSeenAt: (uid: string) => Promise<number | null>;
  /** Write `firstSeenAt` once (merge). Must not overwrite an existing value. */
  writeFirstSeenAt: (uid: string) => Promise<number | null>;
}

/**
 * Resolve the anchor for a user, writing the `firstSeenAt` fallback exactly once
 * when Auth's `creationTime` is unreadable.
 *
 * An existing `firstSeenAt` — including one written by the mobile app — is always
 * reused, never overwritten, so both platforms compute the same grace window.
 */
export async function resolveTrialAnchor(
  user: AnchorUserLike | null | undefined,
  store: AnchorStore
): Promise<TrialAnchor> {
  if (!user?.uid) return { anchorMs: null, source: 'none' };

  const authMs = parseAuthCreationTime(user.metadata?.creationTime);
  if (authMs !== null) return { anchorMs: authMs, source: 'auth' };

  console.warn(
    `[TrialStatus] Auth creationTime unreadable for ${user.uid} — falling back to ${FIRST_SEEN_FIELD} (${TRIAL_GRACE_DAYS}-day grace)`
  );

  try {
    const existing = await store.readFirstSeenAt(user.uid);
    if (existing !== null) return { anchorMs: existing, source: 'firstSeenAt' };

    const written = await store.writeFirstSeenAt(user.uid);
    if (written !== null) return { anchorMs: written, source: 'firstSeenAt' };
  } catch (err) {
    console.error(`[TrialStatus] ${FIRST_SEEN_FIELD} resolution failed:`, err);
  }

  return { anchorMs: null, source: 'none' };
}

/** Convenience: resolve the anchor and compute status in one call. */
export async function getTrialStatus(
  user: AnchorUserLike | null | undefined,
  store: AnchorStore,
  nowMs: number = Date.now()
): Promise<TrialStatus> {
  const anchor = await resolveTrialAnchor(user, store);
  return computeTrialStatus(anchor, nowMs);
}
