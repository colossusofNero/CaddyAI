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
 * `creationTime` in `src/utils/trialAccess.ts` — showed them as expired. So: Auth
 * `creationTime`, exclusively.
 *
 * ## Grace fallback
 *
 * When `creationTime` is unreadable, fall back to `users/{uid}.firstSeenAt` —
 * shared with mobile under exactly that field name — and grant
 * `TRIAL_GRACE_DAYS`, not a full trial. After grace the user is gated as expired.
 * Access is never unlimited.
 *
 * ### Where web deliberately differs from mobile, and why it is safe
 *
 * Mobile (`trialAccess.ts:216 resolveFirstSeenAt`) keeps its local mirror under a
 * single global AsyncStorage key (`trialFirstSeenAt`) and is **local-first**: if a
 * local value exists it is returned without consulting Firestore, and the two are
 * never compared.
 *
 * Web instead keys the local mirror **per-UID** and takes the **earliest** of the
 * local and remote values, writing the earlier one back when they disagree. Two
 * reasons: one browser routinely serves several accounts (a global key would leak
 * one user's anchor to another, which the per-UID key prevents), and earliest-wins
 * closes the "clear site data to restart grace" hole that local-first leaves open.
 *
 * This cannot desynchronize the platforms in a harmful direction: web only ever
 * adopts or writes an **earlier** anchor, so its grace window is always shorter
 * than or equal to what mobile would compute. It can never grant more access.
 *
 * The pure functions here (`parseAuthCreationTime`, `computeTrialStatus`,
 * `selectTrialAnchor`, `earliestMs`) hold all the logic and are directly
 * unit-testable. Only `resolveTrialAnchor` touches storage.
 */

import { TRIAL_PERIOD_DAYS } from './trialConfig';

// ─── Thresholds ──────────────────────────────────────────────────────────────

/**
 * Days of access granted when the Auth anchor is unreadable and we fall back to
 * `firstSeenAt`. Matches mobile's `TRIAL_GRACE_DAYS` (`trialAccess.ts:29`).
 * Deliberately shorter than a full trial: a safety net for a broken read, not a
 * second trial.
 */
export const TRIAL_GRACE_DAYS = 7;

/** Firestore field holding the fallback anchor. Shared verbatim with mobile. */
export const FIRST_SEEN_FIELD = 'firstSeenAt';

/**
 * localStorage key prefix for the local mirror. Per-UID by design — see the
 * module docblock. Mobile uses a single global key; web cannot, because one
 * browser profile commonly signs into several accounts.
 */
export const FIRST_SEEN_STORAGE_PREFIX = 'trialFirstSeenAt:';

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
  /** Whole days left, rounded up, floored at 0. */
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

/** Smallest finite value, or null when nothing is usable. Ignores null/NaN. */
export function earliestMs(...values: Array<number | null | undefined>): number | null {
  const usable = values.filter(
    (v): v is number => typeof v === 'number' && Number.isFinite(v)
  );
  return usable.length ? Math.min(...usable) : null;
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

// ─── Session dedupe for the analytics event ───────────────────────────────────

/**
 * `trial_anchor_unreadable` fires at most once per page session. The gate runs on
 * every protected navigation and we want the path counted, not spammed. Mirrors
 * mobile's `loggedUnreadableThisSession` (`trialAccess.ts:152`).
 */
let loggedUnreadableThisSession = false;

/** Test-only reset of the session dedupe flag. Mirrors mobile's helper. */
export function __resetTrialSessionFlagsForTests(): void {
  loggedUnreadableThisSession = false;
}

// ─── Storage-facing resolver ─────────────────────────────────────────────────

/** Minimal shape of what we need from a Firebase user — keeps this testable. */
export interface AnchorUserLike {
  uid: string;
  metadata?: { creationTime?: string | null };
}

/**
 * Injected storage operations, so the resolver can be tested without Firebase or
 * a real localStorage.
 */
export interface AnchorStore {
  /** Read `users/{uid}.firstSeenAt` as epoch ms, or null when absent. */
  readRemote: (uid: string) => Promise<number | null>;
  /** Merge-write `users/{uid}.firstSeenAt`. Given an explicit ms to persist. */
  writeRemote: (uid: string, ms: number) => Promise<void>;
  /** Read the per-UID local mirror as epoch ms, or null. */
  readLocal: (uid: string) => number | null;
  /** Write the per-UID local mirror. */
  writeLocal: (uid: string, ms: number) => void;
}

/**
 * Resolve the anchor for a user.
 *
 * Auth `creationTime` wins outright. Otherwise reconcile the `firstSeenAt`
 * mirrors: adopt the **earliest** readable value, write it back wherever it is
 * missing or later, and record `now` when neither side has one yet.
 *
 * Never throws. Emits `trial_anchor_unreadable` once per session via
 * `onAnchorUnreadable` when the fallback path is taken.
 */
export async function resolveTrialAnchor(
  user: AnchorUserLike | null | undefined,
  store: AnchorStore,
  options: { nowMs?: number; onAnchorUnreadable?: () => void } = {}
): Promise<TrialAnchor> {
  if (!user?.uid) return { anchorMs: null, source: 'none' };

  const authMs = parseAuthCreationTime(user.metadata?.creationTime);
  if (authMs !== null) return { anchorMs: authMs, source: 'auth' };

  const nowMs = options.nowMs ?? Date.now();

  console.warn(
    `[TrialStatus] Auth creationTime unreadable for ${user.uid} — falling back to ${FIRST_SEEN_FIELD} (${TRIAL_GRACE_DAYS}-day grace)`
  );

  if (!loggedUnreadableThisSession) {
    loggedUnreadableThisSession = true;
    try {
      options.onAnchorUnreadable?.();
    } catch {
      /* analytics is best-effort and must never break the gate */
    }
  }

  let local: number | null = null;
  let remote: number | null = null;

  try {
    local = store.readLocal(user.uid);
  } catch (err) {
    console.warn('[TrialStatus] local firstSeenAt read failed:', err);
  }

  try {
    remote = await store.readRemote(user.uid);
  } catch (err) {
    console.warn('[TrialStatus] remote firstSeenAt read failed:', err);
  }

  // Earliest wins. A user who clears site data cannot restart grace, and an
  // anchor already written by mobile is always honoured.
  const earliest = earliestMs(local, remote);

  if (earliest !== null) {
    // Back-fill whichever side is missing or later. Only ever writes an earlier
    // value, so this can never extend anyone's window.
    if (remote === null || remote > earliest) {
      try {
        await store.writeRemote(user.uid, earliest);
      } catch (err) {
        console.warn('[TrialStatus] remote firstSeenAt back-fill failed:', err);
      }
    }
    if (local === null || local > earliest) {
      try {
        store.writeLocal(user.uid, earliest);
      } catch (err) {
        console.warn('[TrialStatus] local firstSeenAt back-fill failed:', err);
      }
    }
    return { anchorMs: earliest, source: 'firstSeenAt' };
  }

  // Neither side has an anchor — this is the first time we've seen this user on
  // the fallback path. Record now, so grace is measured from here rather than
  // restarting on every visit.
  let persisted = false;
  try {
    await store.writeRemote(user.uid, nowMs);
    persisted = true;
  } catch (err) {
    console.warn('[TrialStatus] remote firstSeenAt write failed:', err);
  }
  try {
    store.writeLocal(user.uid, nowMs);
    persisted = true;
  } catch (err) {
    console.warn('[TrialStatus] local firstSeenAt write failed:', err);
  }

  // Fail open from now even if nothing persisted, matching mobile
  // (`trialAccess.ts:199`, `start = firstSeen ?? now`). Grace remains bounded.
  void persisted;
  return { anchorMs: nowMs, source: 'firstSeenAt' };
}

/** Convenience: resolve the anchor and compute status in one call. */
export async function getTrialStatus(
  user: AnchorUserLike | null | undefined,
  store: AnchorStore,
  options: { nowMs?: number; onAnchorUnreadable?: () => void } = {}
): Promise<TrialStatus> {
  const anchor = await resolveTrialAnchor(user, store, options);
  return computeTrialStatus(anchor, options.nowMs ?? Date.now());
}
